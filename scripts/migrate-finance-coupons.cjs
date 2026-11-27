/**
 * Migration Script: Finance & Coupons from MySQL (vnhost.vn) to MongoDB (vnhost.io.vn)
 * Tables: tbl_coupons -> coupons, cards -> cards, deposit_invoices -> invoices, log_balance -> logbalances
 *
 * Usage:
 *   node scripts/migrate-finance-coupons.cjs --dry-run
 *   node scripts/migrate-finance-coupons.cjs --apply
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
  const mconn = await mongoose.connect(mongoUri);
  const mdb = mconn.connection.db;

  const sqlConn = await mysql.createConnection(mysqlCfg);

  console.log("[INFO] Reading MySQL tables...");
  const [coupons] = await sqlConn.execute("SELECT * FROM tbl_coupons");
  const [cards] = await sqlConn.execute("SELECT * FROM cards");
  const [depositInvoices] = await sqlConn.execute("SELECT * FROM deposit_invoices");
  const [invoicesNew] = await sqlConn.execute("SELECT * FROM invoice");
  const [promotions] = await sqlConn.execute("SELECT * FROM promotions");
  const [logBalances] = await sqlConn.execute("SELECT * FROM log_balance");
  const [mysqlUsers] = await sqlConn.execute("SELECT id, username, email, level FROM users");

  await sqlConn.end();

  report.counts.mysql = {
    coupons: coupons.length,
    cards: cards.length,
    depositInvoices: depositInvoices.length,
    invoicesNew: invoicesNew.length,
    promotions: promotions.length,
    logBalances: logBalances.length,
    users: mysqlUsers.length,
  };

  // ---- Build User Mapping ----
  console.log("[INFO] Building User mapping...");
  const userMap = new Map(); // string mysql id -> ObjectId
  const mongoUsers = await mdb.collection("users").find({}).toArray();
  const mongoUserByUsername = new Map();
  const mongoUserByLegacyId = new Map();
  const mongoUserByEmail = new Map();

  for (const u of mongoUsers) {
    if (u.username) mongoUserByUsername.set(String(u.username).toLowerCase().trim(), u);
    if (u.legacyId) mongoUserByLegacyId.set(String(u.legacyId), u);
    if (u.email) mongoUserByEmail.set(String(u.email).toLowerCase().trim(), u);
  }

  for (const mu of mysqlUsers) {
    const uidStr = String(mu.id);
    const unLower = String(mu.username || "").toLowerCase().trim();
    const emailLower = String(mu.email || "").toLowerCase().trim();
    const match = mongoUserByLegacyId.get(uidStr) || mongoUserByUsername.get(unLower) || mongoUserByEmail.get(emailLower);
    if (match) {
      userMap.set(uidStr, match._id);
    }
  }

  // ---- 1. Migrate tbl_coupons -> coupons ----
  console.log("[INFO] Processing Coupons...");
  let couponCount = 0;
  for (const c of coupons) {
    const code = String(c.code || "").trim().toUpperCase();
    if (!code) continue;

    const couponDoc = {
      code,
      amount: Number(c.amount || 0),
      used: Number(c.used || 0),
      discount: Number(c.discount || 0),
      min: Number(c.min || 1000),
      max: Number(c.max || 10000000),
      scope: "all",
      vpsAllowAddons: true,
      updatedAt: toDate(c.updatedate) || new Date(),
    };

    if (!DRY_RUN) {
      await mdb.collection("coupons").updateOne(
        { code },
        { $set: couponDoc, $setOnInsert: { _id: new ObjectId(), createdAt: toDate(c.createdate) || new Date() } },
        { upsert: true }
      );
    }
    couponCount++;
  }
  report.counts.coupons = { mysql: coupons.length, processed: couponCount };

  // ---- 2. Migrate cards -> cards ----
  console.log("[INFO] Processing Cards...");
  let cardCount = 0;
  let cardSkip = 0;
  for (const card of cards) {
    const uOid = userMap.get(String(card.user_id));
    if (!uOid) {
      cardSkip++;
      report.errors.push({ type: "card-missing-user", cardId: card.id, userId: card.user_id });
      continue;
    }

    const transId = String(card.trans_id || `CARD_${card.id}`).trim();
    const rawStatus = String(card.status || "").toLowerCase().trim();
    let status = "pending";
    if (rawStatus === "completed" || rawStatus === "thanhcong" || rawStatus === "hoantat") {
      status = "completed";
    } else if (rawStatus === "error" || rawStatus === "invalid" || rawStatus === "thatbai") {
      status = "error";
    }

    const createdAt = toDate(card.create_date) || new Date();
    const updatedAt = toDate(card.update_date) || createdAt;

    const cardDoc = {
      userId: uOid,
      transId,
      telco: String(card.telco || "").toUpperCase(),
      amount: Number(card.amount || 0),
      price: Number(card.price || 0),
      serial: String(card.serial || "").trim(),
      pin: String(card.pin || "").trim(),
      status,
      reason: card.reason ? String(card.reason).trim() : null,
      updatedAt,
    };

    if (!DRY_RUN) {
      await mdb.collection("cards").updateOne(
        { transId },
        { $set: cardDoc, $setOnInsert: { _id: new ObjectId(), createdAt } },
        { upsert: true }
      );
    }
    cardCount++;
  }
  report.counts.cards = { mysql: cards.length, processed: cardCount, skipped: cardSkip };

  // ---- 3. Migrate deposit_invoices -> invoices ----
  console.log("[INFO] Processing Deposit Invoices...");
  let invCount = 0;
  let invSkip = 0;
  for (const inv of depositInvoices) {
    const uOid = userMap.get(String(inv.user_id));
    if (!uOid) {
      invSkip++;
      report.errors.push({ type: "invoice-missing-user", invoiceId: inv.id, userId: inv.user_id });
      continue;
    }

    const transId = String(inv.invoice_code || `INV_${inv.id}`).trim();
    let status = 0; // pending
    if (inv.status === "paid") status = 1;
    else if (inv.status === "expired" || inv.status === "cancelled") status = 2;

    const createdAt = toDate(inv.created_at) || new Date();
    const expiredAt = toDate(inv.expires_at) || new Date(createdAt.getTime() + 15 * 60 * 1000);
    const paidAt = toDate(inv.paid_at);
    const updatedAt = paidAt || createdAt;

    const invDoc = {
      userId: uOid,
      transId,
      gateway: String(inv.bank_name || "MBBank").trim(),
      description: String(inv.transfer_code || inv.invoice_code || "").trim(),
      amount: Number(inv.amount || 0),
      finalAmount: Number(inv.amount || 0),
      status,
      expiredAt,
      paidAt,
      gatewayRef: inv.matched_trans_id ? String(inv.matched_trans_id) : null,
      updatedAt,
    };

    if (!DRY_RUN) {
      await mdb.collection("invoices").updateOne(
        { transId },
        { $set: invDoc, $setOnInsert: { _id: new ObjectId(), createdAt } },
        { upsert: true }
      );
    }
    invCount++;
  }

  for (const inv of invoicesNew) {
    const uOid = userMap.get(String(inv.user_id));
    if (!uOid) {
      invSkip++;
      report.errors.push({ type: "invoice-missing-user", invoiceId: inv.id, userId: inv.user_id });
      continue;
    }

    const transId = String(inv.invoice_code || `INV_${inv.id}`).trim();
    let status = 0; // pending
    if (inv.status === "paid") status = 1;
    else if (inv.status === "expired" || inv.status === "cancelled") status = 2;

    const createdAt = toDate(inv.created_at) || new Date();
    const expiredAt = toDate(inv.expires_at) || new Date(createdAt.getTime() + 15 * 60 * 1000);
    const paidAt = toDate(inv.paid_at);
    const updatedAt = toDate(inv.updated_at) || paidAt || createdAt;

    const invDoc = {
      userId: uOid,
      transId,
      gateway: String(inv.bank_short_name || inv.payment_method || "MBBank").trim(),
      description: String(inv.payment_content || inv.invoice_code || "").trim(),
      amount: Number(inv.amount || 0),
      finalAmount: Number(inv.credited_amount || inv.amount || 0),
      status,
      expiredAt,
      paidAt,
      gatewayRef: inv.bank_trans_id ? String(inv.bank_trans_id) : null,
      updatedAt,
    };

    if (!DRY_RUN) {
      await mdb.collection("invoices").updateOne(
        { transId },
        { $set: invDoc, $setOnInsert: { _id: new ObjectId(), createdAt } },
        { upsert: true }
      );
    }
    invCount++;
  }
  report.counts.invoices = { mysql: depositInvoices.length + invoicesNew.length, processed: invCount, skipped: invSkip };

  // ---- 3b. Migrate promotions -> promotions ----
  console.log("[INFO] Processing Promotions...");
  let promoCount = 0;
  for (const p of promotions) {
    const amount = Number(p.amount || 0);
    const discount = Number(p.discount || 0);
    if (amount <= 0 || discount <= 0) continue;
    const promoDoc = { amount, discount };
    if (!DRY_RUN) {
      await mdb.collection("promotions").updateOne(
        { amount },
        { $set: promoDoc },
        { upsert: true }
      );
    }
    promoCount++;
  }
  report.counts.promotions = { mysql: promotions.length, processed: promoCount };

  // ---- 4. Migrate log_balance -> logbalances ----
  console.log("[INFO] Processing Log Balances (bulk)...");
  let logCount = 0;
  let logSkip = 0;
  const bulkOps = [];

  for (const lb of logBalances) {
    const uOid = userMap.get(String(lb.user_id));
    if (!uOid) {
      logSkip++;
      continue;
    }

    const createdAt = toDate(lb.time) || new Date();
    const content = String(lb.content || "").trim();
    const moneyBefore = Number(lb.money_before || 0);
    const moneyChange = Number(lb.money_change || 0);
    const moneyAfter = Number(lb.money_after || 0);

    bulkOps.push({
      updateOne: {
        filter: { userId: uOid, content, createdAt },
        update: {
          $setOnInsert: {
            _id: new ObjectId(),
            userId: uOid,
            moneyBefore,
            moneyChange,
            moneyAfter,
            content,
            createdAt,
          },
        },
        upsert: true,
      },
    });

    logCount++;
  }

  if (!DRY_RUN && bulkOps.length > 0) {
    console.log(`[INFO] Executing bulkWrite for ${bulkOps.length} log_balance records...`);
    const chunkSize = 500;
    for (let i = 0; i < bulkOps.length; i += chunkSize) {
      const chunk = bulkOps.slice(i, i + chunkSize);
      await mdb.collection("logbalances").bulkWrite(chunk, { ordered: false });
    }
  }

  report.counts.logBalances = { mysql: logBalances.length, processed: logCount, skipped: logSkip };

  console.log("\n=================== MIGRATION REPORT ===================");
  console.log(JSON.stringify(report, null, 2));

  await mongoose.disconnect();
  console.log("[INFO] Completed successfully.");
})().catch((err) => {
  console.error("FATAL ERROR:", err);
  process.exit(1);
});
