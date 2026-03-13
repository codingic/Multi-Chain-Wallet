import { Actor, HttpAgent } from '@dfinity/agent';
import { Principal } from '@dfinity/principal';
import { FRONTEND_RUNTIME_CONFIG } from '../config/runtime';
import { normalizeNetworkId } from '../config/networks';
import { ensureConfiguredRpcUrl, readFrontendEnv } from '../config/rpc';
const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function formatUnits(value, decimals) {
  const divisor = 10n ** BigInt(decimals);
  const whole = value / divisor;
  const fraction = value % divisor;
  if (fraction === 0n) return whole.toString();

  const fractionText = fraction.toString().padStart(decimals, '0').replace(/0+$/, '');
  return `${whole.toString()}.${fractionText}`;
}

async function solanaRpcRequest(config, method, params) {
  const rpcUrl = ensureConfiguredRpcUrl(config, config?.title || 'Solana');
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
    if (response.status === 403) {
      throw new Error('RPC HTTP 403，请检查当前 Solana RPC 是否允许浏览器直连，或在前端配置一个可访问的 RPC');
    }
    throw new Error(`RPC HTTP ${response.status}`);
  }

  const payload = await response.json();
  if (payload?.error) {
    throw new Error(payload.error.message || `${method} failed`);
  }
  return payload?.result;
}

function joinRpcPath(baseUrl, path) {
  return `${String(baseUrl || '').replace(/\/+$/, '')}/${String(path || '').replace(/^\/+/, '')}`;
}

async function bitcoinHttpRequest(config, path) {
  const rpcLabel = config?.title || 'Bitcoin';
  const rpcUrl = ensureConfiguredRpcUrl(config, rpcLabel);
  const envConfiguredRpcUrl = readFrontendEnv(config?.rpcEnvKey);
  const fallbackRpcUrls =
    !envConfiguredRpcUrl && rpcUrl === 'https://blockstream.info/api'
      ? ['https://mempool.space/api']
      : [];
  const rpcCandidates = [rpcUrl, ...fallbackRpcUrls];
  let lastError = null;

  for (const candidateRpcUrl of rpcCandidates) {
    try {
      const response = await fetch(joinRpcPath(candidateRpcUrl, path), {
        method: 'GET',
        headers: {
          accept: 'application/json'
        }
      });

      if (!response.ok) {
        if (response.status === 403) {
          throw new Error(
            'RPC HTTP 403，请检查当前 Bitcoin API 是否允许浏览器直连，或在前端配置一个可访问的 API'
          );
        }
        if (response.status === 404) {
          throw new Error('Bitcoin 地址不存在或当前 API 不支持该查询');
        }
        throw new Error(`RPC HTTP ${response.status}`);
      }

      return response.json();
    } catch (err) {
      lastError = err;
      const message = err instanceof Error ? err.message : String(err || '');
      const isNetworkLikeFailure =
        message === 'Failed to fetch' || message.includes('NetworkError') || message.includes('Load failed');
      const canTryNextCandidate = candidateRpcUrl !== rpcCandidates[rpcCandidates.length - 1];

      if (canTryNextCandidate && isNetworkLikeFailure) {
        continue;
      }

      if (isNetworkLikeFailure) {
        throw new Error(
          'Bitcoin API 浏览器直连失败，请检查当前 RPC 是否允许跨域访问；如有需要，在前端配置 RPC_BITCOIN 指向可浏览器访问的地址'
        );
      }

      throw err instanceof Error ? err : new Error(message || 'Bitcoin API 请求失败');
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Bitcoin API 请求失败');
}

export function encodeBase58(bytesLike) {
  const bytes = bytesLike instanceof Uint8Array ? bytesLike : Uint8Array.from(bytesLike || []);
  if (!bytes.length) return '';

  let zeroCount = 0;
  while (zeroCount < bytes.length && bytes[zeroCount] === 0) {
    zeroCount += 1;
  }

  let value = 0n;
  for (const byte of bytes) {
    value = value * 256n + BigInt(byte);
  }

  let encoded = '';
  while (value > 0n) {
    const remainder = Number(value % 58n);
    value /= 58n;
    encoded = `${BASE58_ALPHABET[remainder]}${encoded}`;
  }

  return `${'1'.repeat(zeroCount)}${encoded}`;
}

let icpLedgerActorPromise = null;
let icpLedgerActorKey = '';

function createIcpLedgerIdl({ IDL }) {
  const Account = IDL.Record({
    owner: IDL.Principal,
    subaccount: IDL.Opt(IDL.Vec(IDL.Nat8))
  });

  return IDL.Service({
    icrc1_balance_of: IDL.Func([Account], [IDL.Nat], ['query'])
  });
}

async function getIcpLedgerActor() {
  const ledgerCanisterId = String(FRONTEND_RUNTIME_CONFIG.icpLedgerCanisterId || '').trim();
  const host = String(FRONTEND_RUNTIME_CONFIG.icHost || '').trim();
  const actorKey = `${host}:${ledgerCanisterId}`;

  if (!ledgerCanisterId) {
    throw new Error('当前运行环境未配置 ICP ledger canister id');
  }

  if (!icpLedgerActorPromise || icpLedgerActorKey !== actorKey) {
    icpLedgerActorPromise = (async () => {
      const agent = new HttpAgent({ host });
      if (FRONTEND_RUNTIME_CONFIG.mode === 'local') {
        await agent.fetchRootKey();
      }
      return Actor.createActor(createIcpLedgerIdl, {
        agent,
        canisterId: ledgerCanisterId
      });
    })();
    icpLedgerActorKey = actorKey;
  }
  return icpLedgerActorPromise;
}

export async function queryIcpNativeBalance(principalText) {
  try {
    const account = Principal.fromText(String(principalText || '').trim());
    const actor = await getIcpLedgerActor();
    const rawBalance = await actor.icrc1_balance_of({
      owner: account,
      subaccount: []
    });

    return {
      ok: true,
      data: {
        network: normalizeNetworkId('internet-computer'),
        account: account.toText(),
        token: '',
        amount: formatUnits(BigInt(rawBalance), 8),
        decimals: 8,
        pending: false,
        blockRef: '',
        message:
          FRONTEND_RUNTIME_CONFIG.mode === 'local' ? 'Local ICP Ledger ICRC-1' : 'ICP Ledger ICRC-1'
      }
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'ICP 余额查询失败'
    };
  }
}

export async function querySolanaNativeBalance(network, config, address) {
  try {
    const account = String(address || '').trim();
    if (!account) {
      throw new Error('Solana 地址不能为空');
    }

    const result = await solanaRpcRequest(config, 'getBalance', [
      account,
      { commitment: 'confirmed' }
    ]);
    const lamports = BigInt(result?.value ?? 0);

    return {
      ok: true,
      data: {
        network: normalizeNetworkId(network),
        account,
        token: '',
        amount: formatUnits(lamports, config?.nativeDecimals ?? 9),
        decimals: config?.nativeDecimals ?? 9,
        pending: false,
        blockRef: '',
        message: `RPC ${config?.title || 'Solana'}`
      }
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Solana 余额查询失败'
    };
  }
}

export async function queryBitcoinNativeBalance(network, config, address) {
  try {
    const account = String(address || '').trim();
    if (!account) {
      throw new Error('Bitcoin 地址不能为空');
    }

    const payload = await bitcoinHttpRequest(config, `/address/${account}`);
    const funded =
      BigInt(payload?.chain_stats?.funded_txo_sum ?? 0) +
      BigInt(payload?.mempool_stats?.funded_txo_sum ?? 0);
    const spent =
      BigInt(payload?.chain_stats?.spent_txo_sum ?? 0) +
      BigInt(payload?.mempool_stats?.spent_txo_sum ?? 0);
    const balanceSatoshis = funded - spent;

    return {
      ok: true,
      data: {
        network: normalizeNetworkId(network),
        account,
        token: '',
        amount: formatUnits(balanceSatoshis, config?.nativeDecimals ?? 8),
        decimals: config?.nativeDecimals ?? 8,
        pending: false,
        blockRef: '',
        message: `RPC ${config?.title || 'Bitcoin'}`
      }
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Bitcoin 余额查询失败'
    };
  }
}
