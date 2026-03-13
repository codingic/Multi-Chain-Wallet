import {
  createPublicClient,
  encodeFunctionData,
  erc20Abi,
  formatUnits as formatViemUnits,
  getAddress,
  http,
  isAddress,
  parseUnits as parseViemUnits
} from 'viem';
import { normalizeNetworkId } from '../config/networks';
import { getConfiguredRpcUrl } from '../config/rpc';

function ensureHexAddress(value, label) {
  const normalized = String(value || '').trim();
  if (!isAddress(normalized)) {
    throw new Error(`${label} 不是合法的 EVM 地址`);
  }
  return getAddress(normalized);
}

function formatUnits(value, decimals) {
  return formatViemUnits(value, decimals);
}

function parseUnits(value, decimals) {
  const raw = String(value || '').trim();
  try {
    return parseViemUnits(raw, decimals);
  } catch {
    throw new Error(decimals > 0 ? `数量最多支持 ${decimals} 位小数` : '数量格式不正确');
  }
}

const publicClientCache = new Map();

function getPublicClient(config) {
  const rpcUrl = getConfiguredRpcUrl(config);
  if (!rpcUrl) {
    throw new Error(`未配置 ${config?.title || 'EVM'} RPC`);
  }

  const chainId = Number(config?.chainId || 0);
  const cacheKey = `${chainId}:${rpcUrl}`;
  if (!publicClientCache.has(cacheKey)) {
    publicClientCache.set(
      cacheKey,
      createPublicClient({
        transport: http(rpcUrl)
      })
    );
  }

  return publicClientCache.get(cacheKey);
}

async function getEvmFeeConfig(config) {
  const client = getPublicClient(config);
  const gasPrice = await client.getGasPrice();
  let priorityFee = 1_000_000_000n;

  try {
    const feeHex = await client.request({ method: 'eth_maxPriorityFeePerGas' });
    priorityFee = BigInt(String(feeHex || '0x0'));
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
  const client = getPublicClient(config);
  const from = ensureHexAddress(fromAddress, 'From 地址');
  const to = ensureHexAddress(toAddress, 'To 地址');
  const nonce = await client.getTransactionCount({
    address: from,
    blockTag: 'pending'
  });

  let transactionTo = to;
  let data;
  let value = 0n;

  if (asset?.kind === 'token') {
    transactionTo = ensureHexAddress(asset?.tokenAddress || '', 'Token 合约地址');
    data = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'transfer',
      args: [to, parseUnits(amount, asset?.decimals ?? 18)]
    });
  } else {
    value = parseUnits(amount, config?.nativeDecimals ?? 18);
  }

  const gasEstimate = await client.estimateGas({
    account: from,
    to: transactionTo,
    value,
    data
  });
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
    const client = getPublicClient(config);
    const account = ensureHexAddress(address, '地址');
    const balanceWei = await client.getBalance({ address: account });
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
    const client = getPublicClient(config);
    const account = ensureHexAddress(address, '地址');
    const token = ensureHexAddress(tokenAddress, 'Token 合约地址');
    const rawAmount = await client.readContract({
      abi: erc20Abi,
      address: token,
      functionName: 'balanceOf',
      args: [account]
    });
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
    if (!getConfiguredRpcUrl(config)) {
      return {
        ok: true,
        data: {
          network: normalizeNetworkId(network),
          accepted: false,
          txId: '',
          signedTx,
          signedTxEncoding: 'hex',
          broadcastRequest: null,
          message: `交易已签名，但未配置 ${config?.title || 'EVM'} RPC，无法广播`
        }
      };
    }

    const client = getPublicClient(config);
    const txId = await client.sendRawTransaction({
      serializedTransaction: signedTx
    });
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
