#!/usr/bin/env bash
# Import the verified source archive into the VNHOST private GitHub repository.
# Does not use force-push; never requires entering API keys into this script.
set -euo pipefail

SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_URL="${VNHOST_GIT_REPO_URL:-https://github.com/vnhostvn-cyber/smmpanel.git}"
BRANCH="${VNHOST_GIT_BRANCH:-main}"

for cmd in git node tar mktemp; do
  command -v "$cmd" >/dev/null || { echo "Missing prerequisite: $cmd" >&2; exit 1; }
done

if [[ ! -f "$SOURCE_DIR/package-lock.json" || ! -f "$SOURCE_DIR/scripts/repo-upload-preflight.mjs" ]]; then
  echo 'Not a complete source directory: missing package-lock or safety scanner.' >&2
  exit 1
fi

WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/vnhost-github-import.XXXXXXXX")"
trap 'rm -rf "$WORK_DIR"' EXIT

# The user requested a deployment .env INSIDE THE ZIP, but it MUST NOT be
# uploaded to GitHub. Filter all credentials BEFORE the preflight scan and copy.
mkdir -p "$WORK_DIR/safe-source"
tar -C "$SOURCE_DIR" \
  --exclude='./.git' --exclude='./node_modules' --exclude='./.next' \
  --exclude='./coverage' --exclude='./out' --exclude='./build' \
  --exclude='./tsconfig.tsbuildinfo' --exclude='./next-env.d.ts' \
  --exclude='./.env' --exclude='./.env.*' --exclude='./.npmrc' \
  --exclude='./*.pem' --exclude='./*.key' --exclude='./*.p12' \
  --exclude='./.github/workflows' \
  -cf - . | tar -C "$WORK_DIR/safe-source" -xf -
# Re-add public, credential-free .env.example if present.
if [[ -f "$SOURCE_DIR/.env.example" ]]; then cp "$SOURCE_DIR/.env.example" "$WORK_DIR/safe-source/.env.example"; fi
node "$SOURCE_DIR/scripts/repo-upload-preflight.mjs" "$WORK_DIR/safe-source"

echo "Cloning $REPO_URL ($BRANCH) ..."
git clone --branch "$BRANCH" --single-branch "$REPO_URL" "$WORK_DIR/repo"

# Copy only the safe, scanned application source while preserving Git history.
tar -C "$WORK_DIR/safe-source" -cf - . | tar -C "$WORK_DIR/repo" -xf -

cd "$WORK_DIR/repo"
git add -A
if git diff --cached --quiet; then
  echo 'Repository already has these source files. Nothing to push.'
  exit 0
fi

git diff --cached --stat | tail -n 25
git commit -m 'Import VNHOST V4.5.4 + SMMPANEL2 P45 live checkout phase 1'
git push origin "HEAD:$BRANCH"
echo "Successfully pushed verified source to $REPO_URL ($BRANCH)."
