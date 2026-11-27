import mongoose from "mongoose"
/** MongoDB replica set/majority write concern is required for Marketplace funds.
 * Never use this to wrap calls to external supplier APIs or bank transfers.
 */
export async function withMarketTransaction<T>(fn: (session: mongoose.ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession()
  try {
    let output!: T
    await session.withTransaction(async () => { output = await fn(session) }, {
      readConcern: { level: "snapshot" }, writeConcern: { w: "majority" },
    })
    return output
  } finally { await session.endSession() }
}
