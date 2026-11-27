/** Regression coverage: DB-backed public pages must not be prerendered by Next.js.
 * This protects secret-free GitHub builds while preserving runtime DB validation.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const read = (file) => readFileSync(join(root, file), 'utf8')
const dynamic = /export\s+const\s+dynamic\s*=\s*["']force-dynamic["']/u

const publicShellLayouts = [
  'src/app/community/layout.tsx',
  'src/app/marketplace/layout.tsx',
  'src/app/shop/layout.tsx',
  'src/app/shops/layout.tsx',
  'src/app/u/layout.tsx',
]

for (const layout of publicShellLayouts) {
  test(`${layout} only renders DB-backed public shell at runtime`, () => {
    const src = read(layout)
    assert.match(src, /VnhostPublicShell/u)
    assert.match(src, dynamic)
    assert.doesNotMatch(src, /force-static/u)
  })
}

test('community knowledge inherits runtime-only layout', () => {
  assert.match(read('src/app/community/knowledge/page.tsx'), /CommunityHome/u)
  assert.match(read('src/app/community/layout.tsx'), dynamic)
})

test('database-backed sitemap is generated at request time', () => {
  const src = read('src/app/sitemap.ts')
  assert.match(src, /await\s+connectDB\(\)/u)
  assert.match(src, dynamic)
})

test('MongoDB remains mandatory when a connection is needed', () => {
  const src = read('src/lib/db.ts')
  assert.match(src, /if\s*\(!mongoUri\)/u)
  assert.match(src, /MONGODB_URI is not defined/u)
})

test('Next.js build still typechecks the application', () => {
  assert.match(read('next.config.mjs'), /ignoreBuildErrors:\s*false/u)
})
