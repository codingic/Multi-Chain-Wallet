#!/usr/bin/env bash
set -euo pipefail

print_help() {
  cat <<'EOF'
Deploy a prebuilt chain-fusion-signer canister to a local dfx network.

This script creates a temporary dfx project so you do not need to edit the
current repo's dfx.json just to install the signer wasm.

Environment variables:
  DFX_NETWORK         Target network. Default: local
  SIGNER_NAME         Temporary canister name in the temp dfx project. Default: signer
  SIGNER_SPECIFIED_ID Fixed local canister id. Default: grghe-syaaa-aaaar-qabyq-cai
  SIGNER_WASM         Path to signer.wasm.gz
  SIGNER_DID          Path to signer.did
  SIGNER_ARGS         Path to signer.args.did
  SIGNER_MODE         Install mode. Default: reinstall

Examples:
  scripts/deploy-signer.sh

  SIGNER_SPECIFIED_ID="" scripts/deploy-signer.sh

  SIGNER_WASM=/path/to/signer.wasm.gz \
  SIGNER_DID=/path/to/signer.did \
  SIGNER_ARGS=/path/to/signer.args.did \
  scripts/deploy-signer.sh
EOF
}

if [[ "${1:-}" == "--help" ]]; then
  print_help
  exit 0
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DFX_NETWORK="${DFX_NETWORK:-local}"
SIGNER_NAME="${SIGNER_NAME:-signer}"
SIGNER_SPECIFIED_ID="${SIGNER_SPECIFIED_ID:-grghe-syaaa-aaaar-qabyq-cai}"
SIGNER_WASM="${SIGNER_WASM:-/tmp/chain-fusion-signer/out/signer.wasm.gz}"
SIGNER_DID="${SIGNER_DID:-/tmp/chain-fusion-signer/out/signer.did}"
SIGNER_ARGS="${SIGNER_ARGS:-/tmp/chain-fusion-signer/out/signer.args.did}"
SIGNER_MODE="${SIGNER_MODE:-reinstall}"

export TERM="${TERM:-xterm-256color}"
export TERM="xterm-256color"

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

require_cmd dfx
require_file "$SIGNER_WASM"
require_file "$SIGNER_DID"
require_file "$SIGNER_ARGS"

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/deploy-signer.XXXXXX")"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

DFX_JSON="$TMP_DIR/dfx.json"

cat >"$DFX_JSON" <<EOF
{
  "canisters": {
    "$SIGNER_NAME": {
      "type": "custom",
      "candid": "$SIGNER_DID",
      "wasm": "$SIGNER_WASM",
      "init_arg_file": "$SIGNER_ARGS"
    }
  },
  "version": 1
}
EOF

echo "Temporary dfx project: $TMP_DIR"
echo "Target network: $DFX_NETWORK"
echo "Signer wasm: $SIGNER_WASM"
echo "Signer did: $SIGNER_DID"
echo "Signer args: $SIGNER_ARGS"

pushd "$TMP_DIR" >/dev/null

if ! env TERM="$TERM" dfx canister id "$SIGNER_NAME" --network "$DFX_NETWORK" >/dev/null 2>&1; then
  CREATE_ARGS=(
    canister create "$SIGNER_NAME"
    --network "$DFX_NETWORK"
  )
  if [[ -n "$SIGNER_SPECIFIED_ID" ]]; then
    CREATE_ARGS+=(--specified-id "$SIGNER_SPECIFIED_ID")
  fi
  env TERM="$TERM" dfx "${CREATE_ARGS[@]}"
fi

env TERM="$TERM" dfx canister install "$SIGNER_NAME" \
  --network "$DFX_NETWORK" \
  --mode "$SIGNER_MODE" \
  --wasm "$SIGNER_WASM" \
  --argument-file "$SIGNER_ARGS"

SIGNER_CANISTER_ID="$(env TERM="$TERM" dfx canister id "$SIGNER_NAME" --network "$DFX_NETWORK")"
echo "Signer deployed:"
echo "  name: $SIGNER_NAME"
echo "  id:   $SIGNER_CANISTER_ID"
echo "  ui:   http://127.0.0.1:4943/?canisterId=xjaw7-xp777-77774-qaajq-cai&id=$SIGNER_CANISTER_ID"

popd >/dev/null

echo "Done."
