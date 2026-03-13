#!/usr/bin/env bash
set -euo pipefail

print_help() {
  cat <<'EOF'
Deploy the local tool stack required by this wallet in one command.

This script runs the existing tool scripts in order:
  1. Local Internet Identity
  2. Local cycles ledger
  3. Local chain-fusion-signer
  4. Local ICP ledger

Requirements:
  - Local dfx network must already be running
  - The signer wasm/did/args files must already exist if you use the default signer script inputs

Environment variables:
  DFX_NETWORK            Target network. Default: local
  DEPLOY_LOCAL_II        1 to deploy, 0 to skip. Default: 1
  DEPLOY_CYCLES_LEDGER   1 to deploy, 0 to skip. Default: 1
  DEPLOY_SIGNER          1 to deploy, 0 to skip. Default: 1
  DEPLOY_ICP_LEDGER      1 to deploy, 0 to skip. Default: 1

Examples:
  tool/deploy-local-tool-stack.sh

  DEPLOY_ICP_LEDGER=0 tool/deploy-local-tool-stack.sh
EOF
}

if [[ "${1:-}" == "--help" ]]; then
  print_help
  exit 0
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DFX_NETWORK="${DFX_NETWORK:-local}"
DEPLOY_LOCAL_II="${DEPLOY_LOCAL_II:-1}"
DEPLOY_CYCLES_LEDGER="${DEPLOY_CYCLES_LEDGER:-1}"
DEPLOY_SIGNER="${DEPLOY_SIGNER:-1}"
DEPLOY_ICP_LEDGER="${DEPLOY_ICP_LEDGER:-1}"

export TERM="${TERM:-xterm-256color}"
export TERM="xterm-256color"
export DFX_NETWORK

require_cmd() {
  local cmd="$1"
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Missing command: $cmd" >&2
    exit 1
  fi
}

require_cmd dfx

SIGNER_ARTIFACTS_DIR="${SIGNER_ARTIFACTS_DIR:-$SCRIPT_DIR/artifacts/chain-fusion-signer/out}"
SIGNER_WASM="${SIGNER_WASM:-$SIGNER_ARTIFACTS_DIR/signer.wasm.gz}"
SIGNER_DID="${SIGNER_DID:-$SIGNER_ARTIFACTS_DIR/signer.did}"
SIGNER_ARGS="${SIGNER_ARGS:-$SIGNER_ARTIFACTS_DIR/signer.args.did}"

if ! env TERM="$TERM" dfx ping "$DFX_NETWORK" >/dev/null 2>&1; then
  echo "Local dfx network is not reachable on '$DFX_NETWORK'." >&2
  echo "Start it first, then rerun this script." >&2
  echo "Recommended command:" >&2
  echo "  env TERM=xterm-256color dfx start --background" >&2
  exit 1
fi

if [[ "$DEPLOY_SIGNER" == "1" ]]; then
  if [[ ! -f "$SIGNER_WASM" || ! -f "$SIGNER_DID" || ! -f "$SIGNER_ARGS" ]]; then
    cat >&2 <<EOF
Local signer artifacts are missing, so the tool stack cannot deploy signer yet.

Expected files:
  SIGNER_WASM=$SIGNER_WASM
  SIGNER_DID=$SIGNER_DID
  SIGNER_ARGS=$SIGNER_ARGS

Options:
  1. Provide the signer artifact paths explicitly:
     SIGNER_WASM=/path/to/signer.wasm.gz \\
     SIGNER_DID=/path/to/signer.did \\
     SIGNER_ARGS=/path/to/signer.args.did \\
     bash tool/deploy-local-tool-stack.sh
  2. Put the files under:
     $SIGNER_ARTIFACTS_DIR
  3. Skip signer for now:
     DEPLOY_SIGNER=0 bash tool/deploy-local-tool-stack.sh
EOF
    exit 1
  fi
fi

run_step() {
  local label="$1"
  shift
  echo
  echo "==> $label"
  "$@"
}

echo "Deploying local tool stack"
echo "Target network: $DFX_NETWORK"

if [[ "$DEPLOY_LOCAL_II" == "1" ]]; then
  run_step "Deploy local Internet Identity" bash "$SCRIPT_DIR/deploy-local-internet-identity.sh"
else
  echo "Skipping local Internet Identity"
fi

if [[ "$DEPLOY_CYCLES_LEDGER" == "1" ]]; then
  run_step "Deploy local cycles ledger" bash "$SCRIPT_DIR/deploy-local-cycles-ledger.sh"
else
  echo "Skipping local cycles ledger"
fi

if [[ "$DEPLOY_SIGNER" == "1" ]]; then
  run_step "Deploy local chain-fusion-signer" bash "$SCRIPT_DIR/deploy-local-chain-fusion-signer.sh"
else
  echo "Skipping local chain-fusion-signer"
fi

if [[ "$DEPLOY_ICP_LEDGER" == "1" ]]; then
  run_step "Deploy local ICP ledger" bash "$SCRIPT_DIR/deploy-local-icp-ledger.sh"
else
  echo "Skipping local ICP ledger"
fi

echo
echo "Local tool stack deployment complete."
