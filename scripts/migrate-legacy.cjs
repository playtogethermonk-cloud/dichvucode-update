/**
 * Legacy MySQL -> MongoDB migration for vnhost.io.vn (vanchungdev).
 * Usage:
 *   NODE_PATH=/www/wwwroot/vnhost.vn/node_modules node scripts/migrate-legacy.cjs --dry-run
 *   NODE_PATH=/www/wwwroot/vnhost.vn/node_modules node scripts/migrate-legacy.cjs --apply
 *
 * Idempotent: upserts by unique keys. Does NOT delete Mongo users.
 * Reads MySQL from vnhost.vn .env or explicit env vars.
 */
const mongoose = require("mongoose");
const mysql = require("mysql2/promise");
const fs = require("fs");
const path = require("path");
const { ObjectId } = mongoose.Types;

const DRY_RUN = !process.argv.includes("--apply");
const APPLY = process.argv.includes("--apply");
const BATCH_ID = `legacy-migration-${new Date().toISOString().replace(/[:.]/g, "-")}`;

// ---------- helpers ----------
function readEnvFile(file) {
  const env = {};
  try {
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const i = t.indexOf("=");
      if (i < 0) continue;
      env[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    }
  } catch {}
  return env;
}

function parseMysqlUri(env) {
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
  if (v == null || v === "" || v === "0") return null;
  if (v instanceof Date) return v;
  const n = Number(v);
  if (!isNaN(n) && n > 100000000) return new Date(n * 1000); // unix seconds
  const d = new Date(v);
  return isNaN(d) ? null : d;
}

const HOSTING_STATUS_MAP = {
  active: "active", expired: "expired", suspended: "suspended",
  pending: "pending", failed: "failed",
};
const VPS_STATUS_MAP = {
  on: "active", active: "active", pending: "pending",
  expire: "expired", expired: "expired",
  suspend: "suspended", suspended: "suspended",
  cancel: "cancelled", cancelled: "cancelled",
  deleted: "cancelled", failed: "failed",
};

// ---------- main ----------
(async () => {
  const mongoUri = "mongodb://vanchungdev:eb82ebb8e7@localhost:27017/vanchungdev?authSource=vanchungdev";
  const mysqlCfg = parseMysqlUri({});
  const report = { dryRun: DRY_RUN, batchId: BATCH_ID, counts: {}, errors: [] };

  const [db, conn] = await Promise.all([
    mongoose.connect(mongoUri, { bufferCommands: false, serverSelectionTimeoutMS: 8000 }),
    mysql.createConnection(mysqlCfg),
  ]);
  const mdb = db.connection.db;

  // ---- MySQL source ----
  const [users] = await conn.query(
    "SELECT id, username, email, password, name, money, total_money, level, banned, ref_id, ref_money, ref_total_money, ref_click, ref_amount, ref_ck, status_2fa, token, ip, device, provider, provider_id, telegram_id, create_date, time_session FROM users"
  );
  const [hostingOrders] = await conn.query(
    "SELECT id, user_id, package_id, provider, ip, start_date, end_date, username, password, email, domain_name, server_whm, api_response, info_package, price, month, total, status, trash, extend, created_at, invoice_customer_json FROM purchased_hosting"
  );
  const [vpsOrders] = await conn.query(
    "SELECT id, user_id, vps_id, billingcycle, billingcycleday, info, status, price, cost, total_price, total_cost, notified, notification_expired, notification_delete, created_at, updated_at, site, invoice_customer_json FROM tbl_purchased_cloudvps"
  );
  const [hostingPkgs] = await conn.query(
    "SELECT id, package_name, name, disk_quota, bandwidth_limit, max_subdomains, max_parked_domains, max_addon_domains, price, description, status, provider FROM hosting_packages"
  );
  const [vpsPlans] = await conn.query(
    "SELECT id, name, detail, pricing, price, status, site FROM tbl_cloudvps"
  );
  const [durations] = await conn.query(
    "SELECT * FROM hosting_package_durations"
  );
  await conn.end();

  report.counts.mysql = {
    users: users.length, hostingOrders: hostingOrders.length, vpsOrders: vpsOrders.length,
    hostingPkgs: hostingPkgs.length, vpsPlans: vpsPlans.length, durations: durations.length,
  };

  // ---- Build MySQL user id -> row map ----
  const byMyId = new Map();
  for (const u of users) byMyId.set(u.id, u);

  // ---- Existing Mongo users: email -> doc, username -> doc, legacyId -> doc ----
  const existingUsers = await mdb.collection("users").find({}, { projection: { username: 1, email: 1, legacyId: 1, password: 1 } }).toArray();
  const byEmail = new Map(), byUsername = new Map(), byLegacyId = new Map(), existingPassword = new Map();
  for (const u of existingUsers) {
    if (u.email) byEmail.set(String(u.email).toLowerCase(), u._id);
    if (u.username) byUsername.set(String(u.username).toLowerCase(), u._id);
    if (u.legacyId != null) byLegacyId.set(Number(u.legacyId), u._id);
    if (u.password) existingPassword.set(String(u._id), u.password);
  }

  // ---- Upsert users (MySQL id -> Mongo ObjectId) ----
  const myIdToOid = new Map();
  let usersInserted = 0, usersUpdated = 0, usersSkipped = 0;
  for (const u of users) {
    const email = (u.email || "").toLowerCase();
    const username = (u.username || "").toLowerCase() || email;
    if (!email) { usersSkipped++; report.errors.push({ type: "user-no-email", id: u.id }); continue; }

    const doc = {
      username, email,
      legacyId: u.id,
      password: u.password || "",
      fullname: u.name || null,
      money: u.money || 0,
      totalMoney: u.total_money || 0,
      admin: u.level === "admin" ? 1 : 0,
      banned: u.banned || 0,
      refId: u.ref_id || null,
      refMoney: u.ref_money || 0,
      refTotalMoney: u.ref_total_money || 0,
      refClick: u.ref_click || 0,
      refAmount: u.ref_amount || 0,
      refCk: u.ref_ck || 0,
      status2fa: u.status_2fa || 0,
      token: u.token || null,
      ip: u.ip || null,
      device: u.device || null,
      provider: u.provider || null,
      telegramId: u.telegram_id || null,
      timeSession: u.time_session || null,
      deletedAt: u.deleted_at ? toDate(u.deleted_at) : null,
      createdAt: toDate(u.create_date) || toDate(u.created_at) || new Date(),
    };
    if (u.provider && u.provider_id) doc.oauthIds = { [u.provider]: String(u.provider_id) };

    const existingId = byLegacyId.get(u.id) || byEmail.get(email) || byUsername.get(username);
    if (existingId) {
      myIdToOid.set(u.id, existingId);
      const prevPass = existingPassword.get(String(existingId));
      if (prevPass && (prevPass.startsWith("$2a$") || prevPass.startsWith("$2b$"))) {
        delete doc.password;
      }
      usersUpdated++;
      if (APPLY) {
        await mdb.collection("users").updateOne({ _id: existingId }, { $set: doc });
      }
    } else {
      const oid = new ObjectId();
      myIdToOid.set(u.id, oid);
      byEmail.set(email, oid);
      if (username) byUsername.set(username, oid);
      byLegacyId.set(u.id, oid);
      usersInserted++;
      if (APPLY) {
        await mdb.collection("users").insertOne({ _id: oid, ...doc, updatedAt: new Date() });
      }
    }
  }
  report.counts.users = { mysql: users.length, inserted: usersInserted, updated: usersUpdated, skipped: usersSkipped };

  // ---- hosting_orders ----
  let hIns = 0, hSkip = 0;
  for (const o of hostingOrders) {
    const oid = myIdToOid.get(o.user_id);
    if (!oid) { hSkip++; report.errors.push({ type: "hosting-no-user", id: o.id, userId: o.user_id }); continue; }
    const status = HOSTING_STATUS_MAP[o.status] || "pending";
    const doc = {
      userId: oid,
      legacyId: String(o.id),
      packageId: String(o.package_id),
      provider: o.provider || "WHM",
      serverIp: o.ip || null,
      startDate: toDate(o.start_date),
      endDate: toDate(o.end_date),
      username: o.username || null,
      passwordEnc: o.password || null,           // legacy plaintext -> keep as-is (bcrypt-upgrade flow)
      email: o.email || null,
      domainName: (o.domain_name || "").toLowerCase(),
      serverWhm: o.server_whm ? tryParse(o.server_whm) : null,
      apiResponse: o.api_response ? tryParse(o.api_response) : null,
      infoPackage: o.info_package ? tryParse(o.info_package) : null,
      price: o.price || 0, month: o.month || 1, total: o.total || 0,
      status,
      trash: o.trash || 0, extend: o.extend || 0,
      invoiceCustomerJson: o.invoice_customer_json || null,
      createdAt: toDate(o.created_at) || new Date(),
      // migration-safe: mark already-provisioned so worker doesn't requeue
      provisioningState: status === "active" ? "active" : "failed",
      paymentStatus: "paid",
    };
    if (APPLY) {
      await mdb.collection("hosting_orders").updateOne(
        { legacyId: doc.legacyId },
        { $set: doc },
        { upsert: true }
      );
    }
    hIns++;
  }
  report.counts.hostingOrders = { mysql: hostingOrders.length, written: hIns, skippedNoUser: hSkip };

  // ---- vps_orders ----
  let vIns = 0, vSkip = 0;
  for (const o of vpsOrders) {
    const oid = myIdToOid.get(o.user_id);
    if (!oid) { vSkip++; report.errors.push({ type: "vps-no-user", id: o.id, userId: o.user_id }); continue; }
    const info = o.info ? tryParse(o.info) : null;
    const status = VPS_STATUS_MAP[String(o.status || "").toLowerCase()] || "pending";
    const doc = {
      userId: oid,
      legacyId: String(o.id),
      vpsId: String(o.vps_id ?? ""),
      billingCycle: o.billingcycle || "monthly",
      billingCycleDay: o.billingcycleday || null,
      info,
      status,
      price: o.price || 0, cost: o.cost || 0,
      totalPrice: o.total_price || 0, totalCost: o.total_cost || 0,
      notified: o.notified === "yes" ? 1 : 0,
      notificationExpired: o.notification_expired === "yes" ? 1 : 0,
      notificationDelete: o.notification_delete === "yes" ? 1 : 0,
      invoiceCustomerJson: o.invoice_customer_json || null,
      site: ["VNCLOUD", "CLOUDNEST", "H2CLOUD"].includes(o.site) ? o.site : "VNCLOUD",
      remoteId: info?.remoteId || info?.vps_id || null,
      createdAt: toDate(o.created_at) || new Date(),
      provisioningState: status === "active" ? "active" : "failed",
      paymentStatus: "paid",
    };
    if (APPLY) {
      await mdb.collection("vps_orders").updateOne(
        { legacyId: doc.legacyId },
        { $set: doc },
        { upsert: true }
      );
    }
    vIns++;
  }
  report.counts.vpsOrders = { mysql: vpsOrders.length, written: vIns, skippedNoUser: vSkip };

  // ---- legacy_hosting_packages ----
  let lpIns = 0;
  for (const p of hostingPkgs) {
    const doc = {
      legacyId: String(p.id), legacySource: "vnhost.vn",
      name: p.name || p.package_name || `pkg-${p.id}`,
      description: p.description || null,
      price: p.price || 0, billingCycle: "monthly",
      diskMb: parseInt(p.disk_quota) || null,
      bandwidthGb: parseInt(p.bandwidth_limit) || null,
      features: {
        packageName: p.package_name, diskQuota: p.disk_quota, bandwidthLimit: p.bandwidth_limit,
        maxSubdomains: p.max_subdomains, maxParkedDomains: p.max_parked_domains, maxAddonDomains: p.max_addon_domains,
        provider: p.provider,
      },
      active: p.status === 1,
    };
    if (APPLY) {
      await mdb.collection("legacy_hosting_packages").updateOne(
        { legacySource: "vnhost.vn", legacyId: doc.legacyId }, { $set: doc }, { upsert: true }
      );
    }
    lpIns++;
  }
  report.counts.legacyHostingPkgs = lpIns;

  // ---- legacyvpsplans ----
  let vpIns = 0;
  for (const p of vpsPlans) {
    const doc = {
      legacyId: String(p.id), legacySource: "vanchung_mysql",
      batchId: BATCH_ID, importedAt: new Date(),
      name: p.name || `plan-${p.id}`,
      price: Number(p.price) || 0, billingCycle: "monthly",
      status: p.status === 1 ? "active" : "cancelled",
      metadata: { detail: p.detail, pricing: tryParse(p.pricing), site: p.site },
    };
    if (APPLY) {
      await mdb.collection("legacyvpsplans").updateOne(
        { legacySource: "vanchung_mysql", legacyId: doc.legacyId }, { $set: doc }, { upsert: true }
      );
    }
    vpIns++;
  }
  report.counts.legacyVpsPlans = vpIns;

  // ---- legacy_hosting_instances (relink userId to new ObjectIds) ----
  let lhIns = 0, lhSkip = 0;
  for (const o of hostingOrders) {
    const oid = myIdToOid.get(o.user_id);
    if (!oid) { lhSkip++; continue; }
    const status = HOSTING_STATUS_MAP[o.status] === "active" ? "active" : "unknown";
    const doc = {
      legacyId: String(o.id), legacySource: "vnhost.vn",
      serviceType: "hosting",
      packageId: String(o.package_id),
      packageName: o.info_package ? (tryParse(o.info_package)?.name || `pkg-${o.package_id}`) : `pkg-${o.package_id}`,
      domain: (o.domain_name || "").toLowerCase(),
      status, nextDueDate: toDate(o.end_date), createdAt: toDate(o.created_at) || new Date(),
      userId: oid,
      metadata: { provider: o.provider, ip: o.ip, username: o.username, price: o.price, month: o.month, total: o.total, extend: o.extend },
    };
    if (APPLY) {
      await mdb.collection("legacyhostinginstances").updateOne(
        { legacySource: "vnhost.vn", legacyId: doc.legacyId }, { $set: doc }, { upsert: true }
      );
    }
    lhIns++;
  }
  report.counts.legacyHostingInstances = { written: lhIns, skippedNoUser: lhSkip };

  // ---- legacyvpsinstances ----
  let lvIns = 0, lvSkip = 0;
  for (const o of vpsOrders) {
    const oid = myIdToOid.get(o.user_id);
    if (!oid) { lvSkip++; continue; }
    const status = VPS_STATUS_MAP[String(o.status || "").toLowerCase()] === "active" ? "active" : "unknown";
    const doc = {
      legacyId: String(o.id), legacySource: "vanchung_mysql",
      batchId: BATCH_ID, importedAt: new Date(),
      userId: oid,
      planLegacyId: String(o.vps_id ?? ""),
      hostname: tryParse(o.info)?.hostname || null,
      ipAddress: tryParse(o.info)?.ip || null,
      username: tryParse(o.info)?.username || null,
      passwordEnc: tryParse(o.info)?.password || null,
      status, expiresAt: toDate(o.updated_at) || null,
      metadata: { billingcycle: o.billingcycle, price: o.price, cost: o.cost, site: o.site },
    };
    if (APPLY) {
      await mdb.collection("legacyvpsinstances").updateOne(
        { legacySource: "vanchung_mysql", legacyId: doc.legacyId }, { $set: doc }, { upsert: true }
      );
    }
    lvIns++;
  }
  report.counts.legacyVpsInstances = { written: lvIns, skippedNoUser: lvSkip };

  // ---- hosting_durations ----
  let dIns = 0;
  for (const d of durations) {
    const doc = {
      packageId: String(d.package_id),
      months: d.months || 1, price: d.price || 0,
      discountPercent: d.discount_percent || 0,
      description: d.description || null,
      priceIsMonthly: !!d.price_is_monthly, status: d.status || 1,
    };
    if (APPLY) {
      await mdb.collection("hosting_durations").updateOne(
        { packageId: doc.packageId, months: doc.months }, { $set: doc }, { upsert: true }
      );
    }
    dIns++;
  }
  report.counts.hostingDurations = dIns;

  // ---- MigrationRun ----
  if (APPLY) {
    await mdb.collection("migrationruns").insertOne({
      batchId: BATCH_ID, source: "vanchung_mysql", status: "completed",
      dryRun: false, startedAt: new Date(), finishedAt: new Date(),
      counts: report.counts, errorMessages: report.errors.slice(0, 50),
      notes: [`users upserted by email/username, hosting_orders+vps_orders populated`],
    });
  }

  console.log(JSON.stringify(report, null, 2));
  await mongoose.disconnect();

  function tryParse(v) {
    if (v == null) return null;
    if (typeof v === "object") return v;
    try { return JSON.parse(v); } catch { return { raw: v }; }
  }
})().catch((e) => { console.error("FATAL:", e); process.exit(1); });
