#!/usr/bin/env bash
set -euo pipefail

print_help() {
  cat <<'EOF'
Deploy a prebuilt cycles ledger canister to the local dfx network.

This script creates a temporary dfx project so you do not need to modify the
current repo's dfx.json.

Environment variables:
  DFX_NETWORK          Target network. Default: local
  LEDGER_NAME          Temporary canister name in the temp dfx project. Default: cycles_ledger
  LEDGER_SPECIFIED_ID  Fixed local canister id. Default: um5iw-rqaaa-aaaaq-qaaba-cai
  LEDGER_DID_URL       Cycles ledger DID URL
  LEDGER_WASM_URL      Cycles ledger wasm URL
  LEDGER_INIT_ARG      Cycles ledger init arg
  LEDGER_MODE          Install mode. Default: auto
                       auto = installed canister uses upgrade, fresh canister uses install

Examples:
  tool/deploy-local-cycles-ledger.sh

  LEDGER_SPECIFIED_ID="" tool/deploy-local-cycles-ledger.sh
EOF
}

if [[ "${1:-}" == "--help" ]]; then
  print_help
  exit 0
fi

DFX_NETWORK="${DFX_NETWORK:-local}"
LEDGER_NAME="${LEDGER_NAME:-cycles_ledger}"
LEDGER_SPECIFIED_ID="${LEDGER_SPECIFIED_ID:-um5iw-rqaaa-aaaaq-qaaba-cai}"
LEDGER_DID_URL="${LEDGER_DID_URL:-https://github.com/dfinity/cycles-ledger/releases/download/cycles-ledger-v1.0.1/cycles-ledger.did}"
LEDGER_WASM_URL="${LEDGER_WASM_URL:-https://github.com/dfinity/cycles-ledger/releases/download/cycles-ledger-v1.0.1/cycles-ledger.wasm.gz}"
LEDGER_MODE="${LEDGER_MODE:-auto}"

if [[ -z "${LEDGER_INIT_ARG:-}" ]]; then
  LEDGER_INIT_ARG='( variant { Init = record { index_id = null; max_blocks_per_request = 9_999 : nat64 }},)'
fi

export TERM="${TERM:-xterm-256color}"
export TERM="xterm-256color"

require_cmd() {
  local cmd="$1"
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Missing command: $cmd" >&2
    exit 1
  fi
}

require_cmd dfx
require_cmd curl

canister_is_installed() {
  local ref="$1"
  local status
  status="$(env TERM="$TERM" dfx canister status "$ref" --network "$DFX_NETWORK" 2>/dev/null || true)"
  [[ -n "$status" ]] || return 1
  printf '%s\n' "$status" | grep -Eq 'Module hash:[[:space:]]+' || return 1
  if printf '%s\n' "$status" | grep -Eq 'Module hash:[[:space:]]+(None|none|null|-)$'; then
    return 1
  fi
  return 0
}

resolve_install_mode() {
  local requested="$1"
  local ref="$2"
  if [[ "$requested" != "auto" ]]; then
    printf '%s\n' "$requested"
    return 0
  fi

  if canister_is_installed "$ref"; then
    printf '%s\n' "upgrade"
  else
    printf '%s\n' "install"
  fi
}

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/deploy-local-cycles-ledger.XXXXXX")"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

materialize_source() {
  local source="$1"
  local target="$2"

  if [[ "$source" =~ ^https?:// ]]; then
    curl -LfsS "$source" -o "$target"
    printf '%s\n' "$target"
    return 0
  fi

  if [[ ! -f "$source" ]]; then
    echo "Missing file: $source" >&2
    exit 1
  fi

  printf '%s\n' "$source"
}

LOCAL_DID_PATH="$(materialize_source "$LEDGER_DID_URL" "$TMP_DIR/cycles_ledger.did")"
LOCAL_WASM_PATH="$(materialize_source "$LEDGER_WASM_URL" "$TMP_DIR/cycles_ledger.wasm.gz")"

cat >"$TMP_DIR/dfx.json" <<EOF
{
  "canisters": {
    "$LEDGER_NAME": {
      "type": "custom",
      "candid": "$LOCAL_DID_PATH",
      "wasm": "$LOCAL_WASM_PATH",
      "init_arg": "$LEDGER_INIT_ARG"
    }
  },
  "version": 1
}
EOF

echo "Temporary dfx project: $TMP_DIR"
echo "Target network: $DFX_NETWORK"
echo "Cycles ledger DID: $LOCAL_DID_PATH"
echo "Cycles ledger wasm: $LOCAL_WASM_PATH"

pushd "$TMP_DIR" >/dev/null

TARGET_CANISTER_REF="$LEDGER_NAME"
if [[ -n "$LEDGER_SPECIFIED_ID" ]]; then
  TARGET_CANISTER_REF="$LEDGER_SPECIFIED_ID"
fi

if [[ -z "$LEDGER_SPECIFIED_ID" ]] && ! env TERM="$TERM" dfx canister id "$LEDGER_NAME" --network "$DFX_NETWORK" >/dev/null 2>&1; then
  env TERM="$TERM" dfx canister create "$LEDGER_NAME" --network "$DFX_NETWORK"
fi

if [[ -n "$LEDGER_SPECIFIED_ID" ]]; then
  if env TERM="$TERM" dfx canister info "$LEDGER_SPECIFIED_ID" --network "$DFX_NETWORK" >/dev/null 2>&1; then
    echo "Reusing existing canister id: $LEDGER_SPECIFIED_ID"
  else
    env TERM="$TERM" dfx canister create "$LEDGER_NAME" \
      --network "$DFX_NETWORK" \
      --specified-id "$LEDGER_SPECIFIED_ID"
  fi
fi

EFFECTIVE_LEDGER_MODE="$(resolve_install_mode "$LEDGER_MODE" "$TARGET_CANISTER_REF")"
echo "Cycles ledger install mode: $EFFECTIVE_LEDGER_MODE"

INSTALL_ARGS=(
  canister install "$TARGET_CANISTER_REF"
  --network "$DFX_NETWORK"
  --mode "$EFFECTIVE_LEDGER_MODE"
  --yes
  --wasm "$LOCAL_WASM_PATH"
)

if [[ "$EFFECTIVE_LEDGER_MODE" == "install" || "$EFFECTIVE_LEDGER_MODE" == "reinstall" ]]; then
  INSTALL_ARGS+=(--argument-type idl --argument "$LEDGER_INIT_ARG")
fi

env TERM="$TERM" dfx "${INSTALL_ARGS[@]}"

if [[ -n "$LEDGER_SPECIFIED_ID" ]]; then
  LEDGER_CANISTER_ID="$LEDGER_SPECIFIED_ID"
else
  LEDGER_CANISTER_ID="$(env TERM="$TERM" dfx canister id "$LEDGER_NAME" --network "$DFX_NETWORK")"
fi

echo "Cycles ledger deployed:"
echo "  name: $LEDGER_NAME"
echo "  id:   $LEDGER_CANISTER_ID"
echo "  url:  http://127.0.0.1:4943/?canisterId=$LEDGER_CANISTER_ID"

popd >/dev/null

echo "Done."
