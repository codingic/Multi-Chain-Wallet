import { useEffect, useState } from 'react';
import { createAsyncState } from '../walletViewModels';

function buildTokenRowState(result) {
  if (result.ok) {
    return {
      phase: 'ok',
      amount: result.data?.amount || '',
      error: '',
      pending: Boolean(result.data?.pending),
      message: result.data?.message || ''
    };
  }

  return {
    phase: 'error',
    amount: '',
    error: result.error || '查询失败'
  };
}

export function useWalletEvmData({
  controller,
  lang,
  trText,
  selectedNetwork,
  selectedConfig,
  isEvmNetwork,
  authClient,
  isAuthLoading,
  isAuthenticated,
  principalText,
  selectedAccountIndex,
  backendCanisterId,
  signerActor,
  tokenAddressInput,
  selectedConfiguredToken,
  visibleTokenItems,
  visibleTokenAddressesKey,
  detailAsset,
  tokenTransferTo,
  tokenTransferAmount,
  setToast
}) {
  const [nativeAddressInput, setNativeAddressInput] = useState('');
  const [nativeBalanceState, setNativeBalanceState] = useState(createAsyncState());
  const [tokenBalanceState, setTokenBalanceState] = useState(createAsyncState());
  const [tokenRowBalances, setTokenRowBalances] = useState({});
  const [detailBalanceState, setDetailBalanceState] = useState(createAsyncState());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isTokenSending, setIsTokenSending] = useState(false);
  const isIcpNetwork = selectedConfig.family === 'icp';
  const isBitcoinNetwork = selectedConfig.family === 'bitcoin';
  const isSolanaNetwork = selectedConfig.family === 'solana';
  const usesSignerDirectly = isEvmNetwork || isBitcoinNetwork || isSolanaNetwork;

  function resetAllBalances() {
    setNativeAddressInput('');
    setNativeBalanceState(createAsyncState());
    setTokenBalanceState(createAsyncState());
    setTokenRowBalances({});
    setDetailBalanceState(createAsyncState());
    setIsRefreshing(false);
    setIsTokenSending(false);
  }

  function resetTokenAndDetailBalances() {
    setTokenBalanceState(createAsyncState());
    setDetailBalanceState(createAsyncState());
  }

  function resetDetailBalance() {
    setDetailBalanceState(createAsyncState());
  }

  async function requestNativeAddress() {
    if (isIcpNetwork) {
      const address = String(principalText || '').trim();
      if (!address) {
        return {
          ok: false,
          error: trText(
            '当前 principal 未就绪，请重新登录',
            'Current principal is not ready, please sign in again'
          )
        };
      }
      return { ok: true, data: { address } };
    }

    if (!signerActor) {
      return {
        ok: false,
        error: trText(
          '请先通过 Internet Identity 登录，再向 signer 请求地址',
          'Login with Internet Identity before requesting the signer address'
        )
      };
    }

    if (!String(principalText || '').trim()) {
      return {
        ok: false,
        error: trText(
          '当前 principal 未就绪，请重新登录',
          'Current principal is not ready, please sign in again'
        )
      };
    }

    if (!String(backendCanisterId || '').trim() || !authClient) {
      return {
        ok: false,
        error: trText('Backend sponsor 初始化中，请稍后重试', 'Backend sponsor is still initializing')
      };
    }

    if (isBitcoinNetwork) {
      return controller.requestBitcoinAddress({
        authClient,
        signerActor,
        backendCanisterId,
        principalText,
        accountIndex: selectedAccountIndex
      });
    }

    if (isSolanaNetwork) {
      return controller.requestSolanaAddress({
        authClient,
        signerActor,
        backendCanisterId,
        principalText,
        accountIndex: selectedAccountIndex
      });
    }

    if (isEvmNetwork) {
      return controller.requestSignerAddress({
        authClient,
        signerActor,
        backendCanisterId,
        principalText,
        accountIndex: selectedAccountIndex
      });
    }

    return {
      ok: false,
      error: trText(
        '当前网络尚未接入地址查询流程',
        'This network is not wired to the address flow yet'
      )
    };
  }

  async function queryNativeFamilyBalance(address) {
    if (isIcpNetwork) {
      return controller.queryIcpBalance(address);
    }
    if (isBitcoinNetwork) {
      return controller.queryBitcoinBalance(selectedNetwork, selectedConfig, address);
    }
    if (isSolanaNetwork) {
      return controller.querySolanaBalance(selectedNetwork, selectedConfig, address);
    }
    if (isEvmNetwork) {
      return controller.queryNativeBalance(selectedNetwork, selectedConfig, address);
    }
    return {
      ok: false,
      error: trText(
        '当前网络尚未接入余额查询流程',
        'This network is not wired to the balance flow yet'
      )
    };
  }

  useEffect(() => {
    resetAllBalances();
  }, [lang, selectedAccountIndex, selectedNetwork, selectedConfig.title]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (isAuthLoading) {
        setNativeBalanceState(createAsyncState('loading'));
        return;
      }

      if (!isAuthenticated || (usesSignerDirectly && !signerActor)) {
        setNativeAddressInput('');
        setNativeBalanceState(
          createAsyncState(
            'error',
            null,
            trText(
              '请先通过 Internet Identity 登录，再向 signer 请求地址',
              'Login with Internet Identity before requesting the signer address'
            )
          )
        );
        return;
      }

      if (usesSignerDirectly && (!String(backendCanisterId || '').trim() || !authClient)) {
        setNativeBalanceState(createAsyncState('loading'));
        return;
      }

      setNativeBalanceState(createAsyncState('loading'));
      const addrRes = await requestNativeAddress();
      if (cancelled) return;

      if (!addrRes?.ok) {
        const errorText = addrRes?.error || trText('地址申请失败', 'Address request failed');
        setNativeAddressInput('');
        setNativeBalanceState(createAsyncState('error', null, errorText));
        return;
      }

      const address = String(addrRes.data?.address || '').trim();
      setNativeAddressInput(address);

      const nativeRes = await queryNativeFamilyBalance(address);
      if (cancelled) return;

      if (nativeRes.ok) {
        setNativeBalanceState(createAsyncState('ok', nativeRes.data));
      } else {
        setNativeBalanceState(createAsyncState('error', null, nativeRes.error));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    controller,
    authClient,
    backendCanisterId,
    principalText,
    selectedAccountIndex,
    lang,
    isAuthenticated,
    isAuthLoading,
    isEvmNetwork,
    isBitcoinNetwork,
    isIcpNetwork,
    isSolanaNetwork,
    selectedConfig,
    selectedNetwork,
    signerActor,
    usesSignerDirectly
  ]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!selectedConfig.showToken || !isEvmNetwork) {
        setTokenBalanceState(createAsyncState());
        return;
      }

      const address = nativeAddressInput.trim();
      const tokenAddress = tokenAddressInput.trim();
      if (!address || !tokenAddress) {
        setTokenBalanceState(createAsyncState());
        return;
      }

      setTokenBalanceState(createAsyncState('loading'));
      const tokenRes = await controller.queryTokenBalance(
        selectedNetwork,
        selectedConfig,
        address,
        tokenAddress,
        selectedConfiguredToken?.decimals ?? 18
      );
      if (cancelled) return;

      if (tokenRes.ok) {
        setTokenBalanceState(createAsyncState('ok', tokenRes.data));
      } else {
        setTokenBalanceState(createAsyncState('error', null, tokenRes.error));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    controller,
    isEvmNetwork,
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
        pendingTokens.map(async (token) => ({
          tokenAddress: token.tokenAddress,
          resp: await controller.queryTokenBalance(
            selectedNetwork,
            selectedConfig,
            account,
            token.tokenAddress,
            token.decimals ?? 18
          )
        }))
      );
      if (cancelled) return;

      setTokenRowBalances((prev) => {
        const next = { ...prev };
        for (const row of results) {
          next[row.tokenAddress] = buildTokenRowState(row.resp);
        }
        return next;
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [
    controller,
    isEvmNetwork,
    nativeAddressInput,
    selectedConfig,
    selectedConfig.showToken,
    selectedNetwork,
    tokenRowBalances,
    visibleTokenAddressesKey,
    visibleTokenItems
  ]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!detailAsset) {
        setDetailBalanceState(createAsyncState());
        return;
      }

      const account = nativeAddressInput.trim();
      if (!account) {
        setDetailBalanceState(createAsyncState('error', null, '当前钱包地址未就绪'));
        return;
      }

      setDetailBalanceState(createAsyncState('loading'));
      const result =
        detailAsset.kind === 'native'
          ? await queryNativeFamilyBalance(account)
          : await controller.queryTokenBalance(
              selectedNetwork,
              selectedConfig,
              account,
              detailAsset.tokenAddress,
              detailAsset.decimals ?? 18
            );
      if (cancelled) return;

      if (result.ok) {
        setDetailBalanceState(createAsyncState('ok', result.data));

        if (detailAsset.kind === 'native') {
          setNativeBalanceState(createAsyncState('ok', result.data));
        } else {
          setTokenBalanceState(createAsyncState('ok', result.data));
          setTokenRowBalances((prev) => ({
            ...prev,
            [detailAsset.tokenAddress]: buildTokenRowState(result)
          }));
        }
      } else {
        setDetailBalanceState(createAsyncState('error', null, result.error));
        if (detailAsset.kind === 'token') {
          setTokenRowBalances((prev) => ({
            ...prev,
            [detailAsset.tokenAddress]: buildTokenRowState(result)
          }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    controller,
    detailAsset,
    isEvmNetwork,
    isBitcoinNetwork,
    isIcpNetwork,
    isSolanaNetwork,
    lang,
    nativeAddressInput,
    selectedConfig,
    selectedNetwork
  ]);

  async function handleRefresh() {
    if (isAuthLoading || !isAuthenticated || (usesSignerDirectly && !signerActor)) {
      setToast(trText('请先通过 Internet Identity 登录', 'Login with Internet Identity first'));
      return;
    }
    if (usesSignerDirectly && (!String(backendCanisterId || '').trim() || !authClient)) {
      setToast(
        trText('Backend sponsor 初始化中，请稍后重试', 'Backend sponsor is still initializing')
      );
      return;
    }

    setIsRefreshing(true);
    setNativeBalanceState(createAsyncState('loading'));

    const addressRes = await requestNativeAddress();
    if (!addressRes.ok) {
      setIsRefreshing(false);
      setNativeBalanceState(createAsyncState('error', null, addressRes.error));
      setToast(addressRes.error);
      return;
    }

    const address = String(addressRes.data?.address || '').trim();
    const tokenAddress = tokenAddressInput.trim();
    setNativeAddressInput(address);

    const nativeRes = await queryNativeFamilyBalance(address);
    if (nativeRes.ok) {
      setNativeBalanceState(createAsyncState('ok', nativeRes.data));
    } else {
      setNativeBalanceState(createAsyncState('error', null, nativeRes.error));
    }

    if (selectedConfig.showToken && tokenAddress) {
      setTokenBalanceState(createAsyncState('loading'));
      const tokenRes = await controller.queryTokenBalance(
        selectedNetwork,
        selectedConfig,
        address,
        tokenAddress,
        selectedConfiguredToken?.decimals ?? 18
      );
      if (tokenRes.ok) {
        setTokenBalanceState(createAsyncState('ok', tokenRes.data));
      } else {
        setTokenBalanceState(createAsyncState('error', null, tokenRes.error));
      }
    } else {
      setTokenBalanceState(createAsyncState());
    }

    setIsRefreshing(false);
  }

  async function handleTokenSendClick() {
    const asset = detailAsset;
    if (!asset) {
      setToast(trText('请先选择资产', 'Please select an asset first'));
      return;
    }
    if (!nativeAddressInput.trim()) {
      setToast(trText('当前钱包地址未就绪，无法发送', 'Wallet address is not ready; cannot send'));
      return;
    }
    if (!tokenTransferTo.trim()) {
      setToast(trText('请输入 To 地址', 'Please enter a destination address'));
      return;
    }
    if (!tokenTransferAmount.trim()) {
      setToast(trText('请输入发送数量', 'Please enter an amount to send'));
      return;
    }
    if (!isEvmNetwork) {
      setToast(
        trText(
          '当前网络尚未接入前端构建交易 + signer 签名流程',
          'This network is not wired to frontend-built transactions yet'
        )
      );
      return;
    }
    if (!signerActor) {
      setToast(trText('请先通过 II 登录 signer', 'Login with II before calling the signer'));
      return;
    }
    if (!String(backendCanisterId || '').trim() || !authClient) {
      setToast(
        trText('Backend sponsor 初始化中，请稍后重试', 'Backend sponsor is still initializing')
      );
      return;
    }

    setIsTokenSending(true);

    const sendRes = await controller.sendEvmTransaction({
      authClient,
      signerActor,
      backendCanisterId,
      principalText,
      accountIndex: selectedAccountIndex,
      network: selectedNetwork,
      config: selectedConfig,
      asset,
      fromAddress: nativeAddressInput.trim(),
      toAddress: tokenTransferTo.trim(),
      amount: tokenTransferAmount.trim()
    });

    if (sendRes.ok) {
      const txLabel = sendRes.data?.txId ? ` tx=${sendRes.data.txId}` : '';
      const msg = sendRes.data?.accepted
        ? trText(`发送成功${txLabel}`, `Sent successfully${txLabel}`)
        : trText(
            `交易已签名: ${sendRes.data?.message || '未广播'}`,
            `Transaction signed: ${sendRes.data?.message || 'not broadcast'}`
          );
      setToast(msg);
    } else {
      setToast(trText(`发送失败: ${sendRes.error}`, `Send failed: ${sendRes.error}`));
    }

    setIsTokenSending(false);
  }

  return {
    nativeAddressInput,
    nativeBalanceState,
    tokenBalanceState,
    tokenRowBalances,
    detailBalanceState,
    isRefreshing,
    isTokenSending,
    resetAllBalances,
    resetTokenAndDetailBalances,
    resetDetailBalance,
    handleRefresh,
    handleTokenSendClick
  };
}
