#!/usr/bin/env bash
# Build Phase 3/6 locally on a network-connected development machine.
# Uses npm ci (lockfile), runs tests, typechecks, then Next.js webpack build.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
node -e 'const [major,minor]=process.versions.node.split(".").map(Number);if(major<20||(major===20&&minor<9)){console.error("Node.js >= 20.9 required by Next.js 16");process.exit(1)}'
echo '[1/5] Installing locked dependencies (npm registry access required)'
if [[ "${SKIP_INSTALL:-0}" != "1" ]]; then npm ci --no-audit --no-fund; fi
echo '[2/5] Unit and policy regression tests'
npm run test:marketplace
echo '[3/5] TypeScript syntax scan'
node scripts/marketplace-parse-check.cjs
echo '[4/5] TypeScript semantic typecheck'
npm run typecheck
echo '[5/5] Next.js production build'
npm run build
echo 'BUILD OK. This does not verify live MongoDB, ShopClone7 API or banking flows.'
