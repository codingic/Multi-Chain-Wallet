import { useEffect, useState } from 'react';

export function useWalletCatalog({ controller, lang, selectedNetwork, selectedConfig }) {
  const [configuredTokens, setConfiguredTokens] = useState([]);
  const [configuredExplorer, setConfiguredExplorer] = useState(null);
  const [selectedConfiguredTokenAddress, setSelectedConfiguredTokenAddress] = useState('');
  const [tokenAddressInput, setTokenAddressInput] = useState('');
  const [tokenListScrollTop, setTokenListScrollTop] = useState(0);
  const [selectedAssetRowKey, setSelectedAssetRowKey] = useState('__native__');
  const [tokenDetailAddress, setTokenDetailAddress] = useState('');
  const [tokenTransferTo, setTokenTransferTo] = useState('');
  const [tokenTransferAmount, setTokenTransferAmount] = useState('');

  useEffect(() => {
    setConfiguredTokens([]);
    setConfiguredExplorer(null);
    setSelectedConfiguredTokenAddress('');
    setTokenAddressInput('');
    setTokenListScrollTop(0);
    setSelectedAssetRowKey('__native__');
    setTokenDetailAddress('');
    setTokenTransferTo('');
    setTokenTransferAmount('');
  }, [lang, selectedNetwork, selectedConfig.title]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!selectedConfig.showToken) {
        setConfiguredTokens([]);
        setSelectedConfiguredTokenAddress('');
        setTokenAddressInput('');
        return;
      }

      const tokens = await controller.loadConfiguredTokens(selectedNetwork);
      if (cancelled) return;

      setConfiguredTokens(tokens);
      const firstAddr = tokens[0]?.tokenAddress || '';
      setSelectedConfiguredTokenAddress(firstAddr);
      setTokenAddressInput(firstAddr);
    })();

    return () => {
      cancelled = true;
    };
  }, [controller, selectedConfig.showToken, selectedNetwork]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const explorer = await controller.loadConfiguredExplorer(selectedNetwork);
      if (cancelled) return;
      setConfiguredExplorer(explorer);
    })();

    return () => {
      cancelled = true;
    };
  }, [controller, selectedNetwork]);

  function resetDetailInputs() {
    setTokenDetailAddress('');
    setTokenTransferTo('');
    setTokenTransferAmount('');
  }

  return {
    configuredTokens,
    configuredExplorer,
    selectedConfiguredTokenAddress,
    setSelectedConfiguredTokenAddress,
    tokenAddressInput,
    setTokenAddressInput,
    tokenListScrollTop,
    setTokenListScrollTop,
    selectedAssetRowKey,
    setSelectedAssetRowKey,
    tokenDetailAddress,
    setTokenDetailAddress,
    tokenTransferTo,
    setTokenTransferTo,
    tokenTransferAmount,
    setTokenTransferAmount,
    resetDetailInputs
  };
}
