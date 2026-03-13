import {
  DEFAULT_NETWORK_ORDER,
  SUPPORTED_NETWORK_IDS,
  TOKEN_VLIST_HEIGHT,
  TOKEN_VLIST_OVERSCAN,
  TOKEN_VLIST_ROW_HEIGHT
} from '../../config/networks';

export function createAsyncState(phase = 'idle', data = null, error = '') {
  return { phase, data, error };
}

export function createTranslator(lang) {
  return (zh, en) => (lang === 'zh' ? zh : en);
}

export function formatPrincipalLabel(principalText) {
  const value = String(principalText || '').trim();
  if (!value) return '';
  if (value.length <= 12) return value;
  return `${value.slice(0, 6)}...${value.slice(-4)}`;
}

export function filterSupportedNetworks(networks) {
  const incoming = Array.isArray(networks) ? networks : [];
  const incomingSet = new Set(incoming);
  const filtered = SUPPORTED_NETWORK_IDS.filter((networkId) => incomingSet.has(networkId));
  return filtered.length ? filtered : DEFAULT_NETWORK_ORDER;
}

export function buildLoginLabel({
  isAuthLoading,
  isLoginBusy,
  isAuthenticated,
  principalText,
  trText
}) {
  if (isAuthLoading) {
    return trText('II 初始化中...', 'II loading...');
  }
  if (isLoginBusy) {
    return isAuthenticated ? trText('退出中...', 'Signing out...') : trText('登录中...', 'Signing in...');
  }
  if (isAuthenticated) {
    const label = formatPrincipalLabel(principalText);
    return trText(`${label} 退出`, `${label} Logout`);
  }
  return trText('II 登录', 'II Login');
}

export function buildAccountLabel(accountIndex, trText) {
  const displayIndex = Number(accountIndex || 0) + 1;
  return trText(`账户 ${displayIndex}`, `Account ${displayIndex}`);
}

export function buildAccountOptions(accountCount, trText) {
  const count = Math.max(1, Number(accountCount || 1));
  return Array.from({ length: count }, (_, accountIndex) => ({
    value: String(accountIndex),
    label: buildAccountLabel(accountIndex, trText)
  }));
}

export function buildAssetListItems({
  selectedConfig,
  selectedNetwork,
  configuredTokens,
  nativeDecimals
}) {
  const nativeAssetRow = {
    rowKey: '__native__',
    kind: 'native',
    symbol: selectedConfig.nativeSymbol,
    name: `${selectedConfig.title} Native`,
    tokenAddress: '',
    decimals: nativeDecimals,
    network: selectedNetwork
  };

  return [
    nativeAssetRow,
    ...configuredTokens.map((token) => ({
      rowKey: `token:${token.tokenAddress}`,
      kind: 'token',
      symbol: token.symbol,
      name: token.name,
      tokenAddress: token.tokenAddress,
      decimals: token.decimals,
      network: token.network
    }))
  ];
}

export function findDetailAsset(assetListItems, tokenDetailAddress) {
  return (
    assetListItems.find((item) =>
      item.kind === 'native'
        ? tokenDetailAddress === '__native__'
        : item.tokenAddress === tokenDetailAddress
    ) || null
  );
}

export function buildVisibleAssetWindow(assetListItems, tokenListScrollTop) {
  const tokenListCount = assetListItems.length;
  const tokenVisibleRows = Math.max(1, Math.ceil(TOKEN_VLIST_HEIGHT / TOKEN_VLIST_ROW_HEIGHT));
  const tokenStartIndex = Math.max(
    0,
    Math.floor(tokenListScrollTop / TOKEN_VLIST_ROW_HEIGHT) - TOKEN_VLIST_OVERSCAN
  );
  const tokenEndIndex = Math.min(
    tokenListCount,
    tokenStartIndex + tokenVisibleRows + TOKEN_VLIST_OVERSCAN * 2
  );
  const visibleAssetItems = assetListItems.slice(tokenStartIndex, tokenEndIndex);
  const visibleTokenItems = visibleAssetItems.filter((item) => item.kind === 'token');

  return {
    tokenListCount,
    tokenStartIndex,
    visibleAssetItems,
    visibleTokenItems,
    visibleTokenAddressesKey: visibleTokenItems.map((token) => token.tokenAddress).join('|')
  };
}
