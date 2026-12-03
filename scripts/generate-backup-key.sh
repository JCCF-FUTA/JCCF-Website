#!/usr/bin/env bash
# Make the encryption key pair for the weekly backups (SETUP.md §11).
#   bash scripts/generate-backup-key.sh            → writes ~/jccf-backup-key.txt
#   bash scripts/generate-backup-key.sh /some/path → writes there (must be outside this repo)
# Prints ONLY the public key. The private key stays in the file: move it into the JCCF password
# manager, then delete the file. Without the private key no backup can ever be opened.
set -euo pipefail

OUT="${1:-$HOME/jccf-backup-key.txt}"
REPO="$(cd "$(dirname "$0")/.." && pwd)"

if ! command -v age-keygen >/dev/null 2>&1; then
  echo "age is not installed. Install it first:" >&2
  echo "  Ubuntu/Debian: sudo apt install age    macOS: brew install age    Windows: winget install FiloSottile.age" >&2
  exit 1
fi

OUT_DIR="$(cd "$(dirname "$OUT")" && pwd)"
case "$OUT_DIR/" in
  "$REPO"/*) echo "Refusing: $OUT is inside the repo. Choose a path outside it, e.g. ~/jccf-backup-key.txt" >&2; exit 1 ;;
esac
if [ -e "$OUT" ]; then
  echo "Refusing: $OUT already exists. If it is an old key, store it safely first, then move it away." >&2
  exit 1
fi

umask 077                                  # only you can read the file
age-keygen -o "$OUT" 2>/dev/null           # age-keygen's own message is hidden; nothing secret is printed
PUBLIC="$(age-keygen -y "$OUT")"

cat <<MSG

Backup key created.

PUBLIC key (safe to share; paste it as the GitHub secret AGE_PUBLIC_KEY):

  $PUBLIC

PRIVATE key: saved in $OUT (not shown here).
  1. Open that file and copy its whole contents into the JCCF password manager,
     in an entry named "JCCF backup private key (age)", shared with the owners.
  2. Check the entry saved correctly.
  3. Delete the file:  shred -u "$OUT"   (or: rm "$OUT")
Anyone holding the private key can read every backup, prayer requests included.
MSG
