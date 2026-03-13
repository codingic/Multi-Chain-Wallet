#!/usr/bin/env bash
set -euo pipefail

print_help() {
  cat <<'EOF'
Deploy a prebuilt Internet Identity canister to the local dfx network.

This script creates a temporary dfx project so you do not need to modify the
current repo's dfx.json.

Environment variables:
  DFX_NETWORK         Target network. Default: local
  II_NAME             Temporary canister name in the temp dfx project. Default: internet_identity
  II_SPECIFIED_ID     Fixed local canister id. Default: empty
                      If empty, the script first tries to reuse the iiCanisterId stored in
                      frontend/src/config/localRuntime.generated.js
  II_DID_URL          Internet Identity DID URL
  II_WASM_URL         Internet Identity dev wasm URL
  II_INIT_ARG         Internet Identity init arg
  II_MODE             Install mode. Default: auto
                      auto = installed canister uses upgrade, fresh canister uses install

Examples:
  tool/deploy-local-internet-identity.sh

  II_SPECIFIED_ID="" tool/deploy-local-internet-identity.sh
EOF
}

if [[ "${1:-}" == "--help" ]]; then
  print_help
  exit 0
fi

DFX_NETWORK="${DFX_NETWORK:-local}"
II_NAME="${II_NAME:-internet_identity}"
II_SPECIFIED_ID="${II_SPECIFIED_ID:-}"
# Use the release pinned by the official Internet Identity repo's local replica example.
# Override II_DID_URL / II_WASM_URL if you explicitly want another release.
II_DID_URL="${II_DID_URL:-https://github.com/dfinity/internet-identity/releases/download/release-2025-04-04-v3/internet_identity.did}"
II_WASM_URL="${II_WASM_URL:-https://github.com/dfinity/internet-identity/releases/download/release-2025-04-04-v3/internet_identity_dev.wasm.gz}"
II_MODE="${II_MODE:-auto}"

if [[ -z "${II_INIT_ARG:-}" ]]; then
  II_INIT_ARG='(opt record { captcha_config = opt record { max_unsolved_captchas= 50:nat64; captcha_trigger = variant {Static = variant {CaptchaDisabled}}}})'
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

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/deploy-local-ii.XXXXXX")"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
FRONTEND_LOCAL_RUNTIME_FILE="$REPO_ROOT/frontend/src/config/localRuntime.generated.js"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

extract_generated_ii_id() {
  if [[ ! -f "$FRONTEND_LOCAL_RUNTIME_FILE" ]]; then
    return 0
  fi

  sed -n "s/.*iiCanisterId:[[:space:]]*'\\([^']*\\)'.*/\\1/p" "$FRONTEND_LOCAL_RUNTIME_FILE" | head -n 1
}

extract_generated_icp_ledger_id() {
  if [[ ! -f "$FRONTEND_LOCAL_RUNTIME_FILE" ]]; then
    return 0
  fi

  sed -n "s/.*icpLedgerCanisterId:[[:space:]]*'\\([^']*\\)'.*/\\1/p" "$FRONTEND_LOCAL_RUNTIME_FILE" | head -n 1
}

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

LOCAL_DID_PATH="$(materialize_source "$II_DID_URL" "$TMP_DIR/internet_identity.did")"
LOCAL_WASM_PATH="$(materialize_source "$II_WASM_URL" "$TMP_DIR/internet_identity_dev.wasm.gz")"

cat >"$TMP_DIR/dfx.json" <<EOF
{
  "canisters": {
    "$II_NAME": {
      "type": "custom",
      "candid": "$LOCAL_DID_PATH",
      "wasm": "$LOCAL_WASM_PATH",
      "init_arg": "$II_INIT_ARG",
      "frontend": {}
    }
  },
  "version": 1
}
EOF

echo "Temporary dfx project: $TMP_DIR"
echo "Target network: $DFX_NETWORK"
echo "Internet Identity DID: $LOCAL_DID_PATH"
echo "Internet Identity wasm: $LOCAL_WASM_PATH"

pushd "$TMP_DIR" >/dev/null

TARGET_CANISTER_REF="$II_NAME"
REUSED_GENERATED_II_ID=""
if [[ -n "$II_SPECIFIED_ID" ]]; then
  TARGET_CANISTER_REF="$II_SPECIFIED_ID"
else
  GENERATED_II_ID="$(extract_generated_ii_id)"
  if [[ -n "$GENERATED_II_ID" ]] && canister_exists "$GENERATED_II_ID"; then
    REUSED_GENERATED_II_ID="$GENERATED_II_ID"
    TARGET_CANISTER_REF="$GENERATED_II_ID"
    echo "Reusing generated local II id: $GENERATED_II_ID"
  fi
fi

if [[ -z "$II_SPECIFIED_ID" && -z "$REUSED_GENERATED_II_ID" ]] && ! env TERM="$TERM" dfx canister id "$II_NAME" --network "$DFX_NETWORK" >/dev/null 2>&1; then
  env TERM="$TERM" dfx canister create "$II_NAME" --network "$DFX_NETWORK"
fi

if [[ -n "$II_SPECIFIED_ID" ]]; then
  if canister_exists "$II_SPECIFIED_ID"; then
    echo "Reusing existing canister id: $II_SPECIFIED_ID"
  else
    env TERM="$TERM" dfx canister create "$II_NAME" \
      --network "$DFX_NETWORK" \
      --specified-id "$II_SPECIFIED_ID"
  fi
fi

EFFECTIVE_II_MODE="$(resolve_install_mode "$II_MODE" "$TARGET_CANISTER_REF")"
echo "Internet Identity install mode: $EFFECTIVE_II_MODE"

INSTALL_ARGS=(
  canister install "$TARGET_CANISTER_REF"
  --network "$DFX_NETWORK"
  --mode "$EFFECTIVE_II_MODE"
  --yes
  --wasm "$LOCAL_WASM_PATH"
)

if [[ "$EFFECTIVE_II_MODE" == "install" || "$EFFECTIVE_II_MODE" == "reinstall" ]]; then
  INSTALL_ARGS+=(--argument-type idl --argument "$II_INIT_ARG")
fi

env TERM="$TERM" dfx "${INSTALL_ARGS[@]}"

if [[ -n "$II_SPECIFIED_ID" ]]; then
  II_CANISTER_ID="$II_SPECIFIED_ID"
elif [[ -n "$REUSED_GENERATED_II_ID" ]]; then
  II_CANISTER_ID="$REUSED_GENERATED_II_ID"
else
  II_CANISTER_ID="$(env TERM="$TERM" dfx canister id "$II_NAME" --network "$DFX_NETWORK")"
fi

echo "Internet Identity deployed:"
echo "  name: $II_NAME"
echo "  id:   $II_CANISTER_ID"
echo "  url:  http://$II_CANISTER_ID.localhost:4943"
echo "  url (Safari): http://localhost:4943/?canisterId=$II_CANISTER_ID"

cat >"$FRONTEND_LOCAL_RUNTIME_FILE" <<EOF
export const LOCAL_RUNTIME_OVERRIDES = {
  iiCanisterId: '$II_CANISTER_ID',
  identityProviderUrl: 'http://$II_CANISTER_ID.localhost:4943',
  icpLedgerCanisterId: '$(extract_generated_icp_ledger_id)'
};
EOF

echo "Updated frontend local runtime config:"
echo "  file: $FRONTEND_LOCAL_RUNTIME_FILE"

popd >/dev/null

echo "Done."
