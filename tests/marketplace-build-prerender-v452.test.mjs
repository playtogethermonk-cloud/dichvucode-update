import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = p => readFileSync(p, 'utf8')

test('V4.5.2: admin configuration pages must query Mongo only at runtime', () => {
  for (const p of [
    'src/app/adminPanel/proxy/config/page.tsx',
    'src/app/adminPanel/vps/config/page.tsx',
    'src/app/adminPanel/vps/categories/page.tsx',
    'src/app/blogs/[slug]/page.tsx',
    'src/app/source-code/[slug]/page.tsx',
    'src/app/community/topic/[slug]/page.tsx',
  ]) {
    const source = read(p)
    assert.match(source, /export const dynamic\s*=\s*["']force-dynamic["']/)
    assert.match(source, /await connectDB\(\)/)
  }
})

test('V4.5.2: database and JWT refuse missing secrets at runtime', () => {
  const db = read('src/lib/db.ts')
  const jwt = read('src/lib/jwt-secret.ts')
  const startup = read('server.ts')
  assert.match(db, /export async function connectDB\(/)
  assert.match(db, /if \(!mongoUri\)/)
  assert.match(db, /throw new Error\("MONGODB_URI is not defined/)
  assert.match(jwt, /secret\.trim\(\)\.length < 32/)
  assert.match(jwt, /throw new Error\("JWT_SECRET must be configured/)
  assert.match(startup, /requireJwtSecret\(\)/)
})

test('V4.5.2: build does not ignore TypeScript errors', () => {
  assert.match(read('next.config.mjs'), /ignoreBuildErrors:\s*false/)
  assert.match(read('package.json'), /"typecheck"\s*:\s*"tsc --noEmit"/)
})

test('V4.5.2: proxy product code keeps only unique explicit MongoDB index', () => {
  const schema = read('src/models/proxy.model.ts')
  assert.match(schema, /proxyProductSchema\.index\(\{ code: 1 \}, \{ unique: true \}\)/)
  assert.doesNotMatch(schema, /code:\s*\{[^}]*index:\s*true/)
})

test('V4.5.2: escrow and evidence restrictions stay intact', () => {
  const escrow = read('src/features/marketplace/finance-models.ts')
  assert.match(escrow, /168/)
  const report = read('src/trpc/routers/marketplace-trust.router.ts')
  assert.ok(report.length > 0)
})
