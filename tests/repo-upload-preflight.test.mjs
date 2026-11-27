import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scanRepository } from '../scripts/repo-upload-preflight.mjs';

function fixture(files, fn) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'vnhost-repo-preflight-'));
  try {
    for (const [relative, value] of Object.entries(files)) {
      const target = path.join(root, relative);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, value);
    }
    return fn(scanRepository(root));
  } finally { rmSync(root, { recursive: true, force: true }); }
}

test('safe example config is allowed', () => fixture({'.env.example': 'SMM_CHECKOUT_ENABLED=false\n', 'README.md': 'safe'}, r => assert.deepEqual(r.issues, [])));
test('rejects production env files and local npm credentials', () => fixture({'.env.production':'JWT_SECRET=x', '.npmrc':'//registry.npmjs.org/:_authToken=x'}, r => assert.equal(r.issues.length, 2)));
test('rejects private key blocks', () => fixture({'src/test.ts':'const x=`-----BEGIN ' + 'PRIVATE KEY-----`;'}, r => assert.match(r.issues.join(' '), /private key/)));
test('does not inspect ignored dependency directories', () => fixture({'node_modules/.env':'x', '.next/.env':'x'}, r => assert.deepEqual(r.issues, [])));

test('rejects historical backup files so old credentials cannot leak', () => fixture({'src/legacy.ts.bak_2026': 'old code'}, r => assert.match(r.issues.join(' '), /credential filename/)));
