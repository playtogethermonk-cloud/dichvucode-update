/**
 * Node.js-only startup for the Next.js instrumentation hook.
 * Kept separate from instrumentation.ts to avoid Edge bundle traversal.
 */

import { startCronEngine } from "./lib/cron-engine"
import { startWebCreateWorker } from "./lib/web-create-worker"

export async function registerNodeInstrumentation() {
  await startCronEngine()
  await startWebCreateWorker()
}
