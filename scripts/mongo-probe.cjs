const m = require("mongoose");
const uri = "mongodb://vanchungdev:eb82ebb8e7@localhost:27017/vanchungdev?authSource=vanchungdev";
(async () => {
  try {
    await m.connect(uri, { serverSelectionTimeoutMS: 6000 });
    const db = m.connection.db;
    const out = {};
    out.serviceOrderSample = await db.collection("serviceorders").findOne({}, { projection: { userId: 1, orderId: 1, serviceType: 1, status: 1 } });
    out.userSample = await db.collection("users").findOne({}, { projection: { username: 1, email: 1, legacyId: 1, _id: 1 } });
    out.legacyHostingSample = await db.collection("legacyhostinginstances").findOne({}, { projection: { legacyId: 1, userId: 1, domain: 1 } });
    out.legacyVpsSample = await db.collection("legacyvpsinstances").findOne({}, { projection: { legacyId: 1, userId: 1, hostname: 1, planLegacyId: 1 } });
    out.usersWithLegacyId = await db.collection("users").countDocuments({ legacyId: { $exists: true } });
    out.migrationRuns = await db.collection("migrationruns").find({}, { projection: { batchId: 1, source: 1, status: 1, counts: 1, startedAt: 1 } }).toArray();
    console.log(JSON.stringify(out, null, 2));
  } catch (e) {
    console.log("ERR:", e.message);
    process.exitCode = 1;
  } finally {
    await m.disconnect().catch(() => {});
  }
})();
