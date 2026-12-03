#!/usr/bin/env bash
# Copy environment variables from .env.local to Vercel (Production and Preview).
#
#   npm i -g vercel        # once
#   vercel login           # once
#   vercel link            # once, in this folder: pick the JCCF-Website project
#   bash scripts/push-env-to-vercel.sh               # adds variables Vercel doesn't have yet
#   bash scripts/push-env-to-vercel.sh --overwrite   # replaces the ones it already has
#
# Safety:
#  - Values go straight from a pipe into the Vercel CLI. They are never printed, logged or echoed.
#  - Empty values are skipped.
#  - Only names listed in .env.example are sent, so stray or old variables stay local.
#  - NEXT_PUBLIC_SHOW_SAMPLE_CONTENT is never sent to Production.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE=".env.local"
OVERWRITE=0
[ "${1:-}" = "--overwrite" ] && OVERWRITE=1

command -v vercel >/dev/null 2>&1 || { echo "Vercel CLI not found. Install it: npm i -g vercel" >&2; exit 1; }
[ -f .vercel/project.json ] || { echo "This folder isn't linked to Vercel yet. Run: vercel link" >&2; exit 1; }
[ -f "$ENV_FILE" ] || { echo "$ENV_FILE not found." >&2; exit 1; }
node -e 'require("node:util").parseEnv || process.exit(1)' 2>/dev/null || { echo "Needs Node 21.7 or newer." >&2; exit 1; }

# Names (never values) that have a non-empty value in .env.local AND appear in .env.example.
NAMES="$(node -e '
  const { parseEnv } = require("node:util");
  const fs = require("node:fs");
  const local = parseEnv(fs.readFileSync(process.argv[1], "utf8"));
  const allowed = new Set(fs.readFileSync(".env.example", "utf8").split("\n").map((l) => (l.match(/^([A-Z0-9_]+)=/) || [])[1]).filter(Boolean));
  const skipped = Object.keys(local).filter((k) => !allowed.has(k));
  if (skipped.length) console.error("Not in .env.example, not sent: " + skipped.join(", "));
  console.log(Object.keys(local).filter((k) => allowed.has(k) && String(local[k]).trim() !== "").join(" "));
' "$ENV_FILE")"

# Writes one value to stdout (for the pipe only).
value_of() {
  node -e '
    const { parseEnv } = require("node:util");
    process.stdout.write(String(parseEnv(require("node:fs").readFileSync(process.argv[1], "utf8"))[process.argv[2]] ?? ""));
  ' "$ENV_FILE" "$1"
}

added=0; kept=0; failed=0
for name in $NAMES; do
  for target in production preview; do
    if [ "$name" = "NEXT_PUBLIC_SHOW_SAMPLE_CONTENT" ] && [ "$target" = "production" ]; then
      echo "never   $name → production"; continue
    fi
    if [ "$OVERWRITE" = 1 ]; then
      vercel env rm "$name" "$target" --yes >/dev/null 2>&1 || true
    fi
    if out="$(value_of "$name" | vercel env add "$name" "$target" 2>&1 >/dev/null)"; then
      echo "added   $name → $target"; added=$((added + 1))
    elif printf '%s' "$out" | grep -qi "already"; then
      echo "kept    $name → $target (already set; use --overwrite to replace)"; kept=$((kept + 1))
    else
      echo "FAILED  $name → $target (check with: vercel env ls)"; failed=$((failed + 1))
    fi
  done
done

echo
echo "Done: $added added, $kept already set, $failed failed. Values were not shown."
echo "Redeploy for the changes to take effect: vercel --prod (or push to main)."
