#!/usr/bin/env bash
set -euo pipefail

print_help() {
  cat <<'EOF'
Deploy a local ICP ledger canister to the local dfx network.

This script creates a temporary dfx project so you do not need to modify the
current repo's dfx.json.

Environment variables:
  DFX_NETWORK                    Target network. Default: local
  ICP_LEDGER_NAME               Temporary canister name in the temp dfx project. Default: icp_ledger
  ICP_LEDGER_SPECIFIED_ID       Fixed local canister id. Default: ryjl3-tyaaa-aaaaa-aaaba-cai
  ICP_LEDGER_WASM_URL           ICP ledger wasm URL
  ICP_LEDGER_DID_URL            ICP ledger did URL
  ICP_LEDGER_MODE               Install mode. Default: auto
                                auto = installed canister uses upgrade, fresh canister uses install
  ICP_LEDGER_MINTER_IDENTITY    Local dfx identity used as minter. Default: minter
  ICP_LEDGER_BOOTSTRAP_E8S      Initial balance minted to the current dfx identity account. Default: 100_000_000_000
  ICP_LEDGER_TOKEN_SYMBOL       Token symbol. Default: LICP
  ICP_LEDGER_TOKEN_NAME         Token name. Default: Local ICP
  ICP_LEDGER_INIT_ARG           Full init arg override. If set, account bootstrap defaults are skipped.

Examples:
  tool/deploy-local-icp-ledger.sh

  ICP_LEDGER_MODE=reinstall tool/deploy-local-icp-ledger.sh

  ICP_LEDGER_BOOTSTRAP_E8S=0 tool/deploy-local-icp-ledger.sh
EOF
}

if [[ "${1:-}" == "--help" ]]; then
  print_help
  exit 0
fi

DFX_NETWORK="${DFX_NETWORK:-local}"
ICP_LEDGER_NAME="${ICP_LEDGER_NAME:-icp_ledger}"
ICP_LEDGER_SPECIFIED_ID="${ICP_LEDGER_SPECIFIED_ID:-ryjl3-tyaaa-aaaaa-aaaba-cai}"
ICP_LEDGER_MODE="${ICP_LEDGER_MODE:-auto}"
ICP_LEDGER_MINTER_IDENTITY="${ICP_LEDGER_MINTER_IDENTITY:-minter}"
ICP_LEDGER_BOOTSTRAP_E8S="${ICP_LEDGER_BOOTSTRAP_E8S:-100_000_000_000}"
ICP_LEDGER_TOKEN_SYMBOL="${ICP_LEDGER_TOKEN_SYMBOL:-LICP}"
ICP_LEDGER_TOKEN_NAME="${ICP_LEDGER_TOKEN_NAME:-Local ICP}"
ICP_VERSION="${ICP_VERSION:-6dcfafb491092704d374317d9a72a7ad2475d7c9}"
ICP_LEDGER_WASM_URL="${ICP_LEDGER_WASM_URL:-https://download.dfinity.systems/ic/$ICP_VERSION/canisters/ledger-canister.wasm.gz}"
ICP_LEDGER_DID_URL="${ICP_LEDGER_DID_URL:-https://raw.githubusercontent.com/dfinity/ic/$ICP_VERSION/rs/ledger_suite/icp/ledger.did}"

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

canister_exists() {
  local ref="$1"
  env TERM="$TERM" dfx canister info "$ref" --network "$DFX_NETWORK" >/dev/null 2>&1
}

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

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/deploy-local-icp-ledger.XXXXXX")"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
FRONTEND_LOCAL_RUNTIME_FILE="$REPO_ROOT/frontend/src/config/localRuntime.generated.js"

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

extract_generated_ii_id() {
  if [[ ! -f "$FRONTEND_LOCAL_RUNTIME_FILE" ]]; then
    return 0
  fi

  sed -n "s/.*iiCanisterId:[[:space:]]*'\\([^']*\\)'.*/\\1/p" "$FRONTEND_LOCAL_RUNTIME_FILE" | head -n 1
}

extract_generated_identity_provider_url() {
  if [[ ! -f "$FRONTEND_LOCAL_RUNTIME_FILE" ]]; then
    return 0
  fi

  sed -n "s/.*identityProviderUrl:[[:space:]]*'\\([^']*\\)'.*/\\1/p" "$FRONTEND_LOCAL_RUNTIME_FILE" | head -n 1
}

if [[ -z "${ICP_LEDGER_INIT_ARG:-}" ]]; then
  env TERM="$TERM" dfx identity get-principal --identity "$ICP_LEDGER_MINTER_IDENTITY" >/dev/null 2>&1 || \
    env TERM="$TERM" dfx identity new "$ICP_LEDGER_MINTER_IDENTITY" --storage-mode=plaintext >/dev/null 2>&1

  MINTER_ACCOUNT_ID="$(env TERM="$TERM" dfx ledger account-id --identity "$ICP_LEDGER_MINTER_IDENTITY")"
  BOOTSTRAP_ACCOUNT_ID="$(env TERM="$TERM" dfx ledger account-id)"

  if [[ "$ICP_LEDGER_BOOTSTRAP_E8S" == "0" ]]; then
    INITIAL_VALUES_BLOCK='vec {}'
  else
    INITIAL_VALUES_BLOCK="vec { record { \"$BOOTSTRAP_ACCOUNT_ID\"; record { e8s = $ICP_LEDGER_BOOTSTRAP_E8S : nat64; }; }; }"
  fi

  ICP_LEDGER_INIT_ARG=$(cat <<EOF
(variant {
  Init = record {
    minting_account = "$MINTER_ACCOUNT_ID";
    initial_values = $INITIAL_VALUES_BLOCK;
    send_whitelist = vec {};
    transfer_fee = opt record { e8s = 10_000 : nat64; };
    token_symbol = opt "$ICP_LEDGER_TOKEN_SYMBOL";
    token_name = opt "$ICP_LEDGER_TOKEN_NAME";
  }
})
EOF
)
fi

LOCAL_DID_PATH="$(materialize_source "$ICP_LEDGER_DID_URL" "$TMP_DIR/icp_ledger.did")"
LOCAL_WASM_PATH="$(materialize_source "$ICP_LEDGER_WASM_URL" "$TMP_DIR/icp_ledger.wasm.gz")"
INIT_ARG_FILE="$TMP_DIR/icp_ledger.init.did"

printf '%s\n' "$ICP_LEDGER_INIT_ARG" >"$INIT_ARG_FILE"

cat >"$TMP_DIR/dfx.json" <<EOF
{
  "canisters": {
    "$ICP_LEDGER_NAME": {
      "type": "custom",
      "candid": "$LOCAL_DID_PATH",
      "wasm": "$LOCAL_WASM_PATH"
    }
  },
  "version": 1
}
EOF

echo "Temporary dfx project: $TMP_DIR"
echo "Target network: $DFX_NETWORK"
echo "ICP ledger DID: $LOCAL_DID_PATH"
echo "ICP ledger wasm: $LOCAL_WASM_PATH"
echo "ICP ledger init arg file: $INIT_ARG_FILE"

pushd "$TMP_DIR" >/dev/null

TARGET_CANISTER_REF="$ICP_LEDGER_NAME"
if [[ -n "$ICP_LEDGER_SPECIFIED_ID" ]]; then
  TARGET_CANISTER_REF="$ICP_LEDGER_SPECIFIED_ID"
fi

if [[ -z "$ICP_LEDGER_SPECIFIED_ID" ]] && ! env TERM="$TERM" dfx canister id "$ICP_LEDGER_NAME" --network "$DFX_NETWORK" >/dev/null 2>&1; then
  env TERM="$TERM" dfx canister create "$ICP_LEDGER_NAME" --network "$DFX_NETWORK"
fi

if [[ -n "$ICP_LEDGER_SPECIFIED_ID" ]]; then
  if canister_exists "$ICP_LEDGER_SPECIFIED_ID"; then
    echo "Reusing existing canister id: $ICP_LEDGER_SPECIFIED_ID"
  else
    env TERM="$TERM" dfx canister create "$ICP_LEDGER_NAME" \
      --network "$DFX_NETWORK" \
      --specified-id "$ICP_LEDGER_SPECIFIED_ID"
  fi
fi

EFFECTIVE_LEDGER_MODE="$(resolve_install_mode "$ICP_LEDGER_MODE" "$TARGET_CANISTER_REF")"
echo "ICP ledger install mode: $EFFECTIVE_LEDGER_MODE"

INSTALL_ARGS=(
  canister install "$TARGET_CANISTER_REF"
  --network "$DFX_NETWORK"
  --mode "$EFFECTIVE_LEDGER_MODE"
  --yes
  --wasm "$LOCAL_WASM_PATH"
)

if [[ "$EFFECTIVE_LEDGER_MODE" == "install" || "$EFFECTIVE_LEDGER_MODE" == "reinstall" ]]; then
  INSTALL_ARGS+=(--argument-type idl --argument-file "$INIT_ARG_FILE")
fi

env TERM="$TERM" dfx "${INSTALL_ARGS[@]}"

if [[ -n "$ICP_LEDGER_SPECIFIED_ID" ]]; then
  ICP_LEDGER_CANISTER_ID="$ICP_LEDGER_SPECIFIED_ID"
else
  ICP_LEDGER_CANISTER_ID="$(env TERM="$TERM" dfx canister id "$ICP_LEDGER_NAME" --network "$DFX_NETWORK")"
fi

cat >"$FRONTEND_LOCAL_RUNTIME_FILE" <<EOF
export const LOCAL_RUNTIME_OVERRIDES = {
  iiCanisterId: '$(extract_generated_ii_id)',
  identityProviderUrl: '$(extract_generated_identity_provider_url)',
  icpLedgerCanisterId: '$ICP_LEDGER_CANISTER_ID'
};
EOF

echo "ICP ledger deployed:"
echo "  name: $ICP_LEDGER_NAME"
echo "  id:   $ICP_LEDGER_CANISTER_ID"
echo "  url:  http://127.0.0.1:4943/?canisterId=$ICP_LEDGER_CANISTER_ID"
echo "Updated frontend local runtime config:"
echo "  file: $FRONTEND_LOCAL_RUNTIME_FILE"

popd >/dev/null

echo "Done."
