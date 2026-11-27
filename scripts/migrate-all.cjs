/**
 * Master Migration Orchestrator: runs all MySQL -> MongoDB migration scripts in proper order.
 *
 * Usage:
 *   NODE_PATH=/www/wwwroot/vnhost.vn/node_modules node scripts/migrate-all.cjs --dry-run
 *   NODE_PATH=/www/wwwroot/vnhost.vn/node_modules node scripts/migrate-all.cjs --apply
 */

const { spawnSync } = require("child_process");
const path = require("path");

const applyFlag = process.argv.includes("--apply") ? "--apply" : "--dry-run";
const isApply = applyFlag === "--apply";

console.log("===============================================================================");
console.log(`[MASTER MIGRATION] Starting migration in ${isApply ? "APPLY (LIVE WRITE)" : "DRY-RUN (SIMULATION)"} mode...`);
console.log("===============================================================================\n");

const scripts = [
  { name: "Legacy Users, Orders & Plans", file: "migrate-legacy.cjs" },
  { name: "Domains & Products", file: "migrate-domains-products.cjs" },
  { name: "Finance, Invoices & Coupons", file: "migrate-finance-coupons.cjs" },
  { name: "Posts & Tickets", file: "migrate-posts-tickets.cjs" },
  { name: "Services, Logos & Settings", file: "migrate-services-logos.cjs" },
];

let totalFailed = 0;
const results = [];

for (const s of scripts) {
  console.log(`\n>>> Running: ${s.name} (${s.file})...`);
  const fullPath = path.join(__dirname, s.file);
  const start = Date.now();
  const res = spawnSync("node", [fullPath, applyFlag], {
    cwd: path.join(__dirname, ".."),
    env: {
      ...process.env,
      NODE_PATH: ["/www/wwwroot/vnhost.vn/node_modules", "/www/wwwroot/vnhost.io.vn/node_modules", process.env.NODE_PATH].filter(Boolean).join(":"),
    },
    stdio: "inherit",
  });
  const duration = ((Date.now() - start) / 1000).toFixed(2);
  const success = res.status === 0;
  if (!success) totalFailed++;
  results.push({ name: s.name, file: s.file, status: success ? "SUCCESS" : "FAILED", duration: `${duration}s` });
}

console.log("\n===============================================================================");
console.log("[MASTER MIGRATION SUMMARY]");
console.log("===============================================================================");
console.table(results);

if (totalFailed > 0) {
  console.error(`\n[ERROR] ${totalFailed} script(s) failed during migration.`);
  process.exit(1);
} else {
  console.log(`\n[SUCCESS] All migration scripts executed successfully (${isApply ? "APPLIED" : "DRY-RUN"}).`);
}
