export const TOKEN_VLIST_HEIGHT = 420;
export const TOKEN_VLIST_ROW_HEIGHT = 124;
export const TOKEN_VLIST_OVERSCAN = 3;

export const DEFAULT_RPC_URLS = {
  ethereum: 'https://ethereum-rpc.publicnode.com',
  sepolia: 'https://ethereum-sepolia-rpc.publicnode.com',
  base: 'https://base-rpc.publicnode.com',
  bsc: 'https://bsc-rpc.publicnode.com',
  arbitrum: 'https://arbitrum-one-rpc.publicnode.com',
  optimism: 'https://optimism-rpc.publicnode.com',
  avalanche: 'https://avalanche-c-chain-rpc.publicnode.com',
  okx: 'https://xlayerrpc.okx.com',
  polygon: 'https://polygon-bor-rpc.publicnode.com',
  solana: 'https://api.mainnet-beta.solana.com',
  bitcoin: 'https://blockstream.info/api'
};

function createEvmNetwork(config) {
  return {
    ...config,
    family: 'evm',
    nativeDecimals: 18,
    showToken: true
  };
}

export const NETWORK_CONFIG = {
  ethereum: createEvmNetwork({
    title: 'Ethereum',
    nativeSymbol: 'ETH',
    nativeLabel: 'ETH 地址',
    tokenLabel: 'Token 合约地址',
    tokenSymbol: 'USDC',
    chainId: 1,
    rpcEnvKey: 'RPC_ETHEREUM',
    defaultRpcUrl: DEFAULT_RPC_URLS.ethereum
  }),
  sepolia: createEvmNetwork({
    title: 'Sepolia',
    nativeSymbol: 'ETH',
    nativeLabel: 'Sepolia 地址',
    tokenLabel: 'ERC20 合约地址',
    tokenSymbol: 'USDC',
    chainId: 11155111,
    rpcEnvKey: 'RPC_SEPOLIA',
    defaultRpcUrl: DEFAULT_RPC_URLS.sepolia
  }),
  base: createEvmNetwork({
    title: 'Base',
    nativeSymbol: 'ETH',
    nativeLabel: 'Base 地址',
    tokenLabel: 'Token 合约地址',
    tokenSymbol: 'USDC',
    chainId: 8453,
    rpcEnvKey: 'RPC_BASE',
    defaultRpcUrl: DEFAULT_RPC_URLS.base
  }),
  bsc: createEvmNetwork({
    title: 'BNB Smart Chain',
    nativeSymbol: 'BNB',
    nativeLabel: 'BSC 地址',
    tokenLabel: 'BEP20 合约地址',
    tokenSymbol: 'USDT',
    chainId: 56,
    rpcEnvKey: 'RPC_BSC',
    defaultRpcUrl: DEFAULT_RPC_URLS.bsc
  }),
  arbitrum: createEvmNetwork({
    title: 'Arbitrum',
    nativeSymbol: 'ETH',
    nativeLabel: 'Arbitrum 地址',
    tokenLabel: 'ERC20 合约地址',
    tokenSymbol: 'USDC',
    chainId: 42161,
    rpcEnvKey: 'RPC_ARBITRUM',
    defaultRpcUrl: DEFAULT_RPC_URLS.arbitrum
  }),
  optimism: createEvmNetwork({
    title: 'Optimism',
    nativeSymbol: 'ETH',
    nativeLabel: 'Optimism 地址',
    tokenLabel: 'ERC20 合约地址',
    tokenSymbol: 'USDC',
    chainId: 10,
    rpcEnvKey: 'RPC_OPTIMISM',
    defaultRpcUrl: DEFAULT_RPC_URLS.optimism
  }),
  avalanche: createEvmNetwork({
    title: 'Avalanche',
    nativeSymbol: 'AVAX',
    nativeLabel: 'Avalanche 地址',
    tokenLabel: 'ERC20 合约地址',
    tokenSymbol: 'USDC.e',
    chainId: 43114,
    rpcEnvKey: 'RPC_AVALANCHE',
    defaultRpcUrl: DEFAULT_RPC_URLS.avalanche
  }),
  okx: createEvmNetwork({
    title: 'OKX Chain',
    nativeSymbol: 'OKB',
    nativeLabel: 'OKX 链地址',
    tokenLabel: 'ERC20 合约地址',
    tokenSymbol: 'USDT',
    chainId: 66,
    rpcEnvKey: 'RPC_OKX',
    defaultRpcUrl: DEFAULT_RPC_URLS.okx
  }),
  polygon: createEvmNetwork({
    title: 'Polygon',
    nativeSymbol: 'POL',
    nativeLabel: 'Polygon 地址',
    tokenLabel: 'ERC20 合约地址',
    tokenSymbol: 'USDC',
    chainId: 137,
    rpcEnvKey: 'RPC_POLYGON',
    defaultRpcUrl: DEFAULT_RPC_URLS.polygon
  }),
  'internet-computer': {
    title: 'Internet Computer',
    nativeSymbol: 'ICP',
    nativeLabel: '账户地址',
    tokenLabel: 'ICRC Token Canister',
    tokenSymbol: 'ICRC',
    family: 'icp',
    nativeDecimals: 8,
    showToken: false
  },
  bitcoin: {
    title: 'Bitcoin',
    nativeSymbol: 'BTC',
    nativeLabel: 'BTC 地址',
    tokenLabel: 'Token 地址',
    tokenSymbol: '',
    family: 'bitcoin',
    nativeDecimals: 8,
    rpcEnvKey: 'RPC_BITCOIN',
    defaultRpcUrl: DEFAULT_RPC_URLS.bitcoin,
    showToken: false
  },
  solana: {
    title: 'Solana',
    nativeSymbol: 'SOL',
    nativeLabel: 'Solana 地址',
    tokenLabel: 'SPL Token Mint',
    tokenSymbol: 'USDC',
    family: 'solana',
    nativeDecimals: 9,
    rpcEnvKey: 'RPC_SOLANA',
    defaultRpcUrl: DEFAULT_RPC_URLS.solana,
    showToken: false
  }
};

export const SUPPORTED_NETWORK_IDS = [
  'ethereum',
  'sepolia',
  'base',
  'bsc',
  'arbitrum',
  'optimism',
  'avalanche',
  'okx',
  'polygon',
  'internet-computer',
  'bitcoin',
  'solana'
];

export const DEFAULT_NETWORK_ORDER = SUPPORTED_NETWORK_IDS;

export function normalizeNetworkId(networkId) {
  const n = String(networkId || '')
    .trim()
    .toLowerCase()
    .replaceAll('_', '-');
  if (!n) return '';
  if (n === 'internetcomputer') return 'internet-computer';
  return n;
}

export function fallbackNetworkConfig(networkId) {
  const upper = String(networkId || 'unknown').toUpperCase();
  return {
    title: upper,
    nativeSymbol: upper,
    nativeLabel: `${upper} 地址`,
    tokenLabel: 'Token 地址',
    tokenSymbol: 'Token',
    family: 'unsupported',
    showToken: false
  };
}
