import mongoose from "mongoose";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

const uri = process.env.MONGODB_URI;
if (!uri) { console.log(JSON.stringify({ error: "MONGODB_URI_MISSING" })); process.exit(1); }

const wanted = [
  "users", "hosting_orders", "vps_orders", "hostingpackages", "vpspackages",
  "legacyhostingpackages", "legacyhostinginstances", "legacyvpsplans", "legacyvpsinstances",
  "invoices", "logbalances", "logs", "notifications", "tickets", "cronjobs",
  "serviceorders", "migrationruns", "provisionjobs", "provisioningrecoveries",
  "hostingdurations", "orders", "orderdomains", "passkeys", "apikeys", "rewardlogs",
];

try {
  await mongoose.connect(uri, { bufferCommands: false, serverSelectionTimeoutMS: 8000 });
  const db = mongoose.connection.db;
  const cols = await db.listCollections().toArray();
  const names = new Set(cols.map((c) => c.name));
  const result = {};
  for (const name of wanted) {
    result[name] = names.has(name) ? await db.collection(name).countDocuments({}) : null;
  }
  console.log(JSON.stringify({ database: db.databaseName, totalCollections: cols.length, counts: result }));
} catch (error) {
  const msg = String(error?.codeName || error?.code || error?.message || error);
  console.log(JSON.stringify({ error: msg.replace(/mongodb([+a-z]*)?:\/\/\S+@/i, "mongodb://[masked]@") }));
  process.exitCode = 1;
} finally {
  await mongoose.disconnect().catch(() => {});
}
