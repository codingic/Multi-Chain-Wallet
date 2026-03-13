import { useState } from 'react';
import { NETWORK_CONFIG, fallbackNetworkConfig } from '../../config/networks';
import { WalletDataController } from './WalletDataController';
import { useWalletCatalog } from './hooks/useWalletCatalog';
import { useWalletEvmData } from './hooks/useWalletEvmData';
import { useWalletShell } from './hooks/useWalletShell';
import {
  buildAccountLabel,
  buildAccountOptions,
  buildAssetListItems,
  buildLoginLabel,
  buildVisibleAssetWindow,
  createTranslator,
  findDetailAsset
} from './walletViewModels';

export function useWalletPage() {
  const [controller] = useState(() => new WalletDataController());
  const shell = useWalletShell(controller);
  const trText = createTranslator(shell.lang);
  const selectedConfig =
    NETWORK_CONFIG[shell.selectedNetwork] || fallbackNetworkConfig(shell.selectedNetwork);
  const isEvmNetwork = selectedConfig.family === 'evm';
  const accountOptions = buildAccountOptions(shell.accountCount, trText);

  const catalog = useWalletCatalog({
    controller,
    lang: shell.lang,
    selectedNetwork: shell.selectedNetwork,
    selectedConfig
  });

  const selectedConfiguredToken =
    catalog.configuredTokens.find(
      (token) => token.tokenAddress === catalog.selectedConfiguredTokenAddress
    ) ||
    catalog.configuredTokens[0] ||
    null;

  const assetListItems = buildAssetListItems({
    selectedConfig,
    selectedNetwork: shell.selectedNetwork,
    configuredTokens: catalog.configuredTokens,
    nativeDecimals: null
  });

  const detailAsset = findDetailAsset(assetListItems, catalog.tokenDetailAddress);
  const visibleWindow = buildVisibleAssetWindow(assetListItems, catalog.tokenListScrollTop);

  const evmData = useWalletEvmData({
    controller,
    lang: shell.lang,
    trText,
    selectedNetwork: shell.selectedNetwork,
    selectedConfig,
    isEvmNetwork,
    authClient: shell.authClient,
    isAuthLoading: shell.isAuthLoading,
    isAuthenticated: shell.isAuthenticated,
    principalText: shell.principalText,
    selectedAccountIndex: shell.selectedAccountIndex,
    backendCanisterId: shell.backendCanisterId,
    signerActor: shell.signerActor,
    tokenAddressInput: catalog.tokenAddressInput,
    selectedConfiguredToken,
    visibleTokenItems: visibleWindow.visibleTokenItems,
    visibleTokenAddressesKey: visibleWindow.visibleTokenAddressesKey,
    detailAsset,
    tokenTransferTo: catalog.tokenTransferTo,
    tokenTransferAmount: catalog.tokenTransferAmount,
    setToast: shell.setToast
  });

  const hydratedAssetListItems = buildAssetListItems({
    selectedConfig,
    selectedNetwork: shell.selectedNetwork,
    configuredTokens: catalog.configuredTokens,
    nativeDecimals: evmData.nativeBalanceState.data?.decimals ?? null
  });
  const hydratedDetailAsset = findDetailAsset(hydratedAssetListItems, catalog.tokenDetailAddress);
  const hydratedVisibleWindow = buildVisibleAssetWindow(
    hydratedAssetListItems,
    catalog.tokenListScrollTop
  );
  const detailTokenRowBalance =
    hydratedDetailAsset && hydratedDetailAsset.kind === 'token'
      ? evmData.tokenRowBalances[hydratedDetailAsset.tokenAddress] || null
      : null;

  const nativeBalanceValue =
    evmData.nativeBalanceState.phase === 'loading'
      ? trText('查询中...', 'Loading...')
      : evmData.nativeBalanceState.phase === 'error'
        ? trText('查询失败', 'Query failed')
        : evmData.nativeBalanceState.data?.amount || trText('未查询/无返回值', 'No result');

  const nativeBalanceMeta =
    evmData.nativeBalanceState.phase === 'error'
      ? evmData.nativeBalanceState.error
      : evmData.nativeBalanceState.data?.message ||
        (evmData.nativeBalanceState.data?.pending
          ? trText('返回 pending=true', 'pending=true')
          : trText('等待查询', 'Waiting for query'));

  const tokenBalanceValue =
    evmData.tokenBalanceState.phase === 'loading'
      ? trText('查询中...', 'Loading...')
      : evmData.tokenBalanceState.phase === 'error'
        ? trText('查询失败', 'Query failed')
        : evmData.tokenBalanceState.data?.amount ||
          (selectedConfig.showToken ? trText('未查询/无返回值', 'No result') : '--');

  const tokenBalanceMeta =
    evmData.tokenBalanceState.phase === 'error'
      ? evmData.tokenBalanceState.error
      : evmData.tokenBalanceState.data?.message ||
        (evmData.tokenBalanceState.data?.pending
          ? trText('返回 pending=true', 'pending=true')
          : catalog.configuredTokens.length
            ? trText(
                `已从 config 加载 ${catalog.configuredTokens.length} 个 Token`,
                `Loaded ${catalog.configuredTokens.length} token(s) from config`
              )
            : trText('当前网络 config 未配置 Token', 'No tokens configured for this network'));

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
    evmData.detailBalanceState.phase === 'loading'
      ? trText('查询中...', 'Loading...')
      : evmData.detailBalanceState.phase === 'error'
        ? trText('查询失败', 'Query failed')
        : evmData.detailBalanceState.data?.amount ||
          (hydratedDetailAsset?.kind === 'native' ? nativeBalanceValue : detailTokenBalanceValue);

  const detailBalanceMeta =
    evmData.detailBalanceState.phase === 'error'
      ? evmData.detailBalanceState.error
      : evmData.detailBalanceState.data?.message ||
        (evmData.detailBalanceState.data?.pending
          ? trText('返回 pending=true', 'pending=true')
          : hydratedDetailAsset?.kind === 'native'
            ? nativeBalanceMeta
            : detailTokenBalanceMeta);

  const loginLabel = buildLoginLabel({
    isAuthLoading: shell.isAuthLoading,
    isLoginBusy: shell.isLoginBusy,
    isAuthenticated: shell.isAuthenticated,
    principalText: shell.principalText,
    trText
  });

  async function handleLoginClick() {
    if (!shell.authClient) {
      shell.setToast(
        trText('Internet Identity 初始化中，请稍后', 'Internet Identity is still loading')
      );
      return;
    }

    shell.setIsLoginBusy(true);

    try {
      if (shell.isAuthenticated) {
        await controller.logout(shell.authClient);
        shell.setIsAuthenticated(false);
        shell.setSignerActor(null);
        shell.setPrincipalText('');
        catalog.resetDetailInputs();
        evmData.resetAllBalances();
        shell.setToast(trText('已退出 Internet Identity', 'Signed out from Internet Identity'));
        return;
      }

      const restored = await controller.login(shell.authClient);
      shell.setIsAuthenticated(restored.isAuthenticated);
      shell.setSignerActor(restored.signerActor);
      shell.setPrincipalText(restored.principalText);
      shell.setToast(
        trText(
          `II 登录成功: ${restored.principalText} (${shell.signerRuntimeLabel})`,
          `II login successful: ${restored.principalText} (${shell.signerRuntimeLabel})`
        )
      );
    } catch (err) {
      shell.setToast(err instanceof Error ? err.message : 'Internet Identity 登录失败');
    } finally {
      shell.setIsLoginBusy(false);
    }
  }

  function handleSelectedAccountChange(nextValue) {
    const nextIndex = Number(nextValue);
    if (!Number.isInteger(nextIndex) || nextIndex < 0 || nextIndex >= shell.accountCount) {
      return;
    }
    if (nextIndex === shell.selectedAccountIndex) {
      return;
    }

    shell.setSelectedAccountIndex(nextIndex);
    shell.setToast(
      trText(
        `已切换到${buildAccountLabel(nextIndex, trText)}`,
        `Switched to ${buildAccountLabel(nextIndex, trText)}`
      )
    );
  }

  function handleAddAccountClick() {
    if (!shell.isAuthenticated) {
      shell.setToast(trText('请先登录后再新增账户', 'Sign in before adding another account'));
      return;
    }

    const nextIndex = shell.addAccount();
    shell.setToast(
      trText(
        `已新增并切换到${buildAccountLabel(nextIndex, trText)}`,
        `Added and switched to ${buildAccountLabel(nextIndex, trText)}`
      )
    );
  }

  function openTokenDetail(asset) {
    if (!asset) return;

    catalog.setSelectedAssetRowKey(asset.rowKey);
    if (asset.kind === 'native') {
      catalog.setTokenAddressInput('');
      catalog.setTokenDetailAddress('__native__');
      evmData.resetTokenAndDetailBalances();
    } else {
      const nextAddress = asset.tokenAddress || '';
      catalog.setSelectedConfiguredTokenAddress(nextAddress);
      catalog.setTokenAddressInput(nextAddress);
      catalog.setTokenDetailAddress(nextAddress);
      evmData.resetTokenAndDetailBalances();
    }

    catalog.setTokenTransferTo('');
    catalog.setTokenTransferAmount('');
  }

  function closeTokenDetail() {
    catalog.resetDetailInputs();
    evmData.resetDetailBalance();
  }

  function handleOpenExplorerClick() {
    if (!hydratedDetailAsset) {
      shell.setToast(trText('当前未选中资产', 'No asset selected'));
      return;
    }

    const account = evmData.nativeAddressInput.trim();
    if (!account) {
      shell.setToast(
        trText(
          '当前地址未就绪，无法打开区块浏览器',
          'Current address is not ready; cannot open explorer'
        )
      );
      return;
    }

    const tokenAddress =
      hydratedDetailAsset.kind === 'token' ? hydratedDetailAsset.tokenAddress : '';
    const url = controller.buildExplorerUrl(catalog.configuredExplorer, account, tokenAddress);
    if (!url) {
      shell.setToast(
        trText(
          `当前网络 config 未配置区块浏览器链接: ${shell.selectedNetwork}`,
          `Explorer URL is not configured for network: ${shell.selectedNetwork}`
        )
      );
      return;
    }

    window.open(url, '_blank', 'noopener,noreferrer');
  }

  return {
    toast: shell.toast,
    topBarProps: {
      backendCanisterId: shell.backendCanisterId,
      signerRuntimeLabel: shell.signerRuntimeLabel,
      trText,
      lang: shell.lang,
      setLang: shell.setLang,
      selectedNetwork: shell.selectedNetwork,
      onSelectedNetworkChange: shell.setSelectedNetwork,
      networkOptions: shell.networkOptions,
      networkDisplayNames: shell.networkDisplayNames,
      selectedAccountIndex: shell.selectedAccountIndex,
      accountOptions,
      onSelectedAccountIndexChange: handleSelectedAccountChange,
      onAddAccountClick: handleAddAccountClick,
      isAccountActionDisabled: !shell.isAuthenticated,
      onLoginClick: handleLoginClick,
      loginLabel
    },
    assetPanelProps: {
      selectedConfig,
      trText,
      nativeAddressInput: evmData.nativeAddressInput,
      nativeBalanceValue,
      nativeBalanceMeta,
      tokenListCount: hydratedVisibleWindow.tokenListCount,
      tokenStartIndex: hydratedVisibleWindow.tokenStartIndex,
      selectedAssetRowKey: catalog.selectedAssetRowKey,
      visibleAssetItems: hydratedVisibleWindow.visibleAssetItems,
      tokenRowBalances: evmData.tokenRowBalances,
      onTokenListScroll: catalog.setTokenListScrollTop,
      openTokenDetail
    },
    detailModalProps: hydratedDetailAsset
      ? {
          detailAsset: hydratedDetailAsset,
          selectedConfig,
          trText,
          closeTokenDetail,
          nativeAddressInput: evmData.nativeAddressInput,
          detailBalanceValue,
          detailBalanceMeta,
          handleOpenExplorerClick,
          tokenTransferTo: catalog.tokenTransferTo,
          setTokenTransferTo: catalog.setTokenTransferTo,
          tokenTransferAmount: catalog.tokenTransferAmount,
          setTokenTransferAmount: catalog.setTokenTransferAmount,
          isTokenSending: evmData.isTokenSending,
          handleTokenSendClick: evmData.handleTokenSendClick
        }
      : null
  };
}
