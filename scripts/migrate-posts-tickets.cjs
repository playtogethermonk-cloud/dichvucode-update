/**
 * Migration Script: Posts (Blogs) & Tickets from MySQL (vnhost.vn) to MongoDB (vnhost.io.vn)
 *
 * Usage:
 *   node scripts/migrate-posts-tickets.cjs --dry-run
 *   node scripts/migrate-posts-tickets.cjs --apply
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

function stripHtml(html) {
  return String(html || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function decodeBase64IfPossible(raw) {
  const str = String(raw || "").trim();
  if (!str) return "";
  try {
    const decoded = Buffer.from(str, "base64").toString("utf-8");
    if (decoded.includes("<") || decoded.includes(" ") || decoded.length > 0) {
      return decoded;
    }
  } catch {}
  return str;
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

  // ---- 1. Read MySQL Tables ----
  console.log("[INFO] Reading MySQL tables...");
  const [postCategories] = await sqlConn.execute("SELECT * FROM post_category");
  const [posts] = await sqlConn.execute("SELECT * FROM posts");
  const [tickets] = await sqlConn.execute("SELECT * FROM tickets");
  const [ticketMessages] = await sqlConn.execute("SELECT * FROM ticket_messages");
  const [mysqlUsers] = await sqlConn.execute("SELECT id, username, email, level FROM users");

  await sqlConn.end();

  report.counts.mysql = {
    postCategories: postCategories.length,
    posts: posts.length,
    tickets: tickets.length,
    ticketMessages: ticketMessages.length,
    users: mysqlUsers.length,
  };

  // ---- 2. Build User Mapping ----
  console.log("[INFO] Building User mapping...");
  const userMap = new Map(); // mysql user id -> { oid, username, role }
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
      userMap.set(Number(mu.id), {
        oid: match._id,
        username: match.username || mu.username,
        role: match.role || (mu.level === "admin" ? "admin" : "user"),
      });
    }
  }

  // Find admin user
  const adminUser = mongoUsers.find((u) => u.role === "admin") || {
    _id: new ObjectId(),
    username: "admin",
    role: "admin",
  };

  // ---- 3. Migrate post_category -> postcategories ----
  console.log("[INFO] Processing Post Categories...");
  const categoryMap = new Map(); // mysql post_category.id -> ObjectId
  let postCatCount = 0;

  for (const pc of postCategories) {
    const slug = String(pc.slug || "").toLowerCase().trim();
    if (!slug) continue;

    let docId = new ObjectId();
    const existing = await mdb.collection("postcategories").findOne({ slug });
    if (existing) {
      docId = existing._id;
    }

    const catDoc = {
      name: String(pc.name || "").trim(),
      slug,
      status: pc.status != null ? Number(pc.status) : 1,
      updatedAt: toDate(pc.created_at) || new Date(),
    };

    if (!DRY_RUN) {
      await mdb.collection("postcategories").updateOne(
        { slug },
        { $set: catDoc, $setOnInsert: { _id: docId, createdAt: toDate(pc.created_at) || new Date() } },
        { upsert: true }
      );
    }

    categoryMap.set(Number(pc.id), docId);
    postCatCount++;
  }
  report.counts.postCategories = { mysql: postCategories.length, processed: postCatCount };

  // ---- 4. Migrate posts -> posts ----
  console.log("[INFO] Processing Posts...");
  let postCount = 0;
  let postSkip = 0;

  for (const p of posts) {
    const slug = String(p.slug || "").toLowerCase().trim();
    if (!slug) {
      postSkip++;
      continue;
    }

    const catOid = categoryMap.get(Number(p.category_id)) || null;
    const decodedContent = decodeBase64IfPossible(p.content);
    const excerpt = stripHtml(decodedContent).slice(0, 200) || null;

    let docId = new ObjectId();
    const existing = await mdb.collection("posts").findOne({ slug });
    if (existing) {
      docId = existing._id;
    }

    const postDoc = {
      title: String(p.title || "").trim(),
      slug,
      excerpt,
      content: decodedContent,
      thumbnail: p.image || null,
      categoryId: catOid,
      status: Number(p.status ?? 1),
      featured: false,
      view: Number(p.view || 0),
      metaTitle: String(p.title || "").trim(),
      metaDescription: excerpt,
      metaKeywords: [],
      updatedAt: toDate(p.created_at) || new Date(),
    };

    if (!DRY_RUN) {
      await mdb.collection("posts").updateOne(
        { slug },
        { $set: postDoc, $setOnInsert: { _id: docId, createdAt: toDate(p.created_at) || new Date() } },
        { upsert: true }
      );
    }
    postCount++;
  }
  report.counts.posts = { mysql: posts.length, processed: postCount, skipped: postSkip };

  // ---- 5. Migrate tickets -> tickets & ticketmessages ----
  console.log("[INFO] Processing Tickets & Messages...");
  let ticketCount = 0;
  let ticketSkip = 0;
  let messageCount = 0;

  // Group ticket_messages by ticket_id
  const messagesByTicketId = new Map();
  for (const tm of ticketMessages) {
    const tid = Number(tm.ticket_id);
    if (!messagesByTicketId.has(tid)) {
      messagesByTicketId.set(tid, []);
    }
    messagesByTicketId.get(tid).push(tm);
  }

  // Subject mapping
  const subjectMap = {
    2: "deposit",
    3: "order",
    4: "other",
    5: "other",
    6: "other",
    7: "other",
    8: "order",
  };

  for (const t of tickets) {
    const uInfo = userMap.get(Number(t.user_id));
    if (!uInfo) {
      ticketSkip++;
      report.errors.push({ type: "ticket-missing-user", ticketId: t.id, userId: t.user_id });
      continue;
    }

    const ticketCode = `TK${String(t.id).padStart(6, "0")}`;
    const subject = subjectMap[Number(t.option_id)] || "other";
    const status = ["open", "pending", "replied", "closed"].includes(t.status) ? t.status : "open";
    const createdAt = toDate(t.created_at) || new Date();
    const updatedAt = toDate(t.updated_at) || createdAt;
    const content = String(t.content || "").slice(0, 2000);

    let ticketOid = new ObjectId();
    const existing = await mdb.collection("tickets").findOne({ ticketId: ticketCode });
    if (existing) {
      ticketOid = existing._id;
    }

    const ticketDoc = {
      ticketId: ticketCode,
      userId: uInfo.oid,
      username: uInfo.username,
      title: String(t.title || "Ticket").trim().slice(0, 200),
      subject,
      content,
      status,
      updatedAt,
    };

    if (!DRY_RUN) {
      await mdb.collection("tickets").updateOne(
        { ticketId: ticketCode },
        { $set: ticketDoc, $setOnInsert: { _id: ticketOid, createdAt } },
        { upsert: true }
      );
    }

    // Initial message from ticket.content
    if (content) {
      const firstMsgDoc = {
        ticketId: ticketOid,
        senderId: uInfo.oid,
        senderName: uInfo.username,
        senderRole: "user",
        content,
        image: null,
        createdAt,
      };

      if (!DRY_RUN) {
        await mdb.collection("ticketmessages").updateOne(
          { ticketId: ticketOid, senderId: uInfo.oid, createdAt },
          { $set: firstMsgDoc, $setOnInsert: { _id: new ObjectId() } },
          { upsert: true }
        );
      }
      messageCount++;
    }

    // Subsequent messages
    const msgs = messagesByTicketId.get(Number(t.id)) || [];
    for (const msg of msgs) {
      const senderInfo = userMap.get(Number(msg.user_id));
      const senderOid = senderInfo ? senderInfo.oid : adminUser._id;
      const senderName = senderInfo ? senderInfo.username : "admin";
      const senderRole = (senderInfo && senderInfo.role === "admin") || Number(msg.user_id) === 1 ? "admin" : "user";
      const msgCreatedAt = toDate(msg.created_at) || new Date();
      const msgContent = String(msg.message || "").slice(0, 2000);

      const msgDoc = {
        ticketId: ticketOid,
        senderId: senderOid,
        senderName,
        senderRole,
        content: msgContent,
        image: null,
        createdAt: msgCreatedAt,
      };

      if (!DRY_RUN) {
        await mdb.collection("ticketmessages").updateOne(
          { ticketId: ticketOid, senderId: senderOid, createdAt: msgCreatedAt },
          { $set: msgDoc, $setOnInsert: { _id: new ObjectId() } },
          { upsert: true }
        );
      }
      messageCount++;
    }

    ticketCount++;
  }

  report.counts.tickets = { mysql: tickets.length, processed: ticketCount, skipped: ticketSkip };
  report.counts.ticketMessages = { mysql: ticketMessages.length, processed: messageCount };

  console.log("\n=================== MIGRATION REPORT ===================");
  console.log(JSON.stringify(report, null, 2));

  await mongoose.disconnect();
  console.log("[INFO] Completed successfully.");
})().catch((err) => {
  console.error("FATAL ERROR:", err);
  process.exit(1);
});
