import { MongoClient } from "./node_modules/mongodb/lib/index.js"
import { readdir } from "node:fs/promises"
import { join } from "node:path"
import { BSON } from "bson"

const uri = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/vanchungdev"
const dumpDir = process.argv[2]
if (!dumpDir) throw new Error("Usage: node restore-mongodb.mjs <dump-directory>")

const client = new MongoClient(uri)
await client.connect()
try {
  const db = client.db()
  for (const name of await readdir(dumpDir)) {
    if (!name.endsWith(".bson")) continue
    const collectionName = name.slice(0, -5)
    const file = join(dumpDir, name)
    const docs = []
    const data = await (await import("node:fs/promises")).readFile(file)
    if (data.length >= 5) {
      let offset = 0
      while (offset + 4 <= data.length) {
        const size = data.readInt32LE(offset)
        if (size < 5 || offset + size > data.length) break
        docs.push(BSON.deserialize(data.subarray(offset, offset + size)))
        offset += size
      }
    }
    if (docs.length) {
      await db.collection(collectionName).deleteMany({})
      await db.collection(collectionName).insertMany(docs, { ordered: false })
      console.log(`${collectionName}: restored ${docs.length}`)
    } else {
      console.log(`${collectionName}: empty`)
    }
  }
} finally {
  await client.close()
}
