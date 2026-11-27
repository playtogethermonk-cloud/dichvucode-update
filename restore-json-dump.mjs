import mongoose from "mongoose"
import { readdir } from "node:fs/promises"
import { join } from "node:path"
import readline from "node:readline"
import { createReadStream } from "node:fs"

const uri = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/vanchungdev"
const dumpDir = process.argv[2] || "./vanchungdev_json_20261107_130919"

await mongoose.connect(uri)
console.log("Connected to MongoDB at", uri)

const EJSON = mongoose.mongo.BSON.EJSON

try {
  const db = mongoose.connection.db
  const files = await readdir(dumpDir)
  for (const name of files) {
    if (!name.endsWith(".json")) continue
    const collectionName = name.slice(0, -5)
    const filePath = join(dumpDir, name)

    const fileStream = createReadStream(filePath, { encoding: "utf-8" })
    const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity })

    const docs = []
    for await (const line of rl) {
      const trimmed = line.trim()
      if (!trimmed) continue
      try {
        const doc = EJSON.parse(trimmed)
        docs.push(doc)
      } catch (err) {
        console.error(`Error parsing line in ${name}:`, err.message)
      }
    }

    if (docs.length > 0) {
      await db.collection(collectionName).deleteMany({})
      for (let i = 0; i < docs.length; i += 500) {
        const chunk = docs.slice(i, i + 500)
        await db.collection(collectionName).insertMany(chunk, { ordered: false })
      }
      console.log(`✓ ${collectionName}: restored ${docs.length} docs`)
    } else {
      console.log(`- ${collectionName}: 0 docs`)
    }
  }

  console.log("Data restore completed successfully!")
} finally {
  await mongoose.disconnect()
}
