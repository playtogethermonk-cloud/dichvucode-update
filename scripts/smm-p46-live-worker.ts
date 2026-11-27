/** Run as a single supervised production daemon; no fake scheduler or supplier
 * replays. The shared MongoDB CAS claim makes multiple replicas safe.
 * Use systemd/Kubernetes with secrets injected via env, not CLI flags.
 */
import { runOneLiveSmmDispatch, assertP45ProductionDatabase } from "../src/services/smm/live-checkout.service"
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
let stopping = false
process.on("SIGTERM", () => { stopping = true })
process.on("SIGINT", () => { stopping = true })
async function main() {
  if (process.env.SMM_P46_SCHEDULED_WORKER_ENABLED !== "true") {
    throw new Error("Bật worker riêng bằng SMM_P46_SCHEDULED_WORKER_ENABLED=true sau nghiệm thu")
  }
  await assertP45ProductionDatabase()
  while (!stopping) {
    try {
      // Bounded throughput and no overlapping dispatches. A failed write leaves
      // CLAIMED/UNKNOWN reserved for manual reconciliation, NEVER retrying add.
      for (let i = 0; i < 20 && !stopping; i++) {
        const result = await runOneLiveSmmDispatch()
        if (result.type === "idle") break
        console.info(JSON.stringify({ event: "smm-live-dispatch", type: result.type }))
        await sleep(250)
      }
      await sleep(30000)
    } catch {
      console.error("SMM worker lỗi hoặc pending UNKNOWN; giữ trạng thái để đối soát")
      await sleep(60000)
    }
  }
}
main().catch(e => { console.error(e instanceof Error ? e.message : "Worker lỗi"); process.exitCode = 1 })
