import { useEffect, useState } from 'react';
import { DEFAULT_NETWORK_ORDER } from '../../../config/networks';
import { getSignerRuntimeLabel } from '../../../api/signer';
import { filterSupportedNetworks } from '../walletViewModels';

function readStoredAccountState(principalText) {
  const principal = String(principalText || '').trim();
  if (!principal) {
    return { accountCount: 1, selectedAccountIndex: 0 };
  }

  try {
    const raw = window.localStorage.getItem(`wallet_account_state:${principal}`);
    if (!raw) {
      return { accountCount: 1, selectedAccountIndex: 0 };
    }

    const parsed = JSON.parse(raw);
    const accountCount = Math.max(1, Number(parsed?.accountCount || 1));
    const selectedAccountIndex = Math.min(
      accountCount - 1,
      Math.max(0, Number(parsed?.selectedAccountIndex || 0))
    );
    return { accountCount, selectedAccountIndex };
  } catch {
    return { accountCount: 1, selectedAccountIndex: 0 };
  }
}

export function useWalletShell(controller) {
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
  const [toast, setToast] = useState(null);
  const [backendCanisterId, setBackendCanisterId] = useState('');
  const [authClient, setAuthClient] = useState(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [signerActor, setSignerActor] = useState(null);
  const [principalText, setPrincipalText] = useState('');
  const [isLoginBusy, setIsLoginBusy] = useState(false);
  const [accountCount, setAccountCount] = useState(1);
  const [selectedAccountIndex, setSelectedAccountIndex] = useState(0);

  const signerRuntimeLabel = getSignerRuntimeLabel();

  useEffect(() => {
    try {
      window.localStorage.setItem('app_lang', lang);
    } catch {
      // ignore storage errors
    }
  }, [lang]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const snapshot = await controller.loadBackendSnapshot();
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
      if (snapshot.canisterId) {
        setBackendCanisterId(snapshot.canisterId);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [controller]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const client = await controller.createAuthClient();
        if (cancelled) return;
        setAuthClient(client);

        const restored = await controller.restoreSession(client);
        if (cancelled) return;

        setIsAuthenticated(restored.isAuthenticated);
        setSignerActor(restored.signerActor);
        setPrincipalText(restored.principalText);
      } catch (err) {
        if (!cancelled) {
          setToast(err instanceof Error ? err.message : 'Internet Identity 初始化失败');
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
  }, [controller]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!isAuthenticated || !principalText) {
      setAccountCount(1);
      setSelectedAccountIndex(0);
      return;
    }

    const snapshot = readStoredAccountState(principalText);
    setAccountCount(snapshot.accountCount);
    setSelectedAccountIndex(snapshot.selectedAccountIndex);
  }, [isAuthenticated, principalText]);

  useEffect(() => {
    if (!isAuthenticated || !principalText) return;

    try {
      window.localStorage.setItem(
        `wallet_account_state:${principalText}`,
        JSON.stringify({
          accountCount,
          selectedAccountIndex
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [accountCount, isAuthenticated, principalText, selectedAccountIndex]);

  function addAccount() {
    const nextIndex = accountCount;
    setAccountCount(nextIndex + 1);
    setSelectedAccountIndex(nextIndex);
    return nextIndex;
  }

  return {
    signerRuntimeLabel,
    networkOptions,
    networkDisplayNames,
    lang,
    setLang,
    selectedNetwork,
    setSelectedNetwork,
    toast,
    setToast,
    backendCanisterId,
    authClient,
    isAuthLoading,
    isAuthenticated,
    setIsAuthenticated,
    signerActor,
    setSignerActor,
    principalText,
    setPrincipalText,
    isLoginBusy,
    setIsLoginBusy,
    accountCount,
    selectedAccountIndex,
    setSelectedAccountIndex,
    addAccount
  };
}
