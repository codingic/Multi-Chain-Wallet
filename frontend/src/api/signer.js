import { Actor, HttpAgent } from '@dfinity/agent';
import { AuthClient } from '@dfinity/auth-client';
import { Principal } from '@dfinity/principal';
import { secp256k1 } from '@noble/curves/secp256k1';
import { bech32 } from '@scure/base';
import {
  getAddress,
  hexToBytes,
  keccak256,
  recoverAddress,
  ripemd160,
  serializeTransaction,
  sha256,
  toHex
} from 'viem';
import { publicKeyToAddress } from 'viem/accounts';
import { FRONTEND_RUNTIME_CONFIG } from '../config/runtime';

const SIGNER_RUNTIME_CONFIG = FRONTEND_RUNTIME_CONFIG;
const TEXT_ENCODER = new TextEncoder();

export const SIGNER_AGENT_HOST = SIGNER_RUNTIME_CONFIG.icHost;
export const MAINNET_AGENT_HOST = SIGNER_RUNTIME_CONFIG.icHost;

export function getSignerRuntimeConfig() {
  return { ...SIGNER_RUNTIME_CONFIG };
}

export function getSignerRuntimeLabel() {
  return SIGNER_RUNTIME_CONFIG.label;
}

export function getSignerCanisterId() {
  return SIGNER_RUNTIME_CONFIG.signerCanisterId;
}

export function getIdentityProviderUrl() {
  return SIGNER_RUNTIME_CONFIG.identityProviderUrl;
}

function getSignerKeyName() {
  return SIGNER_RUNTIME_CONFIG.mode === 'local' ? 'dfx_test_key' : 'key_1';
}

export function buildAccountDerivationText(principalText, accountIndex = 0) {
  const principal = String(principalText || '').trim();
  const index = Number(accountIndex || 0);
  if (!principal) {
    throw new Error('当前 principal 未就绪，无法构建账户派生路径');
  }
  if (!Number.isInteger(index) || index < 0) {
    throw new Error('账户索引无效');
  }
  return `${principal}${index}`;
}

function buildAccountDerivationPath(principalText, accountIndex = 0) {
  return [TEXT_ENCODER.encode(buildAccountDerivationText(principalText, accountIndex))];
}

function buildGenericEcdsaPublicKeyArgument(principalText, accountIndex = 0) {
  return {
    key_id: {
      curve: { secp256k1: null },
      name: getSignerKeyName()
    },
    canister_id: [],
    derivation_path: buildAccountDerivationPath(principalText, accountIndex)
  };
}

function buildGenericSignWithEcdsaArgument(principalText, accountIndex = 0, messageHash) {
  return {
    key_id: {
      curve: { secp256k1: null },
      name: getSignerKeyName()
    },
    derivation_path: buildAccountDerivationPath(principalText, accountIndex),
    message_hash: Uint8Array.from(messageHash || [])
  };
}

function buildSchnorrPublicKeyArgument(principalText, accountIndex = 0) {
  return {
    key_id: {
      algorithm: { ed25519: null },
      name: getSignerKeyName()
    },
    canister_id: [],
    derivation_path: buildAccountDerivationPath(principalText, accountIndex)
  };
}

function deriveEthereumAddressFromSecp256k1PublicKey(publicKeyBytes) {
  const uncompressedPublicKey = secp256k1.ProjectivePoint.fromHex(publicKeyBytes).toHex(false);
  return getAddress(publicKeyToAddress(`0x${uncompressedPublicKey}`));
}

function deriveBitcoinAddressFromSecp256k1PublicKey(publicKeyBytes) {
  const witnessProgram = ripemd160(sha256(publicKeyBytes, 'bytes'), 'bytes');
  const words = bech32.toWords(witnessProgram);
  return bech32.encode('bc', [0, ...words]);
}

function buildEip1559TransactionFromRequest(request) {
  return {
    type: 'eip1559',
    chainId: Number(request?.chain_id ?? 0),
    to: String(request?.to || '').trim(),
    gas: BigInt(request?.gas ?? 0),
    value: BigInt(request?.value ?? 0),
    nonce: BigInt(request?.nonce ?? 0),
    maxFeePerGas: BigInt(request?.max_fee_per_gas ?? 0),
    maxPriorityFeePerGas: BigInt(request?.max_priority_fee_per_gas ?? 0),
    data: request?.data?.[0] || '0x'
  };
}

function formatBitcoinApiUnavailableError(message) {
  if (!message) return '';
  const text = String(message);
  if (!text.includes('not found')) return '';
  if (text.includes('ghsi2-tqaaa-aaaan-aaaca-cai') || text.includes('g4xu7-jiaaa-aaaan-aaaaq-cai')) {
    return SIGNER_RUNTIME_CONFIG.mode === 'local'
      ? '本地 Bitcoin API 未启用。请使用 dfx start --enable-bitcoin --background 启动本地网络，然后重新部署相关 canister。'
      : 'Bitcoin system canister 不可达，请检查当前网络环境。';
  }
  return '';
}

function readTupleRecord(value) {
  if (Array.isArray(value)) {
    return value[0] || null;
  }
  if (value && typeof value === 'object' && '0' in value) {
    return value[0] || null;
  }
  return value ?? null;
}

const idlFactory = ({ IDL }) => {
  const Account = IDL.Record({
    owner: IDL.Principal,
    subaccount: IDL.Opt(IDL.Vec(IDL.Nat8))
  });
  const PatronPaysIcrc2Tokens = IDL.Record({
    ledger: IDL.Principal,
    patron: Account
  });
  const CallerPaysIcrc2Tokens = IDL.Record({ ledger: IDL.Principal });
  const PaymentType = IDL.Variant({
    PatronPaysIcrc2Tokens,
    AttachedCycles: IDL.Null,
    CallerPaysIcrc2Cycles: IDL.Null,
    CallerPaysIcrc2Tokens,
    PatronPaysIcrc2Cycles: Account
  });
  const RejectionCode = IDL.Variant({
    NoError: IDL.Null,
    CanisterError: IDL.Null,
    SysTransient: IDL.Null,
    DestinationInvalid: IDL.Null,
    Unknown: IDL.Null,
    SysFatal: IDL.Null,
    CanisterReject: IDL.Null
  });
  const WithdrawFromError = IDL.Variant({
    GenericError: IDL.Record({
      message: IDL.Text,
      error_code: IDL.Nat
    }),
    TemporarilyUnavailable: IDL.Null,
    InsufficientAllowance: IDL.Record({ allowance: IDL.Nat }),
    Duplicate: IDL.Record({ duplicate_of: IDL.Nat }),
    InvalidReceiver: IDL.Record({ receiver: IDL.Principal }),
    CreatedInFuture: IDL.Record({ ledger_time: IDL.Nat64 }),
    TooOld: IDL.Null,
    FailedToWithdrawFrom: IDL.Record({
      withdraw_from_block: IDL.Opt(IDL.Nat),
      rejection_code: RejectionCode,
      refund_block: IDL.Opt(IDL.Nat),
      approval_refund_block: IDL.Opt(IDL.Nat),
      rejection_reason: IDL.Text
    }),
    InsufficientFunds: IDL.Record({ balance: IDL.Nat })
  });
  const TransferFromError = IDL.Variant({
    GenericError: IDL.Record({
      message: IDL.Text,
      error_code: IDL.Nat
    }),
    TemporarilyUnavailable: IDL.Null,
    InsufficientAllowance: IDL.Record({ allowance: IDL.Nat }),
    BadBurn: IDL.Record({ min_burn_amount: IDL.Nat }),
    Duplicate: IDL.Record({ duplicate_of: IDL.Nat }),
    BadFee: IDL.Record({ expected_fee: IDL.Nat }),
    CreatedInFuture: IDL.Record({ ledger_time: IDL.Nat64 }),
    TooOld: IDL.Null,
    InsufficientFunds: IDL.Record({ balance: IDL.Nat })
  });
  const PaymentError = IDL.Variant({
    LedgerWithdrawFromError: IDL.Record({
      error: WithdrawFromError,
      ledger: IDL.Principal
    }),
    LedgerUnreachable: CallerPaysIcrc2Tokens,
    InvalidPatron: IDL.Null,
    LedgerTransferFromError: IDL.Record({
      error: TransferFromError,
      ledger: IDL.Principal
    }),
    UnsupportedPaymentType: IDL.Null,
    InsufficientFunds: IDL.Record({
      needed: IDL.Nat64,
      available: IDL.Nat64
    })
  });
  const EthAddressResponse = IDL.Record({ address: IDL.Text });
  const EthAddressError = IDL.Variant({
    SigningError: IDL.Tuple(RejectionCode, IDL.Text),
    PaymentError
  });
  const EthAddressResult = IDL.Variant({
    Ok: EthAddressResponse,
    Err: EthAddressError
  });
  const EthSignTransactionRequest = IDL.Record({
    to: IDL.Text,
    gas: IDL.Nat,
    value: IDL.Nat,
    max_priority_fee_per_gas: IDL.Nat,
    data: IDL.Opt(IDL.Text),
    max_fee_per_gas: IDL.Nat,
    chain_id: IDL.Nat,
    nonce: IDL.Nat
  });
  const EthSignTransactionResponse = IDL.Record({ signature: IDL.Text });
  const EthSignTransactionResult = IDL.Variant({
    Ok: EthSignTransactionResponse,
    Err: EthAddressError
  });
  const EcdsaCurve = IDL.Variant({ secp256k1: IDL.Null });
  const EcdsaKeyId = IDL.Record({
    name: IDL.Text,
    curve: EcdsaCurve
  });
  const EcdsaPublicKeyArgument = IDL.Record({
    key_id: EcdsaKeyId,
    canister_id: IDL.Opt(IDL.Principal),
    derivation_path: IDL.Vec(IDL.Vec(IDL.Nat8))
  });
  const EcdsaPublicKeyResponse = IDL.Record({
    public_key: IDL.Vec(IDL.Nat8),
    chain_code: IDL.Vec(IDL.Nat8)
  });
  const EcdsaPublicKeyResult = IDL.Variant({
    Ok: IDL.Tuple(EcdsaPublicKeyResponse),
    Err: EthAddressError
  });
  const SignWithEcdsaArgument = IDL.Record({
    key_id: EcdsaKeyId,
    derivation_path: IDL.Vec(IDL.Vec(IDL.Nat8)),
    message_hash: IDL.Vec(IDL.Nat8)
  });
  const SignWithEcdsaResponse = IDL.Record({
    signature: IDL.Vec(IDL.Nat8)
  });
  const SignWithEcdsaResult = IDL.Variant({
    Ok: IDL.Tuple(SignWithEcdsaResponse),
    Err: EthAddressError
  });
  const BitcoinAddressType = IDL.Variant({ P2WPKH: IDL.Null });
  const BitcoinNetwork = IDL.Variant({
    mainnet: IDL.Null,
    regtest: IDL.Null,
    testnet: IDL.Null
  });
  const GetAddressRequest = IDL.Record({
    network: BitcoinNetwork,
    address_type: BitcoinAddressType
  });
  const GetBalanceRequest = IDL.Record({
    network: BitcoinNetwork,
    address_type: BitcoinAddressType,
    min_confirmations: IDL.Opt(IDL.Nat32)
  });
  const GetAddressResponse = IDL.Record({ address: IDL.Text });
  const GetBalanceResponse = IDL.Record({ balance: IDL.Nat64 });
  const GetAddressError = IDL.Variant({
    InternalError: IDL.Record({ msg: IDL.Text }),
    PaymentError
  });
  const GetAddressResult = IDL.Variant({
    Ok: GetAddressResponse,
    Err: GetAddressError
  });
  const GetBalanceResult = IDL.Variant({
    Ok: GetBalanceResponse,
    Err: GetAddressError
  });
  const SchnorrAlgorithm = IDL.Variant({
    ed25519: IDL.Null,
    bip340secp256k1: IDL.Null
  });
  const SchnorrKeyId = IDL.Record({
    algorithm: SchnorrAlgorithm,
    name: IDL.Text
  });
  const SchnorrPublicKeyArgument = IDL.Record({
    key_id: SchnorrKeyId,
    canister_id: IDL.Opt(IDL.Principal),
    derivation_path: IDL.Vec(IDL.Vec(IDL.Nat8))
  });
  const SchnorrPublicKeyResponse = IDL.Record({
    public_key: IDL.Vec(IDL.Nat8),
    chain_code: IDL.Vec(IDL.Nat8)
  });
  const SchnorrPublicKeyResult = IDL.Variant({
    Ok: IDL.Tuple(SchnorrPublicKeyResponse),
    Err: EthAddressError
  });

  return IDL.Service({
    btc_caller_address: IDL.Func(
      [GetAddressRequest, IDL.Opt(PaymentType)],
      [GetAddressResult],
      []
    ),
    btc_caller_balance: IDL.Func(
      [GetBalanceRequest, IDL.Opt(PaymentType)],
      [GetBalanceResult],
      []
    ),
    eth_address_of_caller: IDL.Func([IDL.Opt(PaymentType)], [EthAddressResult], []),
    eth_sign_transaction: IDL.Func(
      [EthSignTransactionRequest, IDL.Opt(PaymentType)],
      [EthSignTransactionResult],
      []
    ),
    generic_caller_ecdsa_public_key: IDL.Func(
      [EcdsaPublicKeyArgument, IDL.Opt(PaymentType)],
      [EcdsaPublicKeyResult],
      []
    ),
    generic_sign_with_ecdsa: IDL.Func(
      [IDL.Opt(PaymentType), SignWithEcdsaArgument],
      [SignWithEcdsaResult],
      []
    ),
    schnorr_public_key: IDL.Func(
      [SchnorrPublicKeyArgument, IDL.Opt(PaymentType)],
      [SchnorrPublicKeyResult],
      []
    )
  });
};

function formatPaymentError(err) {
  if (!err || typeof err !== 'object') return 'Signer payment failed';
  if ('InsufficientFunds' in err) {
    const row = err.InsufficientFunds || {};
    return `Signer sponsor 额度不足: need ${row.needed ?? '--'}, available ${row.available ?? '--'}。请先让 backend 补充 cycles ledger 余额`;
  }
  if ('UnsupportedPaymentType' in err) return 'Signer 不支持当前支付方式';
  if ('LedgerUnreachable' in err) return 'Signer sponsor ledger unreachable';
  if ('InvalidPatron' in err) return 'Signer patron sponsor 配置无效';
  if ('LedgerWithdrawFromError' in err) return 'Signer sponsor withdraw-from ledger 调用失败';
  if ('LedgerTransferFromError' in err) return 'Signer sponsor transfer-from ledger 调用失败';
  return 'Signer payment failed';
}

function formatSignerError(err) {
  if (!err || typeof err !== 'object') return 'Signer 未知错误';
  if ('PaymentError' in err) return formatPaymentError(err.PaymentError);
  if ('InternalError' in err) {
    return err.InternalError?.msg || 'Signer internal error';
  }
  if ('SigningError' in err) {
    const tuple = err.SigningError;
    if (Array.isArray(tuple) && tuple.length >= 2) {
      return `Signer signing error: ${tuple[1]}`;
    }
    return 'Signer signing error';
  }
  return 'Signer 未知错误';
}

export async function initAuthClient() {
  return AuthClient.create();
}

export async function createSignerActor(identity) {
  const agent = new HttpAgent({
    identity,
    host: SIGNER_RUNTIME_CONFIG.icHost
  });

  if (SIGNER_RUNTIME_CONFIG.mode === 'local') {
    try {
      await agent.fetchRootKey();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown root key error';
      throw new Error(`本地 IC root key 获取失败: ${message}`);
    }
  }

  return Actor.createActor(idlFactory, {
    agent,
    canisterId: getSignerCanisterId()
  });
}

export async function restoreAuthenticatedSigner(authClient) {
  const authenticated = await authClient.isAuthenticated();
  if (!authenticated) {
    return {
      isAuthenticated: false,
      signerActor: null,
      principalText: ''
    };
  }

  const identity = authClient.getIdentity();
  const signerActor = await createSignerActor(identity);

  return {
    isAuthenticated: true,
    signerActor,
    principalText: identity.getPrincipal().toText()
  };
}

export async function loginWithInternetIdentity(authClient) {
  const identityProvider = getIdentityProviderUrl();
  if (!identityProvider) {
    throw new Error('本地 II 未配置，请先运行 tool/deploy-local-internet-identity.sh');
  }

  await new Promise((resolve, reject) => {
    authClient.login({
      identityProvider,
      onSuccess: resolve,
      onError: (err) => reject(err instanceof Error ? err : new Error(String(err || 'Login failed')))
    });
  });

  return restoreAuthenticatedSigner(authClient);
}

export async function logoutFromInternetIdentity(authClient) {
  await authClient.logout();
}

function buildSignerPayment(backendCanisterId) {
  const canisterId = String(backendCanisterId || '').trim();
  if (!canisterId) {
    throw new Error('Backend canister id 尚未就绪，无法使用 patron sponsor 模式');
  }

  return [
    {
      PatronPaysIcrc2Cycles: {
        owner: Principal.fromText(canisterId),
        subaccount: []
      }
    }
  ];
}

async function querySignerGenericEcdsaPublicKey(
  actor,
  backendCanisterId,
  principalText,
  accountIndex = 0
) {
  if (!actor || typeof actor.generic_caller_ecdsa_public_key !== 'function') {
    return { ok: false, error: 'Signer actor is not ready' };
  }

  try {
    const result = await actor.generic_caller_ecdsa_public_key(
      buildGenericEcdsaPublicKeyArgument(principalText, accountIndex),
      buildSignerPayment(backendCanisterId)
    );
    if (result?.Ok) {
      const payload = readTupleRecord(result.Ok);
      return {
        ok: true,
        data: {
          publicKeyBytes: Uint8Array.from(payload?.public_key || [])
        }
      };
    }
    if (result?.Err) {
      return { ok: false, error: formatSignerError(result.Err) };
    }
    return { ok: false, error: 'Signer ECDSA public key response format is not recognized' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to call signer ECDSA public key API'
    };
  }
}

async function querySignerGenericSignWithEcdsa(
  actor,
  messageHash,
  backendCanisterId,
  principalText,
  accountIndex = 0
) {
  if (!actor || typeof actor.generic_sign_with_ecdsa !== 'function') {
    return { ok: false, error: 'Signer actor is not ready' };
  }

  try {
    const result = await actor.generic_sign_with_ecdsa(
      buildSignerPayment(backendCanisterId),
      buildGenericSignWithEcdsaArgument(principalText, accountIndex, messageHash)
    );
    if (result?.Ok) {
      const payload = readTupleRecord(result.Ok);
      return {
        ok: true,
        data: {
          signatureBytes: Uint8Array.from(payload?.signature || [])
        }
      };
    }
    if (result?.Err) {
      return { ok: false, error: formatSignerError(result.Err) };
    }
    return { ok: false, error: 'Signer generic ECDSA signature response format is not recognized' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to call signer generic ECDSA API'
    };
  }
}

export async function querySignerEthAddress(
  actor,
  backendCanisterId,
  principalText,
  accountIndex = 0
) {
  const publicKeyResult = await querySignerGenericEcdsaPublicKey(
    actor,
    backendCanisterId,
    principalText,
    accountIndex
  );
  if (!publicKeyResult.ok) {
    return publicKeyResult;
  }

  try {
    return {
      ok: true,
      data: {
        address: deriveEthereumAddressFromSecp256k1PublicKey(publicKeyResult.data.publicKeyBytes)
      }
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to derive EVM address from signer key'
    };
  }
}

export async function querySignerSignEvmTransaction(
  actor,
  request,
  backendCanisterId,
  principalText,
  accountIndex = 0,
  expectedFromAddress = ''
) {
  try {
    const tx = buildEip1559TransactionFromRequest(request);
    const unsignedSerializedTx = serializeTransaction(tx);
    const txHash = keccak256(unsignedSerializedTx);
    const signResult = await querySignerGenericSignWithEcdsa(
      actor,
      hexToBytes(txHash),
      backendCanisterId,
      principalText,
      accountIndex
    );
    if (!signResult.ok) {
      return signResult;
    }

    const signatureBytes = signResult.data?.signatureBytes || new Uint8Array();
    if (signatureBytes.length !== 64) {
      return { ok: false, error: 'Signer ECDSA signature length is invalid' };
    }

    const r = toHex(signatureBytes.slice(0, 32));
    const s = toHex(signatureBytes.slice(32, 64));
    const expectedAddress = String(expectedFromAddress || '').trim().toLowerCase();

    for (const yParity of [0, 1]) {
      const signature = { r, s, yParity };
      const recoveredAddress = await recoverAddress({ hash: txHash, signature });
      if (!expectedAddress || recoveredAddress.toLowerCase() === expectedAddress) {
        return {
          ok: true,
          data: {
            signedTx: serializeTransaction(tx, signature)
          }
        };
      }
    }

    return { ok: false, error: 'Signer signature recovery failed for the selected account' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to sign EVM transaction with signer'
    };
  }
}

export async function querySignerBitcoinAddress(
  actor,
  backendCanisterId,
  principalText,
  accountIndex = 0
) {
  const publicKeyResult = await querySignerGenericEcdsaPublicKey(
    actor,
    backendCanisterId,
    principalText,
    accountIndex
  );
  if (!publicKeyResult.ok) {
    return publicKeyResult;
  }

  try {
    return {
      ok: true,
      data: {
        address: deriveBitcoinAddressFromSecp256k1PublicKey(publicKeyResult.data.publicKeyBytes)
      }
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to derive BTC address from signer key'
    };
  }
}

export async function querySignerSolanaPublicKey(
  actor,
  backendCanisterId,
  principalText,
  accountIndex = 0
) {
  if (!actor || typeof actor.schnorr_public_key !== 'function') {
    return { ok: false, error: 'Signer actor is not ready' };
  }

  try {
    const result = await actor.schnorr_public_key(
      buildSchnorrPublicKeyArgument(principalText, accountIndex),
      buildSignerPayment(backendCanisterId)
    );

    if (result?.Ok) {
      const payload = readTupleRecord(result.Ok);
      return {
        ok: true,
        data: {
          publicKeyBytes: Uint8Array.from(payload?.public_key || [])
        }
      };
    }
    if (result?.Err) {
      return { ok: false, error: formatSignerError(result.Err) };
    }
    return { ok: false, error: 'Signer Solana public key response format is not recognized' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to call signer Solana public key API'
    };
  }
}
