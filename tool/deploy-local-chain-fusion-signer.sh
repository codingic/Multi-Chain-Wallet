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
  SIGNER_ARTIFACTS_DIR Directory containing signer.wasm.gz / signer.did / signer.args.did.
                      Default: <repo>/tool/artifacts/chain-fusion-signer/out
  SIGNER_WASM         Path to signer.wasm.gz
  SIGNER_DID          Path to signer.did
  SIGNER_ARGS         Path to signer.args.did
  SIGNER_MODE         Install mode. Default: auto
                      auto = installed canister uses upgrade, fresh canister uses install

Examples:
  tool/deploy-local-chain-fusion-signer.sh

  SIGNER_SPECIFIED_ID="" tool/deploy-local-chain-fusion-signer.sh

  SIGNER_WASM=/path/to/signer.wasm.gz \
  SIGNER_DID=/path/to/signer.did \
  SIGNER_ARGS=/path/to/signer.args.did \
  tool/deploy-local-chain-fusion-signer.sh
EOF
}

if [[ "${1:-}" == "--help" ]]; then
  print_help
  exit 0
fi

DFX_NETWORK="${DFX_NETWORK:-local}"
SIGNER_NAME="${SIGNER_NAME:-signer}"
SIGNER_SPECIFIED_ID="${SIGNER_SPECIFIED_ID:-grghe-syaaa-aaaar-qabyq-cai}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SIGNER_ARTIFACTS_DIR="${SIGNER_ARTIFACTS_DIR:-$SCRIPT_DIR/artifacts/chain-fusion-signer/out}"
SIGNER_WASM="${SIGNER_WASM:-$SIGNER_ARTIFACTS_DIR/signer.wasm.gz}"
SIGNER_DID="${SIGNER_DID:-$SIGNER_ARTIFACTS_DIR/signer.did}"
SIGNER_ARGS="${SIGNER_ARGS:-$SIGNER_ARTIFACTS_DIR/signer.args.did}"
SIGNER_MODE="${SIGNER_MODE:-auto}"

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

print_missing_artifact_help() {
  cat >&2 <<EOF
Signer artifacts are missing.

Expected files:
  SIGNER_WASM=$SIGNER_WASM
  SIGNER_DID=$SIGNER_DID
  SIGNER_ARGS=$SIGNER_ARGS

You can fix this in either way:
  1. Put the signer artifacts under:
     $SIGNER_ARTIFACTS_DIR
  2. Override the exact paths when running:
     SIGNER_WASM=/path/to/signer.wasm.gz \\
     SIGNER_DID=/path/to/signer.did \\
     SIGNER_ARGS=/path/to/signer.args.did \\
     bash tool/deploy-local-chain-fusion-signer.sh
  3. If you want to deploy the rest of the local stack first:
     DEPLOY_SIGNER=0 bash tool/deploy-local-tool-stack.sh
EOF
}

require_cmd dfx
if [[ ! -f "$SIGNER_WASM" || ! -f "$SIGNER_DID" || ! -f "$SIGNER_ARGS" ]]; then
  print_missing_artifact_help
  exit 1
fi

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

TARGET_CANISTER_REF="$SIGNER_NAME"

if [[ -n "$SIGNER_SPECIFIED_ID" ]]; then
  TARGET_CANISTER_REF="$SIGNER_SPECIFIED_ID"
fi

if [[ -z "$SIGNER_SPECIFIED_ID" ]] && ! env TERM="$TERM" dfx canister id "$SIGNER_NAME" --network "$DFX_NETWORK" >/dev/null 2>&1; then
  CREATE_ARGS=(
    canister create "$SIGNER_NAME"
    --network "$DFX_NETWORK"
  )
  env TERM="$TERM" dfx "${CREATE_ARGS[@]}"
fi

if [[ -n "$SIGNER_SPECIFIED_ID" ]]; then
  if env TERM="$TERM" dfx canister info "$SIGNER_SPECIFIED_ID" --network "$DFX_NETWORK" >/dev/null 2>&1; then
    echo "Reusing existing canister id: $SIGNER_SPECIFIED_ID"
  else
    env TERM="$TERM" dfx canister create "$SIGNER_NAME" \
      --network "$DFX_NETWORK" \
      --specified-id "$SIGNER_SPECIFIED_ID"
  fi
fi

EFFECTIVE_SIGNER_MODE="$(resolve_install_mode "$SIGNER_MODE" "$TARGET_CANISTER_REF")"
echo "Signer install mode: $EFFECTIVE_SIGNER_MODE"

INSTALL_ARGS=(
  canister install "$TARGET_CANISTER_REF"
  --network "$DFX_NETWORK"
  --mode "$EFFECTIVE_SIGNER_MODE"
  --wasm "$SIGNER_WASM"
)

if [[ "$EFFECTIVE_SIGNER_MODE" == "install" || "$EFFECTIVE_SIGNER_MODE" == "reinstall" ]]; then
  INSTALL_ARGS+=(--argument-file "$SIGNER_ARGS")
fi

env TERM="$TERM" dfx "${INSTALL_ARGS[@]}"

if [[ -n "$SIGNER_SPECIFIED_ID" ]]; then
  SIGNER_CANISTER_ID="$SIGNER_SPECIFIED_ID"
else
  SIGNER_CANISTER_ID="$(env TERM="$TERM" dfx canister id "$SIGNER_NAME" --network "$DFX_NETWORK")"
fi

echo "Signer deployed:"
echo "  name: $SIGNER_NAME"
echo "  id:   $SIGNER_CANISTER_ID"
echo "  ui:   http://127.0.0.1:4943/?canisterId=xjaw7-xp777-77774-qaajq-cai&id=$SIGNER_CANISTER_ID"

popd >/dev/null

echo "Done."
