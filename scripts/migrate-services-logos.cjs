/**
 * Migration Script: Services, Logos, and Settings from MySQL (vanchungvnhost) to MongoDB (vanchungdev)
 *
 * Tables:
 * 1. category_logo      -> categorylogos
 * 2. logos              -> logos
 * 3. order_logos        -> logoorders
 * 4. services           -> services
 * 5. services_pricing   -> servicepricings
 * 6. options            -> settings
 *
 * Usage:
 *   NODE_PATH=/www/wwwroot/vnhost.vn/node_modules node scripts/migrate-services-logos.cjs --dry-run
 *   NODE_PATH=/www/wwwroot/vnhost.vn/node_modules node scripts/migrate-services-logos.cjs --apply
 */

const fs = require("fs");
const mysql = require("mysql2/promise");
const mongoose = require("mongoose");
const { ObjectId } = mongoose.Types;

const DRY_RUN = !process.argv.includes("--apply");
const BATCH_ID = new Date().toISOString().replace(/[:.]/g, "-");

function readEnvFile(file) {
  const env = {};
  try {
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const i = t.indexOf("=");
      if (i < 0) continue;
      env[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["\x27]|["\x27]$/g, "");
    }
  } catch {}
  return env;
}

function parseMysqlUri() {
  const v = { ...readEnvFile("/www/wwwroot/vnhost.vn/.env.local"), ...process.env };
  return {
    host: v.DATABASE_HOST || "127.0.0.1",
    port: +(v.DATABASE_PORT || 3306),
    user: v.DATABASE_USER || "vanchungvnhost",
    password: v.DATABASE_PASSWORD || "",
    database: v.DATABASE_NAME || "vanchungvnhost",
  };
}

function toDate(v) {
  if (v == null || v === "" || v === "0" || v === 0) return null;
  if (v instanceof Date) return v;
  const n = Number(v);
  if (!isNaN(n) && n > 100000000) return new Date(n * 1000);
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 180);
}

function decodeBase64(b64) {
  if (!b64) return "";
  try {
    const buf = Buffer.from(b64.trim(), "base64");
    const s = buf.toString("utf8");
    // Check if valid utf8 / html
    if (s.includes("<") || s.includes(" ") || s.length > 5) return s;
    return b64;
  } catch {
    return b64;
  }
}

function parseListImage(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (typeof val === "string") {
    if (val.trim().startsWith("[")) {
      try {
        return JSON.parse(val);
      } catch {}
    }
    return val
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

const CATEGORY_RULES = [
  { name: "Web Tăng Tương Tác MXH", slug: "web-tang-tuong-tac-mxh", match: /tương tác|tuong tac|mạng xã hội|mxh|smm/i },
  { name: "Web Bán Acc Game", slug: "web-ban-acc-game", match: /acc game|bán acc|cày thuê|clone via|kim cương|napthe|gạch thẻ|mua thẻ|nạp thẻ|napgame|nạp game/i },
  { name: "Web Tài Nguyên MMO", slug: "web-tai-nguyen-mmo", match: /mmo|tài nguyên|nguyên liệu|hosting auto|mã nguồn auto/i },
  { name: "Web Khác", slug: "web-khac", match: /.+/ },
];

(async () => {
  const mongoUri = "mongodb://vanchungdev:eb82ebb8e7@localhost:27017/vanchungdev?authSource=vanchungdev";
  const mysqlCfg = parseMysqlUri();
  const report = {
    dryRun: DRY_RUN,
    batchId: BATCH_ID,
    counts: {},
    errors: [],
  };

  console.log(`[INFO] Connecting to MongoDB and MySQL (DRY_RUN=${DRY_RUN})...`);
  const [db, conn] = await Promise.all([
    mongoose.connect(mongoUri, { bufferCommands: false, serverSelectionTimeoutMS: 8000 }),
    mysql.createConnection(mysqlCfg),
  ]);
  const mdb = db.connection.db;

  console.log("[INFO] Reading MySQL tables...");
  const [mysqlUsers] = await conn.query("SELECT id, username, email FROM users");
  const [categoryLogos] = await conn.query("SELECT * FROM category_logo ORDER BY id ASC");
  const [logos] = await conn.query("SELECT * FROM logos ORDER BY id ASC");
  const [orderLogos] = await conn.query("SELECT * FROM order_logos ORDER BY id ASC");
  const [services] = await conn.query("SELECT * FROM services ORDER BY id ASC");
  const [servicesPricing] = await conn.query("SELECT * FROM services_pricing ORDER BY id ASC");
  const [options] = await conn.query("SELECT * FROM `options` ORDER BY id ASC");
  await conn.end();

  report.counts.mysql = {
    users: mysqlUsers.length,
    categoryLogos: categoryLogos.length,
    logos: logos.length,
    orderLogos: orderLogos.length,
    services: services.length,
    servicesPricing: servicesPricing.length,
    options: options.length,
  };

  // ---- User Mapping ----
  console.log("[INFO] Building User mapping...");
  const mongoUsers = await mdb.collection("users").find({}, { projection: { username: 1, email: 1, legacyId: 1 } }).toArray();
  const byEmail = new Map();
  const byUsername = new Map();
  const byLegacyId = new Map();
  for (const u of mongoUsers) {
    if (u.email) byEmail.set(String(u.email).toLowerCase(), u._id);
    if (u.username) byUsername.set(String(u.username).toLowerCase(), u._id);
    if (u.legacyId != null) byLegacyId.set(Number(u.legacyId), u._id);
  }

  const myIdToOid = new Map();
  for (const mu of mysqlUsers) {
    const oid = byLegacyId.get(mu.id) || byEmail.get(String(mu.email).toLowerCase()) || byUsername.get(String(mu.username).toLowerCase());
    if (oid) myIdToOid.set(mu.id, oid);
  }

  // ---- 1. Migrate category_logo -> categorylogos ----
  console.log("[INFO] Processing Category Logos...");
  const catLogoMap = new Map(); // mysql id -> ObjectId
  let clCount = 0;
  for (const cl of categoryLogos) {
    const slug = String(cl.slug || "").trim().toLowerCase();
    if (!slug) continue;

    let docId = new ObjectId();
    const existing = await mdb.collection("categorylogos").findOne({ slug });
    if (existing) docId = existing._id;

    const doc = {
      name: String(cl.name || "").trim(),
      slug,
      status: cl.status != null ? Number(cl.status) : 1,
      updatedAt: new Date(),
    };

    if (!DRY_RUN) {
      await mdb.collection("categorylogos").updateOne(
        { slug },
        { $set: doc, $setOnInsert: { _id: docId, createdAt: toDate(cl.created_at) || new Date() } },
        { upsert: true }
      );
    }
    catLogoMap.set(cl.id, docId);
    clCount++;
  }
  report.counts.categoryLogos = { mysql: categoryLogos.length, processed: clCount };

  // ---- 2. Migrate logos -> logos ----
  console.log("[INFO] Processing Logos...");
  const logoMap = new Map(); // mysql id -> { oid, title, slug, image, price }
  let logoCount = 0;
  let logoSkip = 0;
  for (const l of logos) {
    const slug = String(l.slug || "").trim().toLowerCase();
    if (!slug) {
      logoSkip++;
      report.errors.push({ type: "logo-no-slug", id: l.id });
      continue;
    }
    const catOid = catLogoMap.get(l.category_id);
    if (!catOid) {
      logoSkip++;
      report.errors.push({ type: "logo-no-category", id: l.id, catId: l.category_id });
      continue;
    }

    let docId = new ObjectId();
    const existing = await mdb.collection("logos").findOne({ slug });
    if (existing) docId = existing._id;

    const doc = {
      stt: Number(l.stt || 0),
      title: String(l.title || "").trim(),
      slug,
      image: l.image || null,
      categoryId: catOid,
      content: l.content || null,
      price: Number(l.price || 0),
      status: l.status != null ? Number(l.status) : 1,
      salesCount: Number(l.sales_count || 0),
      view: Number(l.view || 0),
      updatedAt: new Date(),
    };

    if (!DRY_RUN) {
      await mdb.collection("logos").updateOne(
        { slug },
        { $set: doc, $setOnInsert: { _id: docId, createdAt: toDate(l.created_at) || new Date() } },
        { upsert: true }
      );
    }
    logoMap.set(l.id, { oid: docId, title: doc.title, slug: doc.slug, image: doc.image, price: doc.price });
    logoCount++;
  }
  report.counts.logos = { mysql: logos.length, processed: logoCount, skipped: logoSkip };

  // ---- 3. Migrate order_logos -> logoorders ----
  console.log("[INFO] Processing Order Logos...");
  let olCount = 0;
  let olSkip = 0;
  for (const ol of orderLogos) {
    const userOid = myIdToOid.get(ol.user_id);
    if (!userOid) {
      olSkip++;
      report.errors.push({ type: "order-logo-no-user", id: ol.id, userId: ol.user_id });
      continue;
    }

    const lInfo = logoMap.get(ol.logo_id);
    const createdAt = toDate(ol.created_at) || new Date();
    const updatedAt = toDate(ol.updated_at) || createdAt;

    const doc = {
      userId: userOid,
      logoId: lInfo ? lInfo.oid : new ObjectId(),
      logoTitle: lInfo ? lInfo.title : `Logo #${ol.logo_id}`,
      logoSlug: lInfo ? lInfo.slug : `logo-${ol.logo_id}`,
      logoImage: lInfo ? lInfo.image : null,
      shopName: String(ol.shop_name || "Unknown").trim(),
      customNote: ol.note || null,
      price: Number(ol.payment || 0),
      status: ol.status === "completed" ? "completed" : "pending",
      deliveryUrl: ol.download || null,
      deliveryNote: null,
      downloadCount: ol.download ? 1 : 0,
      lastDownloadAt: ol.download ? updatedAt : null,
      createdAt,
      updatedAt,
    };

    if (!DRY_RUN) {
      await mdb.collection("logoorders").updateOne(
        { userId: userOid, shopName: doc.shopName, createdAt },
        { $set: doc, $setOnInsert: { _id: new ObjectId() } },
        { upsert: true }
      );
    }
    olCount++;
  }
  report.counts.orderLogos = { mysql: orderLogos.length, processed: olCount, skipped: olSkip };

  // ---- 4. Setup Service Categories & Migrate services -> services ----
  console.log("[INFO] Setting up Category Services...");
  const catServiceMap = new Map(); // slug -> ObjectId
  for (let idx = 0; idx < CATEGORY_RULES.length; idx++) {
    const rule = CATEGORY_RULES[idx];
    let docId = new ObjectId();
    const existing = await mdb.collection("categoryservices").findOne({ slug: rule.slug });
    if (existing) docId = existing._id;
    const doc = {
      name: rule.name,
      slug: rule.slug,
      stt: idx + 1,
      status: 1,
      updatedAt: new Date(),
    };
    if (!DRY_RUN) {
      await mdb.collection("categoryservices").updateOne(
        { slug: rule.slug },
        { $set: doc, $setOnInsert: { _id: docId, createdAt: new Date() } },
        { upsert: true }
      );
    }
    catServiceMap.set(rule.slug, docId);
  }

  console.log("[INFO] Processing Services...");
  const serviceMap = new Map(); // mysql id -> ObjectId
  let sCount = 0;
  let sSkip = 0;
  for (const s of services) {
    const name = String(s.service_name || "").trim();
    if (!name) {
      sSkip++;
      report.errors.push({ type: "service-no-name", id: s.id });
      continue;
    }
    const slug = slugify(name);

    // Pick category by rule
    let matchedCatSlug = "web-khac";
    for (const rule of CATEGORY_RULES) {
      if (rule.match.test(name)) {
        matchedCatSlug = rule.slug;
        break;
      }
    }
    const catOid = catServiceMap.get(matchedCatSlug);

    let docId = new ObjectId();
    const existing = await mdb.collection("services").findOne({ slug });
    if (existing) docId = existing._id;

    const listImage = parseListImage(s.list_image);
    const decodedDesc = decodeBase64(s.description);

    const doc = {
      categoryId: catOid || null,
      name,
      slug,
      image: s.image || null,
      listImage,
      description: decodedDesc,
      demoUrl: null,
      adminDemoUrl: null,
      featuresList: [],
      view: 0,
      salesCount: 0,
      stt: s.id || 0,
      status: Number(s.status ?? 1),
      sourceZipUrl: null,
      configFilePaths: [".env", "config.php", "cmstdev.php"],
      sqlFilePaths: [],
      deployMode: "manual",
      deployServerId: null,
      deployCodeId: null,
      updatedAt: new Date(),
    };

    if (!DRY_RUN) {
      await mdb.collection("services").updateOne(
        { slug },
        { $set: doc, $setOnInsert: { _id: docId, createdAt: toDate(s.created_at) || new Date() } },
        { upsert: true }
      );
    }
    serviceMap.set(s.id, docId);
    sCount++;
  }
  report.counts.services = { mysql: services.length, processed: sCount, skipped: sSkip };

  // ---- 5. Migrate services_pricing -> servicepricings ----
  console.log("[INFO] Processing Service Pricing...");
  let spCount = 0;
  let spSkip = 0;
  for (const sp of servicesPricing) {
    const sOid = serviceMap.get(sp.service_id);
    if (!sOid) {
      spSkip++;
      report.errors.push({ type: "pricing-no-service", id: sp.id, serviceId: sp.service_id });
      continue;
    }

    const durationMonths = Number(sp.duration_months || 1);
    const pricePerMonth = Number(sp.price_per_month || 0);
    const priceExtendPerMonth = Number(sp.price_extend_per_month || 0);

    const doc = {
      serviceId: sOid,
      durationMonths,
      pricePerMonth,
      priceExtendPerMonth,
      updatedAt: new Date(),
    };

    if (!DRY_RUN) {
      await mdb.collection("servicepricings").updateOne(
        { serviceId: sOid, durationMonths },
        { $set: doc, $setOnInsert: { _id: new ObjectId(), createdAt: toDate(sp.created_at) || new Date() } },
        { upsert: true }
      );
    }
    spCount++;
  }
  report.counts.servicesPricing = { mysql: servicesPricing.length, processed: spCount, skipped: spSkip };

  // ---- 6. Migrate options -> settings ----
  console.log("[INFO] Processing Settings (options)...");
  let optCount = 0;
  for (const opt of options) {
    const key = String(opt.key || "").trim();
    if (!key) continue;

    const doc = {
      key,
      value: opt.value || "",
    };

    if (!DRY_RUN) {
      await mdb.collection("settings").updateOne(
        { key },
        { $set: doc, $setOnInsert: { _id: new ObjectId() } },
        { upsert: true }
      );
    }
    optCount++;
  }
  report.counts.settings = { mysql: options.length, processed: optCount };

  console.log("\n=================== MIGRATION REPORT ===================");
  console.log(JSON.stringify(report, null, 2));

  await mongoose.disconnect();
  console.log("[INFO] Completed successfully.");
})().catch((err) => {
  console.error("FATAL ERROR:", err);
  process.exit(1);
});
