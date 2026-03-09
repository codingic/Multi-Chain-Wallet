import { Actor, HttpAgent } from '@dfinity/agent';
import { AuthClient } from '@dfinity/auth-client';

const MAINNET_SIGNER_CANISTER_ID = 'grghe-syaaa-aaaar-qabyq-cai';
const MAINNET_II_URL = 'https://identity.internetcomputer.org';
const MAINNET_IC_HOST = 'https://icp-api.io';
const DEFAULT_SIGNER_PAYMENT = [{ CallerPaysIcrc2Cycles: null }];

export function getSignerCanisterId() {
  return MAINNET_SIGNER_CANISTER_ID;
}

export function getIdentityProviderUrl() {
  return MAINNET_II_URL;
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

  return IDL.Service({
    eth_address_of_caller: IDL.Func([IDL.Opt(PaymentType)], [EthAddressResult], []),
    eth_sign_transaction: IDL.Func(
      [EthSignTransactionRequest, IDL.Opt(PaymentType)],
      [EthSignTransactionResult],
      []
    )
  });
};

function formatPaymentError(err) {
  if (!err || typeof err !== 'object') return 'Signer payment failed';
  if ('InsufficientFunds' in err) {
    const row = err.InsufficientFunds || {};
    return `Signer 支付额度不足: need ${row.needed ?? '--'}, available ${row.available ?? '--'}。请先在 cycles_ledger 对 signer 做 approve`;
  }
  if ('UnsupportedPaymentType' in err) return 'Signer 不支持当前支付方式';
  if ('LedgerUnreachable' in err) return 'Signer payment ledger unreachable';
  if ('InvalidPatron' in err) return 'Signer patron configuration is invalid';
  if ('LedgerWithdrawFromError' in err) return 'Signer withdraw-from ledger call failed';
  if ('LedgerTransferFromError' in err) return 'Signer transfer-from ledger call failed';
  return 'Signer payment failed';
}

function formatSignerError(err) {
  if (!err || typeof err !== 'object') return 'Signer 未知错误';
  if ('PaymentError' in err) return formatPaymentError(err.PaymentError);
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
    host: MAINNET_IC_HOST
  });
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
  await new Promise((resolve, reject) => {
    authClient.login({
      identityProvider: getIdentityProviderUrl(),
      onSuccess: resolve,
      onError: (err) => reject(err instanceof Error ? err : new Error(String(err || 'Login failed')))
    });
  });

  return restoreAuthenticatedSigner(authClient);
}

export async function logoutFromInternetIdentity(authClient) {
  await authClient.logout();
}

export async function querySignerEthAddress(actor) {
  if (!actor || typeof actor.eth_address_of_caller !== 'function') {
    return { ok: false, error: 'Signer actor is not ready' };
  }

  try {
    const result = await actor.eth_address_of_caller(DEFAULT_SIGNER_PAYMENT);
    if (result?.Ok) {
      return {
        ok: true,
        data: {
          address: result.Ok.address || ''
        }
      };
    }
    if (result?.Err) {
      return { ok: false, error: formatSignerError(result.Err) };
    }
    return { ok: false, error: 'Signer address response format is not recognized' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to call signer address API'
    };
  }
}

export async function querySignerSignEvmTransaction(actor, request) {
  if (!actor || typeof actor.eth_sign_transaction !== 'function') {
    return { ok: false, error: 'Signer actor is not ready' };
  }

  try {
    const result = await actor.eth_sign_transaction(request, DEFAULT_SIGNER_PAYMENT);
    if (result?.Ok) {
      return {
        ok: true,
        data: {
          signedTx: result.Ok.signature || ''
        }
      };
    }
    if (result?.Err) {
      return { ok: false, error: formatSignerError(result.Err) };
    }
    return { ok: false, error: 'Signer tx signature response format is not recognized' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to call signer transaction API'
    };
  }
}
