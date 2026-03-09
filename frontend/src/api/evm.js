import { normalizeNetworkId } from '../config/networks';

function getRpcUrl(config) {
  const key = config?.rpcEnvKey;
  if (!key) return '';
  return String(process.env[key] || '').trim();
}

function stripHexPrefix(value) {
  return String(value || '').replace(/^0x/i, '');
}

function ensureHexAddress(value, label) {
  const normalized = String(value || '').trim();
  if (!/^0x[a-fA-F0-9]{40}$/.test(normalized)) {
    throw new Error(`${label} 不是合法的 EVM 地址`);
  }
  return normalized;
}

function bigintToHex(value) {
  return `0x${value.toString(16)}`;
}

function hexToBigInt(value) {
  const normalized = String(value || '0x0');
  if (!normalized.startsWith('0x')) return BigInt(normalized);
  return BigInt(normalized);
}

function padHexTo32Bytes(hexWithoutPrefix) {
  return String(hexWithoutPrefix || '').padStart(64, '0');
}

function formatUnits(value, decimals) {
  const divisor = 10n ** BigInt(decimals);
  const whole = value / divisor;
  const fraction = value % divisor;
  if (fraction === 0n) return whole.toString();

  const fractionText = fraction.toString().padStart(decimals, '0').replace(/0+$/, '');
  return `${whole.toString()}.${fractionText}`;
}

function parseUnits(value, decimals) {
  const raw = String(value || '').trim();
  if (!/^\d+(\.\d+)?$/.test(raw)) {
    throw new Error('数量格式不正确');
  }
  const [wholeRaw, fractionRaw = ''] = raw.split('.');
  if (fractionRaw.length > decimals) {
    throw new Error(`数量最多支持 ${decimals} 位小数`);
  }

  const whole = BigInt(wholeRaw || '0');
  const paddedFraction = `${fractionRaw}${'0'.repeat(decimals - fractionRaw.length)}`;
  const fraction = BigInt(paddedFraction || '0');
  return whole * 10n ** BigInt(decimals) + fraction;
}

async function rpcRequest(config, method, params) {
  const rpcUrl = getRpcUrl(config);
  if (!rpcUrl) {
    throw new Error(`未配置 ${config?.title || 'EVM'} RPC，请设置环境变量 ${config?.rpcEnvKey}`);
  }

  const response = await fetch(rpcUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: `${method}-${Date.now()}`,
      method,
      params
    })
  });

  if (!response.ok) {
    throw new Error(`RPC HTTP ${response.status}`);
  }

  const payload = await response.json();
  if (payload?.error) {
    throw new Error(payload.error.message || `${method} failed`);
  }
  return payload?.result;
}

function buildErc20TransferData(toAddress, amount) {
  const to = ensureHexAddress(toAddress, 'To 地址');
  return `0xa9059cbb${padHexTo32Bytes(stripHexPrefix(to))}${padHexTo32Bytes(amount.toString(16))}`;
}

function buildErc20BalanceOfData(address) {
  return `0x70a08231${padHexTo32Bytes(stripHexPrefix(ensureHexAddress(address, '地址')))}`;
}

async function getEvmFeeConfig(config) {
  const gasPrice = hexToBigInt(await rpcRequest(config, 'eth_gasPrice', []));
  let priorityFee = 1_000_000_000n;

  try {
    priorityFee = hexToBigInt(await rpcRequest(config, 'eth_maxPriorityFeePerGas', []));
  } catch {
    if (gasPrice > 0n) {
      priorityFee = gasPrice / 10n || 1_000_000_000n;
    }
  }

  let maxFee = gasPrice * 2n;
  const lowerBound = gasPrice + priorityFee;
  if (maxFee < lowerBound) {
    maxFee = lowerBound;
  }

  return {
    maxFeePerGas: maxFee,
    maxPriorityFeePerGas: priorityFee
  };
}

async function buildEvmTransferRequest(network, config, asset, fromAddress, toAddress, amount) {
  const from = ensureHexAddress(fromAddress, 'From 地址');
  const to = ensureHexAddress(toAddress, 'To 地址');
  const nonce = hexToBigInt(await rpcRequest(config, 'eth_getTransactionCount', [from, 'pending']));

  let transactionTo = to;
  let data = '';
  let value = 0n;

  if (asset?.kind === 'token') {
    transactionTo = ensureHexAddress(asset?.tokenAddress || '', 'Token 合约地址');
    data = buildErc20TransferData(to, parseUnits(amount, asset?.decimals ?? 18));
  } else {
    value = parseUnits(amount, config?.nativeDecimals ?? 18);
  }

  const estimateParams = {
    from,
    to: transactionTo
  };
  if (value > 0n) {
    estimateParams.value = bigintToHex(value);
  }
  if (data) {
    estimateParams.data = data;
  }

  const gasEstimate = hexToBigInt(await rpcRequest(config, 'eth_estimateGas', [estimateParams]));
  const gas = gasEstimate + gasEstimate / 5n;
  const fees = await getEvmFeeConfig(config);

  return {
    network: normalizeNetworkId(network),
    to: transactionTo,
    gas,
    value,
    max_priority_fee_per_gas: fees.maxPriorityFeePerGas,
    max_fee_per_gas: fees.maxFeePerGas,
    chain_id: BigInt(config.chainId),
    nonce,
    data: data ? [data] : []
  };
}

export async function queryEvmNativeBalance(network, config, address) {
  try {
    const account = ensureHexAddress(address, '地址');
    const balanceWei = hexToBigInt(await rpcRequest(config, 'eth_getBalance', [account, 'latest']));
    return {
      ok: true,
      data: {
        network: normalizeNetworkId(network),
        account,
        token: '',
        amount: formatUnits(balanceWei, config?.nativeDecimals ?? 18),
        decimals: config?.nativeDecimals ?? 18,
        pending: false,
        blockRef: '',
        message: `RPC ${config?.title || 'EVM'}`
      }
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'EVM 余额查询失败'
    };
  }
}

export async function queryEvmTokenBalance(network, config, address, tokenAddress, decimals = 18) {
  try {
    const account = ensureHexAddress(address, '地址');
    const token = ensureHexAddress(tokenAddress, 'Token 合约地址');
    const result = await rpcRequest(config, 'eth_call', [
      {
        to: token,
        data: buildErc20BalanceOfData(account)
      },
      'latest'
    ]);
    const rawAmount = hexToBigInt(result || '0x0');
    return {
      ok: true,
      data: {
        network: normalizeNetworkId(network),
        account,
        token,
        amount: formatUnits(rawAmount, decimals),
        decimals,
        pending: false,
        blockRef: '',
        message: `RPC ${config?.title || 'EVM'}`
      }
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'EVM Token 余额查询失败'
    };
  }
}

export async function sendEvmTransactionWithSigner(
  signerActor,
  signTransactionFn,
  network,
  config,
  asset,
  fromAddress,
  toAddress,
  amount
) {
  try {
    const request = await buildEvmTransferRequest(
      network,
      config,
      asset,
      fromAddress,
      toAddress,
      amount
    );
    const signResult = await signTransactionFn(signerActor, request);
    if (!signResult.ok) return signResult;

    const signedTx = signResult.data?.signedTx || '';
    const rpcUrl = getRpcUrl(config);
    if (!rpcUrl) {
      return {
        ok: true,
        data: {
          network: normalizeNetworkId(network),
          accepted: false,
          txId: '',
          signedTx,
          signedTxEncoding: 'hex',
          broadcastRequest: null,
          message: `交易已签名，但未配置 ${config?.rpcEnvKey}，无法广播`
        }
      };
    }

    const txId = await rpcRequest(config, 'eth_sendRawTransaction', [signedTx]);
    return {
      ok: true,
      data: {
        network: normalizeNetworkId(network),
        accepted: true,
        txId: String(txId || ''),
        signedTx,
        signedTxEncoding: 'hex',
        broadcastRequest: null,
        message: `已通过 ${config?.title || 'EVM'} RPC 广播`
      }
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'EVM 交易发送失败'
    };
  }
}
