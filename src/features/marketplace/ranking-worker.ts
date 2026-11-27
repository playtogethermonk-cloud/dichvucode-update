/** Refresh organic product rankings periodically; MongoDB lease in ranking.ts guards overlap.
 * Never changes orders, balances, ban status or paid sponsored placements.
 */
import { connectDB } from "@/lib/db"
import { rebuildMarketRankings } from "@/features/marketplace/ranking"
let started = false
export function startMarketplaceRankingWorker() {
  if(started) return
  started=true
  const perform=async()=>{
    try { await connectDB(); await rebuildMarketRankings() }
    catch(err){ console.warn("[marketplace-ranking] rebuild skipped/failed:",err instanceof Error?err.message:"unknown") }
  }
  // Initial delay lets the database establish a replica connection.
  setTimeout(()=>{ void perform() },60_000).unref()
  setInterval(()=>{ void perform() },20*60_000).unref()
}
