# Multi-Chain Wallet

An Internet Computer wallet frontend that uses production Internet Identity for login and the production `chain-fusion-signer` canister for signing.

## Current Scope

Supported network families:

- EVM
- Solana
- Internet Computer
- Bitcoin

Removed from scope:

- TRON
- TON
- NEAR
- Aptos
- Sui
- Solana Testnet

## Current Status

Implemented now:

- Login through production Internet Identity: `https://identity.internetcomputer.org`
- Frontend signer target fixed to production `chain-fusion-signer`: `grghe-syaaa-aaaar-qabyq-cai`
- Local frontend can connect to production II and production signer
- EVM address request is sent directly from the frontend to signer
- EVM balances are queried from chain RPC endpoints configured in environment variables
- EVM transactions are built in the frontend, signed by signer, and broadcast through configured RPC endpoints
- UI keeps only these families: EVM, Solana, ICP, BTC

Not finished yet:

- Solana transaction building, signing flow, and broadcast
- ICP transaction building, signing flow, and broadcast
- BTC transaction building, signing flow, and broadcast

## EVM Networks in UI

- Ethereum
- Sepolia
- Base
- BNB Smart Chain
- Arbitrum
- Optimism
- Avalanche
- OKX Chain
- Polygon

## Architecture

Current request path for EVM:

`Frontend -> Internet Identity -> production signer -> chain RPC`

Address flow:

- User logs in with Internet Identity
- Frontend creates an authenticated actor for the production signer
- Frontend requests the caller ETH address from signer
- Frontend loads native balance and token balances from RPC

Transaction flow:

- Frontend builds an EIP-1559 transaction
- Frontend requests signer to sign the transaction
- Frontend broadcasts the signed raw transaction through RPC

## Principal Notes

If the frontend runs on `localhost` and production runs on a different origin, Internet Identity will normally derive different principals for those two origins.

That means:

- Local frontend login principal is not guaranteed to equal production frontend login principal
- If the same principal is required across origins, `derivationOrigin` and alternative origin configuration must be added

## Environment Variables

RPC URLs are read from the project environment and exposed to Vite with the `RPC_` prefix.

Common examples:

```env
RPC_ETHEREUM=https://...
RPC_SEPOLIA=https://...
RPC_BASE=https://...
RPC_BSC=https://...
RPC_ARBITRUM=https://...
RPC_OPTIMISM=https://...
RPC_AVALANCHE=https://...
RPC_OKX=https://...
RPC_POLYGON=https://...
```

If an EVM RPC is not configured, the app can still request a signer signature, but it cannot broadcast the signed transaction.

## Local Development

Install dependencies:

```bash
npm install
```

Run the frontend:

```bash
npm run dev --workspace frontend
```

Build the frontend:

```bash
npm run build --workspace frontend
```

## Repository Notes

Relevant files:

- `frontend/src/App.jsx`
- `frontend/src/api/signer.js`
- `frontend/src/api/evm.js`
- `frontend/src/config/networks.js`
- `SPEC.md`

## Verification

Latest frontend production build verified locally with:

```bash
npm run build --workspace frontend
```
