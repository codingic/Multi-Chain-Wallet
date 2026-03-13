import { LOCAL_RUNTIME_OVERRIDES } from './localRuntime.generated';

const LOCAL_II_CANISTER_ID = String(LOCAL_RUNTIME_OVERRIDES.iiCanisterId || '').trim();
const LOCAL_II_PROVIDER_URL = String(
  LOCAL_RUNTIME_OVERRIDES.identityProviderUrl ||
    (LOCAL_II_CANISTER_ID ? `http://${LOCAL_II_CANISTER_ID}.localhost:4943` : '')
).trim();

const LOCAL_RUNTIME_CONFIG = {
  mode: 'local',
  label: 'LOCAL SIGNER / LOCAL II',
  icHost: 'http://127.0.0.1:4943',
  signerCanisterId: 'grghe-syaaa-aaaar-qabyq-cai',
  iiCanisterId: LOCAL_II_CANISTER_ID,
  icpLedgerCanisterId: String(LOCAL_RUNTIME_OVERRIDES.icpLedgerCanisterId || '').trim(),
  identityProviderUrl: LOCAL_II_PROVIDER_URL
};

const PRODUCTION_RUNTIME_CONFIG = {
  mode: 'production',
  label: 'PRODUCTION SIGNER / PRODUCTION II',
  icHost: 'https://icp-api.io',
  signerCanisterId: 'grghe-syaaa-aaaar-qabyq-cai',
  icpLedgerCanisterId: 'ryjl3-tyaaa-aaaaa-aaaba-cai',
  iiCanisterId: '',
  identityProviderUrl: 'https://identity.internetcomputer.org'
};

// Change this value to switch the frontend between local and production.
export const FRONTEND_RUNTIME_MODE = 'local';

export const FRONTEND_RUNTIME_CONFIG =
  FRONTEND_RUNTIME_MODE === 'production' ? PRODUCTION_RUNTIME_CONFIG : LOCAL_RUNTIME_CONFIG;
