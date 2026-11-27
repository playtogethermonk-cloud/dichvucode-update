#!/usr/bin/env node
/**
 * P43 repository upload safety gate. Pure Node.js, no npm install needed.
 * Blocks obvious secret files and embedded credential material in the source bundle.
 * This cannot replace a dedicated GitHub secret scanner or a manual review.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SKIP = new Set(['.git', 'node_modules', '.next', 'out', 'coverage', 'build', '.turbo']);
const TEXT_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.md', '.mdx', '.yml', '.yaml', '.sh', '.txt', '.xml', '.html', '.css', '.env', '.ini', '.toml', '.conf']);
const BYPASS_ENV = new Set(['.env.example', '.env.sample', '.env.template', '.env.dist']);
const BLOCKED_FILES = new Set(['.npmrc', '.git-credentials', 'credentials.json', 'service-account.json', 'id_rsa', 'id_ed25519']);
const BAD_CONTENT = [
  ['private key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ['GitHub PAT', /(?:ghp_[a-zA-Z0-9]{36}|github_pat_[a-zA-Z0-9_]{70,})/],
  ['AWS access key', /AKIA[0-9A-Z]{16}/],
  ['OpenAI API key', /sk-proj-[a-zA-Z0-9_-]{35,}/],
];
const MAX_FILE_BYTES = 100 * 1024 * 1024;

function blockedName(name) {
  const lower = name.toLowerCase();
  return (lower === '.env' || (lower.startsWith('.env.') && !BYPASS_ENV.has(lower))) ||
    BLOCKED_FILES.has(lower) || /\.(?:pem|p12|pfx|key)$/.test(lower) || /\.(?:bak(?:_.*)?|old|orig)$/.test(lower);
}

export function scanRepository(root) {
  const issues = [];
  let files = 0;
  let bytes = 0;
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      if (item.isDirectory() && SKIP.has(item.name)) continue;
      const full = path.join(dir, item.name);
      const rel = path.relative(root, full).replaceAll(path.sep, '/');
      if (item.isSymbolicLink()) {
        issues.push(`${rel}: symbolic link requires manual review`);
        continue;
      }
      if (item.isDirectory()) { stack.push(full); continue; }
      if (!item.isFile()) continue;
      files++;
      const size = fs.statSync(full).size;
      bytes += size;
      if (size > MAX_FILE_BYTES) issues.push(`${rel}: exceeds GitHub single-file 100 MiB ceiling`);
      if (blockedName(item.name)) issues.push(`${rel}: credential filename must not be published`);
      if (size <= 2 * 1024 * 1024 && TEXT_EXT.has(path.extname(item.name).toLowerCase())) {
        const value = fs.readFileSync(full, 'utf8');
        for (const [label, regex] of BAD_CONTENT) {
          if (regex.test(value)) issues.push(`${rel}: possible ${label} material`);
        }
      }
    }
  }
  return { files, bytes, issues };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const root = path.resolve(process.argv[2] || '.');
  const results = scanRepository(root);
  console.log(`Repo preflight: ${results.files} files, ${(results.bytes / 1024 / 1024).toFixed(2)} MiB (excluded build/git folders)`);
  for (const issue of results.issues) console.error(`BLOCKED: ${issue}`);
  if (results.issues.length) process.exitCode = 1;
  else console.log('PASS: no prohibited filename, symlink or high-confidence secret pattern detected.');
}
