export const TOKEN_VLIST_HEIGHT = 420;
export const TOKEN_VLIST_ROW_HEIGHT = 124;
export const TOKEN_VLIST_OVERSCAN = 3;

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
    rpcEnvKey: 'RPC_ETHEREUM'
  }),
  sepolia: createEvmNetwork({
    title: 'Sepolia',
    nativeSymbol: 'ETH',
    nativeLabel: 'Sepolia 地址',
    tokenLabel: 'ERC20 合约地址',
    tokenSymbol: 'USDC',
    chainId: 11155111,
    rpcEnvKey: 'RPC_SEPOLIA'
  }),
  base: createEvmNetwork({
    title: 'Base',
    nativeSymbol: 'ETH',
    nativeLabel: 'Base 地址',
    tokenLabel: 'Token 合约地址',
    tokenSymbol: 'USDC',
    chainId: 8453,
    rpcEnvKey: 'RPC_BASE'
  }),
  bsc: createEvmNetwork({
    title: 'BNB Smart Chain',
    nativeSymbol: 'BNB',
    nativeLabel: 'BSC 地址',
    tokenLabel: 'BEP20 合约地址',
    tokenSymbol: 'USDT',
    chainId: 56,
    rpcEnvKey: 'RPC_BSC'
  }),
  arbitrum: createEvmNetwork({
    title: 'Arbitrum',
    nativeSymbol: 'ETH',
    nativeLabel: 'Arbitrum 地址',
    tokenLabel: 'ERC20 合约地址',
    tokenSymbol: 'USDC',
    chainId: 42161,
    rpcEnvKey: 'RPC_ARBITRUM'
  }),
  optimism: createEvmNetwork({
    title: 'Optimism',
    nativeSymbol: 'ETH',
    nativeLabel: 'Optimism 地址',
    tokenLabel: 'ERC20 合约地址',
    tokenSymbol: 'USDC',
    chainId: 10,
    rpcEnvKey: 'RPC_OPTIMISM'
  }),
  avalanche: createEvmNetwork({
    title: 'Avalanche',
    nativeSymbol: 'AVAX',
    nativeLabel: 'Avalanche 地址',
    tokenLabel: 'ERC20 合约地址',
    tokenSymbol: 'USDC.e',
    chainId: 43114,
    rpcEnvKey: 'RPC_AVALANCHE'
  }),
  okx: createEvmNetwork({
    title: 'OKX Chain',
    nativeSymbol: 'OKB',
    nativeLabel: 'OKX 链地址',
    tokenLabel: 'ERC20 合约地址',
    tokenSymbol: 'USDT',
    chainId: 66,
    rpcEnvKey: 'RPC_OKX'
  }),
  polygon: createEvmNetwork({
    title: 'Polygon',
    nativeSymbol: 'POL',
    nativeLabel: 'Polygon 地址',
    tokenLabel: 'ERC20 合约地址',
    tokenSymbol: 'USDC',
    chainId: 137,
    rpcEnvKey: 'RPC_POLYGON'
  }),
  'internet-computer': {
    title: 'Internet Computer',
    nativeSymbol: 'ICP',
    nativeLabel: '账户地址',
    tokenLabel: 'ICRC Token Canister',
    tokenSymbol: 'ICRC',
    family: 'unsupported',
    showToken: true
  },
  bitcoin: {
    title: 'Bitcoin',
    nativeSymbol: 'BTC',
    nativeLabel: 'BTC 地址',
    tokenLabel: 'Token 地址',
    tokenSymbol: '',
    family: 'unsupported',
    showToken: false
  },
  solana: {
    title: 'Solana',
    nativeSymbol: 'SOL',
    nativeLabel: 'Solana 地址',
    tokenLabel: 'SPL Token Mint',
    tokenSymbol: 'USDC',
    family: 'unsupported',
    showToken: true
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
