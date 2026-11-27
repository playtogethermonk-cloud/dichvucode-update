#!/usr/bin/env node
/** Read-only deployment preflight. Does NOT print secrets or touch the database. */
import fs from "node:fs"
const checks=[]
const add=(label,pass,required=true,reason="")=>checks.push({label,pass,required,reason})
const env=(key)=>Boolean(process.env[key]?.trim())
add("Node >= 22",Number(process.versions.node.split(".")[0])>=22,true)
add("JWT_SECRET >= 32 chars",(process.env.JWT_SECRET||"").length>=32,true)
add("MONGODB_URI configured",env("MONGODB_URI"),true)
add("NEXT_PUBLIC_APP_URL configured",env("NEXT_PUBLIC_APP_URL"),false)
add("Shared Mongo replica set for Marketplace transactions",process.env.MONGODB_URI?.includes("replicaSet=")||process.env.MONGODB_URI?.startsWith("mongodb+srv://"),false,"Verify on MongoDB server; URI alone does not prove transaction support")
const multi=process.env.VNHOST_MULTI_NODE==="true"
add("Multi-node Redis configured",!multi||env("REDIS_URL"),true)
add("Only one designated background-worker node",!multi||process.env.VNHOST_WORKER_NODE==="true"||process.env.VNHOST_WORKER_NODE==="false",false,"Set true on exactly one instance, false on others")
add("Image antivirus host configured",env("CLAMAV_HOST")||env("CLAMAV_SOCKET"),false,"Review actual image scanner env and availability")
add("package-lock.json exists",fs.existsSync("package-lock.json"),true)
for(const c of checks)console.log(`${c.pass?"[OK]":"[!]"} ${c.label}${c.reason?` — ${c.reason}`:""}`)
const failed=checks.filter(c=>c.required&&!c.pass)
console.log(`Result: ${checks.length-failed.length}/${checks.length} required checks passed`)
process.exitCode=failed.length?1:0
