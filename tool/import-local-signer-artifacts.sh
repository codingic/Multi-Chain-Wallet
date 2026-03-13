#!/usr/bin/env bash
set -euo pipefail

print_help() {
  cat <<'EOF'
Copy chain-fusion-signer artifacts into the repository-local tool artifacts directory.

Usage:
  tool/import-local-signer-artifacts.sh /path/to/chain-fusion-signer/out

Expected source files:
  signer.wasm.gz
  signer.did
  signer.args.did

Default destination:
  tool/artifacts/chain-fusion-signer/out
EOF
}

if [[ "${1:-}" == "--help" || $# -lt 1 ]]; then
  print_help
  [[ $# -lt 1 ]] && exit 1
  exit 0
fi

SOURCE_DIR="$1"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST_DIR="${SIGNER_ARTIFACTS_DIR:-$SCRIPT_DIR/artifacts/chain-fusion-signer/out}"

require_file() {
  local path="$1"
  if [[ ! -f "$path" ]]; then
    echo "Missing file: $path" >&2
    exit 1
  fi
}

require_cmd() {
  local cmd="$1"
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Missing command: $cmd" >&2
    exit 1
  fi
}

require_cmd cp
require_cmd mkdir

SOURCE_WASM="$SOURCE_DIR/signer.wasm.gz"
SOURCE_DID="$SOURCE_DIR/signer.did"
SOURCE_ARGS="$SOURCE_DIR/signer.args.did"

require_file "$SOURCE_WASM"
require_file "$SOURCE_DID"
require_file "$SOURCE_ARGS"

mkdir -p "$DEST_DIR"
cp "$SOURCE_WASM" "$DEST_DIR/signer.wasm.gz"
cp "$SOURCE_DID" "$DEST_DIR/signer.did"
cp "$SOURCE_ARGS" "$DEST_DIR/signer.args.did"

echo "Signer artifacts imported:"
echo "  source:      $SOURCE_DIR"
echo "  destination: $DEST_DIR"
