import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('V4.5.1: MongoDB URI is not checked during module import', () => {
  const db = source('src/lib/db.ts')
  const functionStart = db.indexOf('export async function connectDB()')
  assert.ok(functionStart > 0)
  assert.ok(!db.slice(0, functionStart).includes('process.env.MONGODB_URI'))
  assert.match(db.slice(functionStart), /process\.env\.MONGODB_URI\?\.trim\(\)/)
  assert.match(db.slice(functionStart), /throw new Error\("MONGODB_URI is not defined/)
})

test('V4.5.1: JWT secret is not checked during module import, remains mandatory at runtime', () => {
  const jwt = source('src/lib/api-jwt.ts')
  const guard = source('src/lib/jwt-secret.ts')
  assert.match(jwt, /import \{ requireJwtSecret \}/)
  assert.match(guard, /export function requireJwtSecret\(\)/)
  assert.match(guard, /throw new Error\(/)
  assert.ok(jwt.indexOf('requireJwtSecret(),') > jwt.indexOf('export function signAgencyToken'))
})

test('V4.5.1: order list and counts have matching Promise.all tuple positions', () => {
  for (const [file, tuple, find, count] of [
    ['src/services/proxy-commerce.service.ts', '[items, total]', 'ProxyOrder.find(query).populate', 'ProxyOrder.countDocuments(query)'],
    ['src/app/api/agency/hosting/orders/route.ts', '[orders, total]', 'HostingOrder.find(filter)', 'HostingOrder.countDocuments(filter)'],
    ['src/app/api/agency/vps/orders/route.ts', '[orders, total]', 'VpsOrder.find(filter)', 'VpsOrder.countDocuments(filter)'],
  ]) {
    const body = source(file)
    const marker = `const ${tuple} = await Promise.all([`
    const start = body.indexOf(marker)
    assert.ok(start >= 0, `${file}: tuple missing`)
    assert.ok(body.indexOf(find, start) > start, `${file}: no find in tuple`)
    assert.ok(body.indexOf(count, start) > body.indexOf(find, start), `${file}: count must be second`)
  }
})

test('V4.5.1: escrow remains seven days, attachments stay image-only', () => {
  const escrow = source('src/features/marketplace/escrow-policy.mjs')
  const chat = source('src/components/marketplace/order-chat.tsx')
  assert.match(escrow, /168/)
  assert.match(chat, /image\/png/)
  assert.match(chat, /image\/jpeg/)
  assert.match(chat, /image\/webp/)
  assert.doesNotMatch(chat, /accept="video\//)
})
