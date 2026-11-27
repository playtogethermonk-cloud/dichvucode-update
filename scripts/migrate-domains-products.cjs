/**
 * Migration script: MySQL (vanchungvnhost) -> MongoDB (vanchungdev) for Domains & Products.
 *
 * Transfers:
 * 1. domain_pricing       -> domaintlds (DomainTld)
 * 2. order_domains        -> orderdomains (OrderDomain)
 * 3. categories           -> categories (Category)
 * 4. products             -> products (Product), including product_images & product_hashtags
 * 5. orders & order_items -> orders (Order)
 *
 * Usage:
 *   NODE_PATH=/www/wwwroot/vnhost.io.vn/node_modules node scripts/migrate-domains-products.cjs --dry-run
 *   NODE_PATH=/www/wwwroot/vnhost.io.vn/node_modules node scripts/migrate-domains-products.cjs --apply
 *
 * Idempotent: uses upsert by unique keys (tld, domainName, slug, userId+productId).
 */
const fs = require("fs");
const mysql = require("mysql2/promise");
const mongoose = require("mongoose");
const { ObjectId } = mongoose.Types;

const DRY_RUN = !process.argv.includes("--apply");
const BATCH_ID = new Date().toISOString().replace(/[:.]/g, "-");

// ---------- helpers ----------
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
  if (!isNaN(n) && n > 100000000) return new Date(n * 1000); // unix seconds
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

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

  // ---- 1. Read MySQL Tables ----
  console.log("[INFO] Reading MySQL tables...");
  const [mysqlUsers] = await conn.query("SELECT id, username, email FROM users");
  const [domainPricing] = await conn.query("SELECT * FROM domain_pricing ORDER BY id ASC");
  const [orderDomains] = await conn.query("SELECT * FROM order_domains ORDER BY id ASC");
  const [categories] = await conn.query("SELECT * FROM categories ORDER BY category_id ASC");
  const [products] = await conn.query("SELECT * FROM products ORDER BY product_id ASC");
  const [productImages] = await conn.query("SELECT * FROM product_images ORDER BY image_id ASC");
  const [productHashtags] = await conn.query("SELECT * FROM product_hashtags ORDER BY id ASC");
  const [orders] = await conn.query("SELECT * FROM orders ORDER BY order_id ASC");
  const [orderItems] = await conn.query("SELECT * FROM order_items ORDER BY id ASC");
  await conn.end();

  report.counts.mysql = {
    users: mysqlUsers.length,
    domainPricing: domainPricing.length,
    orderDomains: orderDomains.length,
    categories: categories.length,
    products: products.length,
    productImages: productImages.length,
    productHashtags: productHashtags.length,
    orders: orders.length,
    orderItems: orderItems.length,
  };

  // ---- 2. User Mapping (MySQL user_id -> MongoDB User ObjectId) ----
  console.log("[INFO] Building User mapping...");
  const mongoUsers = await mdb.collection("users").find({}, { projection: { username: 1, email: 1 } }).toArray();
  const byEmail = new Map();
  const byUsername = new Map();
  for (const u of mongoUsers) {
    if (u.email) byEmail.set(String(u.email).toLowerCase(), u._id);
    if (u.username) byUsername.set(String(u.username).toLowerCase(), u._id);
  }

  const myIdToOid = new Map();
  for (const mu of mysqlUsers) {
    const oid = byEmail.get(String(mu.email).toLowerCase()) || byUsername.get(String(mu.username).toLowerCase());
    if (oid) myIdToOid.set(mu.id, oid);
  }

  // Fallback admin ID
  const adminOid = byUsername.get("admin") || mongoUsers[0]?._id;

  // ---- 3. Migrate domain_pricing -> domaintlds ----
  console.log("[INFO] Processing Domain TLDs...");
  const tldMap = new Map(); // tld -> ObjectId
  const domainPricingIdMap = new Map(); // mysql domain_pricing.id -> ObjectId
  let tldCount = 0;

  for (const dp of domainPricing) {
    const rawExt = String(dp.domain_extension || "").trim();
    const tld = rawExt.replace(/^\./, "").toLowerCase();
    if (!tld) continue;

    const priceSold = Number(dp.registration_price || 0);
    const priceCost = Number(dp.registration_price_base || dp.registration_price || 0);
    const renewSold = Number(dp.renewal_price || 0);
    const renewCost = Number(dp.renewal_price_base || dp.renewal_price || 0);
    const isActive = dp.status === 1;

    let docId = new ObjectId();
    // Check if exists in mongo
    const existing = await mdb.collection("domaintlds").findOne({ tld });
    if (existing) {
      docId = existing._id;
    }

    const tldDoc = {
      tld,
      priceCost,
      renewCost,
      priceSold,
      renewSold,
      provider: "manual",
      providerTld: null,
      autoRegisterEnabled: false,
      autoRenewEnabled: false,
      markupType: null,
      markupValue: 0,
      isActive,
      updatedAt: new Date(),
    };

    if (!DRY_RUN) {
      await mdb.collection("domaintlds").updateOne(
        { tld },
        { $set: tldDoc, $setOnInsert: { _id: docId, createdAt: new Date() } },
        { upsert: true }
      );
    }

    tldMap.set(tld, docId);
    domainPricingIdMap.set(dp.id, docId);
    tldCount++;
  }
  report.counts.domainTlds = { mysql: domainPricing.length, processed: tldCount };

  // ---- 4. Migrate order_domains -> orderdomains ----
  console.log("[INFO] Processing Order Domains...");
  let odCount = 0;
  let odSkip = 0;

  for (const od of orderDomains) {
    const userOid = myIdToOid.get(od.user_id);
    if (!userOid) {
      odSkip++;
      report.errors.push({ type: "order-domain-no-user", id: od.id, userId: od.user_id, domain: od.domain_name });
      continue;
    }

    const domainName = String(od.domain_name || "").toLowerCase().trim();
    const parts = domainName.split(".");
    const tldName = parts.length > 1 ? parts.pop() : "";
    const tldId = domainPricingIdMap.get(od.domain_id) || tldMap.get(tldName);

    if (!tldId) {
      odSkip++;
      report.errors.push({ type: "order-domain-no-tld", id: od.id, domain: domainName, tld: tldName });
      continue;
    }

    const createdAt = toDate(od.created_at) || new Date();
    const orderDoc = {
      userId: userOid,
      tldId,
      tldName,
      domainName,
      ns1: String(od.ns1 || "").trim(),
      ns2: String(od.ns2 || "").trim(),
      status: od.status || "completed",
      provider: "manual",
      providerStatus: od.status === "completed" ? "completed" : "manual",
      providerAsyncOpId: null,
      providerOrderId: null,
      providerPayload: null,
      registrant: null,
      durationYears: 1,
      totalAmount: Number(od.total_amount || 0),
      renewAmount: null,
      renewCount: 0,
      expiredAt: toDate(od.expired),
      adminNote: od.admin_note || null,
      legacyId: String(od.id),
      legacySource: "vnhost.vn",
      updatedAt: createdAt,
    };

    if (!DRY_RUN) {
      await mdb.collection("orderdomains").updateOne(
        { domainName },
        { $set: orderDoc, $setOnInsert: { _id: new ObjectId(), createdAt } },
        { upsert: true }
      );
    }
    odCount++;
  }
  report.counts.orderDomains = { mysql: orderDomains.length, processed: odCount, skipped: odSkip };

  // ---- 5. Migrate categories -> categories ----
  console.log("[INFO] Processing Product Categories...");
  const catMap = new Map(); // mysql category_id -> ObjectId
  let catCount = 0;

  for (const cat of categories) {
    const slug = String(cat.slug || "").toLowerCase().trim();
    if (!slug) continue;

    let docId = new ObjectId();
    const existing = await mdb.collection("categories").findOne({ slug });
    if (existing) {
      docId = existing._id;
    }

    const catDoc = {
      name: String(cat.name || "").trim(),
      slug,
      parentCategoryId: null, // linked in 2nd pass
      status: cat.status != null ? Number(cat.status) : 1,
      thumbnail: cat.thumbnail || null,
      updatedAt: toDate(cat.updated_at) || new Date(),
    };

    if (!DRY_RUN) {
      await mdb.collection("categories").updateOne(
        { slug },
        { $set: catDoc, $setOnInsert: { _id: docId, createdAt: toDate(cat.created_at) || new Date() } },
        { upsert: true }
      );
    }

    catMap.set(cat.category_id, docId);
    catCount++;
  }

  // Second pass: link parentCategoryId
  for (const cat of categories) {
    if (cat.parent_category_id && cat.parent_category_id > 0) {
      const parentOid = catMap.get(cat.parent_category_id);
      if (parentOid && !DRY_RUN) {
        await mdb.collection("categories").updateOne(
          { slug: cat.slug.toLowerCase().trim() },
          { $set: { parentCategoryId: parentOid } }
        );
      }
    }
  }
  report.counts.categories = { mysql: categories.length, processed: catCount };

  // ---- 6. Migrate products -> products ----
  console.log("[INFO] Processing Products...");
  // Group images
  const imagesByProduct = new Map();
  for (const img of productImages) {
    if (!imagesByProduct.has(img.product_id)) imagesByProduct.set(img.product_id, []);
    imagesByProduct.get(img.product_id).push(img.image_url);
  }

  // Group hashtags
  const tagsByProduct = new Map();
  for (const ht of productHashtags) {
    if (!tagsByProduct.has(ht.product_id)) tagsByProduct.set(ht.product_id, []);
    const tag = String(ht.hashtag || "").replace(/^#/, "").trim();
    if (tag && !tagsByProduct.get(ht.product_id).includes(tag)) {
      tagsByProduct.get(ht.product_id).push(tag);
    }
  }

  const prodMap = new Map(); // mysql product_id -> ObjectId
  let prodCount = 0;
  let prodSkip = 0;

  for (const p of products) {
    const slug = String(p.slug || "").trim();
    if (!slug) {
      prodSkip++;
      report.errors.push({ type: "product-missing-slug", id: p.product_id });
      continue;
    }

    const catOid = catMap.get(p.category_id);
    if (!catOid) {
      prodSkip++;
      report.errors.push({ type: "product-missing-category", id: p.product_id, catId: p.category_id });
      continue;
    }

    const sellerOid = myIdToOid.get(p.seller_id) || adminOid;

    let docId = new ObjectId();
    const existing = await mdb.collection("products").findOne({ slug });
    if (existing) {
      docId = existing._id;
    }

    const prodDoc = {
      title: String(p.title || "").trim(),
      slug,
      description: p.description || null,
      detail: p.detail || null,
      price: Number(p.price || 0),
      salePrice: p.sale_price != null ? Number(p.sale_price) : null,
      discountPercentage: p.discount_percentage != null ? Number(p.discount_percentage) : null,
      categoryId: catOid,
      sellerId: sellerOid,
      thumbnail: p.thumbnail || null,
      images: imagesByProduct.get(p.product_id) || [],
      fileUrl: p.file_url || "",
      status: Number(p.status ?? 1),
      isFree: Boolean(p.is_free),
      salesCount: Number(p.sales_count || 0),
      view: Number(p.view || 0),
      approved: p.approved === 1 || Boolean(p.approved),
      tags: tagsByProduct.get(p.product_id) || [],
      legacyId: String(p.product_id),
      updatedAt: toDate(p.updated_at) || new Date(),
    };

    if (!DRY_RUN) {
      await mdb.collection("products").updateOne(
        { slug },
        { $set: prodDoc, $setOnInsert: { _id: docId, createdAt: toDate(p.created_at) || new Date() } },
        { upsert: true }
      );
    }

    prodMap.set(p.product_id, docId);
    prodCount++;
  }
  report.counts.products = { mysql: products.length, processed: prodCount, skipped: prodSkip };

  // ---- 7. Migrate orders & order_items -> orders ----
  console.log("[INFO] Processing Product Orders...");
  const itemsByOrderId = new Map();
  for (const item of orderItems) {
    itemsByOrderId.set(Number(item.order_id), item);
  }

  let orderCount = 0;
  let orderSkip = 0;

  for (const o of orders) {
    const userOid = myIdToOid.get(o.user_id);
    if (!userOid) {
      orderSkip++;
      report.errors.push({ type: "order-missing-user", id: o.order_id, userId: o.user_id });
      continue;
    }

    const prodOid = prodMap.get(o.product_id);
    if (!prodOid) {
      orderSkip++;
      report.errors.push({ type: "order-missing-product", id: o.order_id, productId: o.product_id });
      continue;
    }

    const item = itemsByOrderId.get(Number(o.order_id));
    const orderDoc = {
      userId: userOid,
      productId: prodOid,
      totalPrice: Number(o.total_price || 0),
      orderDate: toDate(o.order_date) || new Date(),
      legacyOrderId: String(o.order_id),
      purchaseCode: item?.purchase_code || null,
      license: item?.license || 1,
      downloads: item?.downloads || 0,
    };

    if (!DRY_RUN) {
      await mdb.collection("orders").updateOne(
        { userId: userOid, productId: prodOid },
        { $set: orderDoc, $setOnInsert: { _id: new ObjectId() } },
        { upsert: true }
      );
    }
    orderCount++;
  }
  report.counts.orders = { mysql: orders.length, processed: orderCount, skipped: orderSkip };

  console.log("\n=================== MIGRATION REPORT ===================");
  console.log(JSON.stringify(report, null, 2));

  await mongoose.disconnect();
  console.log("[INFO] Completed successfully.");
})().catch((err) => {
  console.error("FATAL ERROR:", err);
  process.exit(1);
});
