import { useEffect, useState } from 'react';
import AssetDetailModal from './components/AssetDetailModal';
import AssetPanel from './components/AssetPanel';
import TopBar from './components/TopBar';
import {
  DEFAULT_NETWORK_ORDER,
  NETWORK_CONFIG,
  SUPPORTED_NETWORK_IDS,
  TOKEN_VLIST_HEIGHT,
  TOKEN_VLIST_OVERSCAN,
  TOKEN_VLIST_ROW_HEIGHT,
  fallbackNetworkConfig
} from './config/networks';
import {
  buildExplorerUrlFromConfig,
  loadBackendActor,
  loadBackendSnapshot,
  queryConfiguredExplorer,
  queryConfiguredTokens
} from './api/backend';
import {
  initAuthClient,
  loginWithInternetIdentity,
  logoutFromInternetIdentity,
  querySignerEthAddress,
  querySignerSignEvmTransaction,
  restoreAuthenticatedSigner
} from './api/signer';
import {
  queryEvmNativeBalance,
  queryEvmTokenBalance,
  sendEvmTransactionWithSigner
} from './api/evm';

function formatPrincipalLabel(principalText) {
  const value = String(principalText || '').trim();
  if (!value) return '';
  if (value.length <= 12) return value;
  return `${value.slice(0, 6)}...${value.slice(-4)}`;
}

function filterSupportedNetworks(networks) {
  const incoming = Array.isArray(networks) ? networks : [];
  const incomingSet = new Set(incoming);
  const filtered = SUPPORTED_NETWORK_IDS.filter((networkId) => incomingSet.has(networkId));
  return filtered.length ? filtered : DEFAULT_NETWORK_ORDER;
}

export default function App() {
  const [networkOptions, setNetworkOptions] = useState(DEFAULT_NETWORK_ORDER);
  const [networkDisplayNames, setNetworkDisplayNames] = useState({});
  const [lang, setLang] = useState(() => {
    try {
      const saved = window.localStorage.getItem('app_lang');
      return saved === 'en' ? 'en' : 'zh';
    } catch {
      return 'zh';
    }
  });
  const [selectedNetwork, setSelectedNetwork] = useState(DEFAULT_NETWORK_ORDER[0]);
  const [nativeAddressInput, setNativeAddressInput] = useState('');
  const [tokenAddressInput, setTokenAddressInput] = useState('');
  const [statusText, setStatusText] = useState('初始化中...');
  const [toast, setToast] = useState(null);
  const [serviceInfo, setServiceInfo] = useState(null);
  const [backendCanisterId, setBackendCanisterId] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [nativeBalanceState, setNativeBalanceState] = useState({
    phase: 'idle',
    data: null,
    error: ''
  });
  const [tokenBalanceState, setTokenBalanceState] = useState({
    phase: 'idle',
    data: null,
    error: ''
  });
  const [configuredTokens, setConfiguredTokens] = useState([]);
  const [configuredExplorer, setConfiguredExplorer] = useState(null);
  const [selectedConfiguredTokenAddress, setSelectedConfiguredTokenAddress] = useState('');
  const [tokenListScrollTop, setTokenListScrollTop] = useState(0);
  const [tokenRowBalances, setTokenRowBalances] = useState({});
  const [selectedAssetRowKey, setSelectedAssetRowKey] = useState('__native__');
  const [tokenDetailAddress, setTokenDetailAddress] = useState('');
  const [tokenTransferTo, setTokenTransferTo] = useState('');
  const [tokenTransferAmount, setTokenTransferAmount] = useState('');
  const [isTokenSending, setIsTokenSending] = useState(false);
  const [detailBalanceState, setDetailBalanceState] = useState({
    phase: 'idle',
    data: null,
    error: ''
  });
  const [authClient, setAuthClient] = useState(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [signerActor, setSignerActor] = useState(null);
  const [principalText, setPrincipalText] = useState('');
  const [isLoginBusy, setIsLoginBusy] = useState(false);

  const selectedConfig =
    NETWORK_CONFIG[selectedNetwork] || fallbackNetworkConfig(selectedNetwork);
  const isZh = lang === 'zh';
  const trText = (zh, en) => (isZh ? zh : en);
  const isEvmNetwork = selectedConfig.family === 'evm';
  const selectedConfiguredToken =
    configuredTokens.find((token) => token.tokenAddress === selectedConfiguredTokenAddress) ||
    configuredTokens[0] ||
    null;

  const nativeBalanceValue =
    nativeBalanceState.phase === 'loading'
      ? trText('查询中...', 'Loading...')
      : nativeBalanceState.phase === 'error'
        ? trText('查询失败', 'Query failed')
        : nativeBalanceState.data?.amount || trText('未查询/无返回值', 'No result');

  const nativeBalanceMeta =
    nativeBalanceState.phase === 'error'
      ? nativeBalanceState.error
      : nativeBalanceState.data?.message ||
        (nativeBalanceState.data?.pending
          ? trText('返回 pending=true', 'pending=true')
          : trText('等待查询', 'Waiting for query'));

  const tokenBalanceValue =
    tokenBalanceState.phase === 'loading'
      ? trText('查询中...', 'Loading...')
      : tokenBalanceState.phase === 'error'
        ? trText('查询失败', 'Query failed')
        : tokenBalanceState.data?.amount ||
          (selectedConfig.showToken ? trText('未查询/无返回值', 'No result') : '--');

  const tokenBalanceMeta =
    tokenBalanceState.phase === 'error'
      ? tokenBalanceState.error
      : tokenBalanceState.data?.message ||
        (tokenBalanceState.data?.pending
          ? trText('返回 pending=true', 'pending=true')
          : configuredTokens.length
            ? trText(
                `已从 config 加载 ${configuredTokens.length} 个 Token`,
                `Loaded ${configuredTokens.length} token(s) from config`
              )
            : trText('当前网络 config 未配置 Token', 'No tokens configured for this network'));

  const nativeDecimals = nativeBalanceState.data?.decimals ?? null;
  const nativeAssetRow = {
    rowKey: '__native__',
    kind: 'native',
    symbol: selectedConfig.nativeSymbol,
    name: `${selectedConfig.title} Native`,
    tokenAddress: '',
    decimals: nativeDecimals,
    network: selectedNetwork
  };
  const assetListItems = [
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
  const selectedAsset =
    assetListItems.find((item) => item.rowKey === selectedAssetRowKey) || assetListItems[0] || null;
  const detailAsset =
    assetListItems.find((item) =>
      item.kind === 'native' ? tokenDetailAddress === '__native__' : item.tokenAddress === tokenDetailAddress
    ) || null;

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
  const visibleTokenAddressesKey = visibleTokenItems.map((token) => token.tokenAddress).join('|');

  const detailTokenRowBalance =
    detailAsset && detailAsset.kind === 'token'
      ? tokenRowBalances[detailAsset.tokenAddress] || null
      : null;
  const detailTokenBalanceValue =
    detailTokenRowBalance?.phase === 'loading'
      ? trText('查询中...', 'Loading...')
      : detailTokenRowBalance?.phase === 'error'
        ? trText('查询失败', 'Query failed')
        : detailTokenRowBalance?.amount || tokenBalanceValue;
  const detailTokenBalanceMeta =
    detailTokenRowBalance?.phase === 'error'
      ? detailTokenRowBalance.error
      : detailTokenRowBalance?.message ||
        (detailTokenRowBalance?.pending ? 'pending=true' : tokenBalanceMeta);
  const detailBalanceValue =
    detailBalanceState.phase === 'loading'
      ? trText('查询中...', 'Loading...')
      : detailBalanceState.phase === 'error'
        ? trText('查询失败', 'Query failed')
        : detailBalanceState.data?.amount ||
          (detailAsset?.kind === 'native' ? nativeBalanceValue : detailTokenBalanceValue);
  const detailBalanceMeta =
    detailBalanceState.phase === 'error'
      ? detailBalanceState.error
      : detailBalanceState.data?.message ||
        (detailBalanceState.data?.pending
          ? trText('返回 pending=true', 'pending=true')
          : detailAsset?.kind === 'native'
            ? nativeBalanceMeta
            : detailTokenBalanceMeta);

  const loginLabel = isAuthLoading
    ? trText('II 初始化中...', 'II loading...')
    : isLoginBusy
      ? isAuthenticated
        ? trText('退出中...', 'Signing out...')
        : trText('登录中...', 'Signing in...')
      : isAuthenticated
        ? trText(
            `${formatPrincipalLabel(principalText)} 退出`,
            `${formatPrincipalLabel(principalText)} Logout`
          )
        : trText('II 登录', 'II Login');

  useEffect(() => {
    try {
      window.localStorage.setItem('app_lang', lang);
    } catch {
      // ignore storage errors
    }
  }, [lang]);

  useEffect(() => {
    setNativeAddressInput('');
    setTokenAddressInput('');
    setConfiguredTokens([]);
    setConfiguredExplorer(null);
    setSelectedConfiguredTokenAddress('');
    setTokenListScrollTop(0);
    setTokenRowBalances({});
    setSelectedAssetRowKey('__native__');
    setTokenDetailAddress('');
    setTokenTransferTo('');
    setTokenTransferAmount('');
    setDetailBalanceState({ phase: 'idle', data: null, error: '' });
    setNativeBalanceState({ phase: 'idle', data: null, error: '' });
    setTokenBalanceState({ phase: 'idle', data: null, error: '' });
    setStatusText(
      trText(`已切换到 ${selectedConfig.title}`, `Switched to ${selectedConfig.title}`)
    );
  }, [lang, selectedNetwork, selectedConfig.title]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const snapshot = await loadBackendSnapshot();
      if (cancelled) return;

      if (snapshot.networks?.length) {
        const filteredNetworks = filterSupportedNetworks(snapshot.networks);
        setNetworkOptions(filteredNetworks);
        setSelectedNetwork((current) =>
          filteredNetworks.includes(current) ? current : filteredNetworks[0]
        );
      }
      if (snapshot.networkNames && Object.keys(snapshot.networkNames).length > 0) {
        setNetworkDisplayNames(snapshot.networkNames);
      }
      if (snapshot.serviceInfo) {
        setServiceInfo(snapshot.serviceInfo);
      }
      if (snapshot.canisterId) {
        setBackendCanisterId(snapshot.canisterId);
      }

      if (snapshot.source === 'backend') {
        setStatusText('已连接 backend：资产元数据来自 canister 配置');
      } else {
        setStatusText('未连接 backend 声明，使用本地网络配置');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const client = await initAuthClient();
        if (cancelled) return;
        setAuthClient(client);

        const restored = await restoreAuthenticatedSigner(client);
        if (cancelled) return;

        setIsAuthenticated(restored.isAuthenticated);
        setSignerActor(restored.signerActor);
        setPrincipalText(restored.principalText);
      } catch (err) {
        if (!cancelled) {
          const errorText = err instanceof Error ? err.message : 'Internet Identity 初始化失败';
          setStatusText(errorText);
          setToast(errorText);
        }
      } finally {
        if (!cancelled) {
          setIsAuthLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!selectedConfig.showToken) {
        setConfiguredTokens([]);
        setSelectedConfiguredTokenAddress('');
        setTokenAddressInput('');
        return;
      }

      let actor = null;
      try {
        actor = await loadBackendActor();
      } catch {
        actor = null;
      }

      if (!actor) {
        if (!cancelled) {
          setConfiguredTokens([]);
          setSelectedConfiguredTokenAddress('');
          setTokenAddressInput('');
        }
        return;
      }

      const tokens = await queryConfiguredTokens(actor, selectedNetwork);
      if (cancelled) return;

      setConfiguredTokens(tokens);
      const firstAddr = tokens[0]?.tokenAddress || '';
      setSelectedConfiguredTokenAddress(firstAddr);
      setTokenAddressInput(firstAddr);
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedConfig.showToken, selectedNetwork]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      let actor = null;
      try {
        actor = await loadBackendActor();
      } catch {
        actor = null;
      }
      if (!actor) {
        if (!cancelled) setConfiguredExplorer(null);
        return;
      }

      const explorer = await queryConfiguredExplorer(actor, selectedNetwork);
      if (cancelled) return;
      setConfiguredExplorer(explorer);
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedNetwork]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!isEvmNetwork) {
        setNativeAddressInput('');
        setNativeBalanceState({
          phase: 'error',
          data: null,
          error: trText('当前网络尚未接入前端 signer 流程', 'This network is not wired to signer yet')
        });
        return;
      }

      if (isAuthLoading) {
        setNativeBalanceState({ phase: 'loading', data: null, error: '' });
        return;
      }

      if (!isAuthenticated || !signerActor) {
        setNativeAddressInput('');
        setNativeBalanceState({
          phase: 'error',
          data: null,
          error: trText(
            '请先通过 Internet Identity 登录，再向 signer 请求地址',
            'Login with Internet Identity before requesting the signer address'
          )
        });
        return;
      }

      setNativeBalanceState({ phase: 'loading', data: null, error: '' });
      setStatusText(
        trText(
          `正在通过 signer 请求 ${selectedConfig.title} 地址并查询余额...`,
          `Loading ${selectedConfig.title} address and balance from signer...`
        )
      );

      const addrRes = await querySignerEthAddress(signerActor);
      if (cancelled) return;

      if (!addrRes.ok) {
        setNativeAddressInput('');
        setNativeBalanceState({ phase: 'error', data: null, error: addrRes.error });
        setStatusText(`${selectedConfig.title} 地址申请失败: ${addrRes.error}`);
        return;
      }

      const address = String(addrRes.data?.address || '').trim();
      setNativeAddressInput(address);

      const nativeRes = await queryEvmNativeBalance(selectedNetwork, selectedConfig, address);
      if (cancelled) return;

      if (nativeRes.ok) {
        setNativeBalanceState({ phase: 'ok', data: nativeRes.data, error: '' });
        setStatusText(
          trText(
            `已通过 signer 加载 ${selectedConfig.title} 地址`,
            `Loaded ${selectedConfig.title} address from signer`
          )
        );
      } else {
        setNativeBalanceState({ phase: 'error', data: null, error: nativeRes.error });
        setStatusText(
          trText(
            `${selectedConfig.title} 地址已加载，但余额查询失败`,
            `${selectedConfig.title} address loaded, but balance query failed`
          )
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    lang,
    isAuthenticated,
    isAuthLoading,
    isEvmNetwork,
    selectedConfig,
    selectedNetwork,
    signerActor
  ]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!selectedConfig.showToken || !isEvmNetwork) {
        setTokenBalanceState({ phase: 'idle', data: null, error: '' });
        return;
      }

      const address = nativeAddressInput.trim();
      const tokenAddress = tokenAddressInput.trim();
      if (!address || !tokenAddress) {
        setTokenBalanceState({ phase: 'idle', data: null, error: '' });
        return;
      }

      setTokenBalanceState({ phase: 'loading', data: null, error: '' });
      const tokenRes = await queryEvmTokenBalance(
        selectedNetwork,
        selectedConfig,
        address,
        tokenAddress,
        selectedConfiguredToken?.decimals ?? 18
      );
      if (cancelled) return;

      if (tokenRes.ok) {
        setTokenBalanceState({ phase: 'ok', data: tokenRes.data, error: '' });
      } else {
        setTokenBalanceState({ phase: 'error', data: null, error: tokenRes.error });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    isEvmNetwork,
    lang,
    nativeAddressInput,
    selectedConfig,
    selectedConfiguredToken?.decimals,
    selectedNetwork,
    tokenAddressInput
  ]);

  useEffect(() => {
    setTokenRowBalances({});
  }, [nativeAddressInput, selectedNetwork]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!selectedConfig.showToken || !isEvmNetwork) return;
      const account = nativeAddressInput.trim();
      if (!account || !visibleTokenItems.length) return;

      const pendingTokens = visibleTokenItems.filter((token) => {
        const state = tokenRowBalances[token.tokenAddress];
        return !state || state.phase === 'idle';
      });
      if (!pendingTokens.length) return;

      setTokenRowBalances((prev) => {
        const next = { ...prev };
        for (const token of pendingTokens) {
          next[token.tokenAddress] = { phase: 'loading', amount: '', error: '' };
        }
        return next;
      });

      const results = await Promise.all(
        pendingTokens.map(async (token) => {
          const resp = await queryEvmTokenBalance(
            selectedNetwork,
            selectedConfig,
            account,
            token.tokenAddress,
            token.decimals ?? 18
          );
          return { tokenAddress: token.tokenAddress, resp };
        })
      );
      if (cancelled) return;

      setTokenRowBalances((prev) => {
        const next = { ...prev };
        for (const row of results) {
          if (row.resp.ok) {
            next[row.tokenAddress] = {
              phase: 'ok',
              amount: row.resp.data?.amount || '',
              error: '',
              pending: Boolean(row.resp.data?.pending),
              message: row.resp.data?.message || ''
            };
          } else {
            next[row.tokenAddress] = {
              phase: 'error',
              amount: '',
              error: row.resp.error || '查询失败'
            };
          }
        }
        return next;
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [
    isEvmNetwork,
    nativeAddressInput,
    selectedConfig,
    selectedNetwork,
    selectedConfig.showToken,
    tokenRowBalances,
    visibleTokenAddressesKey,
    visibleTokenItems
  ]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!detailAsset) {
        setDetailBalanceState({ phase: 'idle', data: null, error: '' });
        return;
      }

      if (!isEvmNetwork) {
        setDetailBalanceState({
          phase: 'error',
          data: null,
          error: trText('当前网络尚未接入 signer 交易流', 'This network is not wired to signer yet')
        });
        return;
      }

      const account = nativeAddressInput.trim();
      if (!account) {
        setDetailBalanceState({ phase: 'error', data: null, error: '当前钱包地址未就绪' });
        return;
      }

      setDetailBalanceState({ phase: 'loading', data: null, error: '' });
      const result =
        detailAsset.kind === 'native'
          ? await queryEvmNativeBalance(selectedNetwork, selectedConfig, account)
          : await queryEvmTokenBalance(
              selectedNetwork,
              selectedConfig,
              account,
              detailAsset.tokenAddress,
              detailAsset.decimals ?? 18
            );
      if (cancelled) return;

      if (result.ok) {
        setDetailBalanceState({ phase: 'ok', data: result.data, error: '' });

        if (detailAsset.kind === 'native') {
          setNativeBalanceState({ phase: 'ok', data: result.data, error: '' });
        } else {
          setTokenBalanceState({ phase: 'ok', data: result.data, error: '' });
          setTokenRowBalances((prev) => ({
            ...prev,
            [detailAsset.tokenAddress]: {
              phase: 'ok',
              amount: result.data?.amount || '',
              error: '',
              pending: Boolean(result.data?.pending),
              message: result.data?.message || ''
            }
          }));
        }
      } else {
        setDetailBalanceState({ phase: 'error', data: null, error: result.error });
        if (detailAsset.kind === 'token') {
          setTokenRowBalances((prev) => ({
            ...prev,
            [detailAsset.tokenAddress]: {
              phase: 'error',
              amount: '',
              error: result.error || '查询失败'
            }
          }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [detailAsset, isEvmNetwork, lang, nativeAddressInput, selectedConfig, selectedNetwork]);

  async function handleRefresh() {
    if (!isEvmNetwork) {
      const msg = trText(
        '当前网络尚未接入前端 signer 查询流程',
        'This network is not wired to the signer query flow yet'
      );
      setStatusText(msg);
      setToast(msg);
      return;
    }
    if (isAuthLoading || !isAuthenticated || !signerActor) {
      const msg = trText(
        '请先通过 Internet Identity 登录',
        'Login with Internet Identity first'
      );
      setStatusText(msg);
      setToast(msg);
      return;
    }

    setIsRefreshing(true);
    setNativeBalanceState({ phase: 'loading', data: null, error: '' });

    const addressRes = await querySignerEthAddress(signerActor);
    if (!addressRes.ok) {
      setIsRefreshing(false);
      setNativeBalanceState({ phase: 'error', data: null, error: addressRes.error });
      setStatusText(addressRes.error);
      setToast(addressRes.error);
      return;
    }

    const address = String(addressRes.data?.address || '').trim();
    const tokenAddress = tokenAddressInput.trim();
    setNativeAddressInput(address);

    const nativeRes = await queryEvmNativeBalance(selectedNetwork, selectedConfig, address);
    if (nativeRes.ok) {
      setNativeBalanceState({ phase: 'ok', data: nativeRes.data, error: '' });
    } else {
      setNativeBalanceState({ phase: 'error', data: null, error: nativeRes.error });
    }

    if (selectedConfig.showToken && tokenAddress) {
      setTokenBalanceState({ phase: 'loading', data: null, error: '' });
      const tokenRes = await queryEvmTokenBalance(
        selectedNetwork,
        selectedConfig,
        address,
        tokenAddress,
        selectedConfiguredToken?.decimals ?? 18
      );
      if (tokenRes.ok) {
        setTokenBalanceState({ phase: 'ok', data: tokenRes.data, error: '' });
      } else {
        setTokenBalanceState({ phase: 'error', data: null, error: tokenRes.error });
      }
    } else {
      setTokenBalanceState({ phase: 'idle', data: null, error: '' });
    }

    setIsRefreshing(false);
    setStatusText(
      trText(
        `已刷新 ${selectedConfig.title} signer 地址与余额`,
        `Refreshed ${selectedConfig.title} address and balances`
      )
    );
  }

  async function handleLoginClick() {
    if (!authClient) {
      const msg = trText('Internet Identity 初始化中，请稍后', 'Internet Identity is still loading');
      setStatusText(msg);
      setToast(msg);
      return;
    }

    setIsLoginBusy(true);

    try {
      if (isAuthenticated) {
        await logoutFromInternetIdentity(authClient);
        setIsAuthenticated(false);
        setSignerActor(null);
        setPrincipalText('');
        setNativeAddressInput('');
        setTokenTransferTo('');
        setTokenTransferAmount('');
        setTokenDetailAddress('');
        setNativeBalanceState({ phase: 'idle', data: null, error: '' });
        setTokenBalanceState({ phase: 'idle', data: null, error: '' });
        setDetailBalanceState({ phase: 'idle', data: null, error: '' });
        const msg = trText('已退出 Internet Identity', 'Signed out from Internet Identity');
        setStatusText(msg);
        setToast(msg);
        return;
      }

      const restored = await loginWithInternetIdentity(authClient);
      setIsAuthenticated(restored.isAuthenticated);
      setSignerActor(restored.signerActor);
      setPrincipalText(restored.principalText);

      const msg = trText(
        `II 登录成功: ${restored.principalText}`,
        `II login successful: ${restored.principalText}`
      );
      setStatusText(msg);
      setToast(msg);
    } catch (err) {
      const errorText = err instanceof Error ? err.message : 'Internet Identity 登录失败';
      setStatusText(errorText);
      setToast(errorText);
    } finally {
      setIsLoginBusy(false);
    }
  }

  function openTokenDetail(asset) {
    if (!asset) return;
    setSelectedAssetRowKey(asset.rowKey);
    if (asset.kind === 'native') {
      setTokenAddressInput('');
      setTokenDetailAddress('__native__');
      setTokenBalanceState({ phase: 'idle', data: null, error: '' });
    } else {
      const nextAddress = asset.tokenAddress || '';
      setSelectedConfiguredTokenAddress(nextAddress);
      setTokenAddressInput(nextAddress);
      setTokenDetailAddress(nextAddress);
      setTokenBalanceState({ phase: 'idle', data: null, error: '' });
    }
    setTokenTransferTo('');
    setTokenTransferAmount('');
    setDetailBalanceState({ phase: 'idle', data: null, error: '' });
  }

  function closeTokenDetail() {
    setTokenDetailAddress('');
    setTokenTransferTo('');
    setTokenTransferAmount('');
    setDetailBalanceState({ phase: 'idle', data: null, error: '' });
  }

  async function handleTokenSendClick() {
    const asset = detailAsset;
    if (!asset) {
      const msg = trText('请先选择资产', 'Please select an asset first');
      setToast(msg);
      setStatusText(msg);
      return;
    }
    if (!nativeAddressInput.trim()) {
      const msg = trText(
        '当前钱包地址未就绪，无法发送',
        'Wallet address is not ready; cannot send'
      );
      setToast(msg);
      setStatusText(msg);
      return;
    }
    if (!tokenTransferTo.trim()) {
      const msg = trText('请输入 To 地址', 'Please enter a destination address');
      setToast(msg);
      setStatusText(msg);
      return;
    }
    if (!tokenTransferAmount.trim()) {
      const msg = trText('请输入发送数量', 'Please enter an amount to send');
      setToast(msg);
      setStatusText(msg);
      return;
    }
    if (!isEvmNetwork) {
      const msg = trText(
        '当前网络尚未接入前端构建交易 + signer 签名流程',
        'This network is not wired to frontend-built transactions yet'
      );
      setToast(msg);
      setStatusText(msg);
      return;
    }
    if (!signerActor) {
      const msg = trText('请先通过 II 登录 signer', 'Login with II before calling the signer');
      setToast(msg);
      setStatusText(msg);
      return;
    }

    setIsTokenSending(true);
    setStatusText(
      trText(
        `正在构建 ${selectedConfig.title} 交易并请求 signer 签名...`,
        `Building ${selectedConfig.title} transaction and requesting signer signature...`
      )
    );

    const sendRes = await sendEvmTransactionWithSigner(
      signerActor,
      querySignerSignEvmTransaction,
      selectedNetwork,
      selectedConfig,
      asset,
      nativeAddressInput.trim(),
      tokenTransferTo.trim(),
      tokenTransferAmount.trim()
    );

    if (sendRes.ok) {
      const txLabel = sendRes.data?.txId ? ` tx=${sendRes.data.txId}` : '';
      const msg = sendRes.data?.accepted
        ? trText(`发送成功${txLabel}`, `Sent successfully${txLabel}`)
        : trText(
            `交易已签名: ${sendRes.data?.message || '未广播'}`,
            `Transaction signed: ${sendRes.data?.message || 'not broadcast'}`
          );
      setStatusText(msg);
      setToast(msg);
    } else {
      const msg = trText(`发送失败: ${sendRes.error}`, `Send failed: ${sendRes.error}`);
      setStatusText(msg);
      setToast(msg);
    }

    setIsTokenSending(false);
  }

  function handleOpenExplorerClick() {
    if (!detailAsset) {
      const msg = trText('当前未选中资产', 'No asset selected');
      setToast(msg);
      setStatusText(msg);
      return;
    }
    const account = nativeAddressInput.trim();
    if (!account) {
      const msg = trText(
        '当前地址未就绪，无法打开区块浏览器',
        'Current address is not ready; cannot open explorer'
      );
      setToast(msg);
      setStatusText(msg);
      return;
    }

    const tokenAddress = detailAsset.kind === 'token' ? detailAsset.tokenAddress : '';
    const url = buildExplorerUrlFromConfig(configuredExplorer, account, tokenAddress);
    if (!url) {
      const msg = trText(
        `当前网络 config 未配置区块浏览器链接: ${selectedNetwork}`,
        `Explorer URL is not configured for network: ${selectedNetwork}`
      );
      setToast(msg);
      setStatusText(msg);
      return;
    }

    window.open(url, '_blank', 'noopener,noreferrer');
    setStatusText(
      trText(
        `已打开区块浏览器：${selectedConfig.title} ${detailAsset.symbol || 'Asset'}`,
        `Opened explorer: ${selectedConfig.title} ${detailAsset.symbol || 'Asset'}`
      )
    );
  }

  return (
    <div className="app-shell">
      <div className="bg-grid" aria-hidden="true" />
      <div className="bg-orb bg-orb--a" aria-hidden="true" />
      <div className="bg-orb bg-orb--b" aria-hidden="true" />
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <span className="toast__dot" aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}

      <TopBar
        backendCanisterId={backendCanisterId}
        trText={trText}
        lang={lang}
        setLang={setLang}
        selectedNetwork={selectedNetwork}
        onSelectedNetworkChange={setSelectedNetwork}
        networkOptions={networkOptions}
        networkDisplayNames={networkDisplayNames}
        onLoginClick={handleLoginClick}
        loginLabel={loginLabel}
      />

      <AssetPanel
        selectedConfig={selectedConfig}
        trText={trText}
        nativeAddressInput={nativeAddressInput}
        nativeBalanceValue={nativeBalanceValue}
        nativeBalanceMeta={nativeBalanceMeta}
        tokenListCount={tokenListCount}
        tokenStartIndex={tokenStartIndex}
        selectedAssetRowKey={selectedAssetRowKey}
        visibleAssetItems={visibleAssetItems}
        tokenRowBalances={tokenRowBalances}
        onTokenListScroll={setTokenListScrollTop}
        openTokenDetail={openTokenDetail}
      />

      {detailAsset && (
        <AssetDetailModal
          detailAsset={detailAsset}
          selectedConfig={selectedConfig}
          trText={trText}
          closeTokenDetail={closeTokenDetail}
          nativeAddressInput={nativeAddressInput}
          detailBalanceValue={detailBalanceValue}
          detailBalanceMeta={detailBalanceMeta}
          handleOpenExplorerClick={handleOpenExplorerClick}
          tokenTransferTo={tokenTransferTo}
          setTokenTransferTo={setTokenTransferTo}
          tokenTransferAmount={tokenTransferAmount}
          setTokenTransferAmount={setTokenTransferAmount}
          isTokenSending={isTokenSending}
          handleTokenSendClick={handleTokenSendClick}
        />
      )}
    </div>
  );
}
