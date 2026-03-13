use candid::{CandidType, Deserialize, Nat, Principal};
use crc32fast::hash as crc32_hash;
use ic_cdk::api::call::{call_with_payment128, RejectionCode};
use serde_bytes::ByteBuf;
use sha2::{Digest, Sha224};

const LOCAL_SIGNER_CANISTER_ID: &str = "grghe-syaaa-aaaar-qabyq-cai";
const LOCAL_CYCLES_LEDGER_CANISTER_ID: &str = "um5iw-rqaaa-aaaaq-qaaba-cai";
const SPONSORED_ETH_ADDRESS_CYCLES: u128 = 100_000_000;
// Local development uses a much smaller sponsor budget than OISY production.
// This keeps the patron flow usable on fresh local replicas where backend
// canisters start with relatively small cycle balances.
const TARGET_SIGNER_ALLOWANCE: u64 = 500_000_000_000;
const BACKEND_LEDGER_MIN_BALANCE: u128 = 1_000_000_000_000;
const BACKEND_LEDGER_TOP_UP_AMOUNT: u128 = 2_000_000_000_000;
const BACKEND_CYCLES_RETAIN_MIN: u128 = 10_000_000_000;
const ACCOUNT_DOMAIN_SEPARATOR: &[u8] = b"\x0Aaccount-id";

#[derive(CandidType, Deserialize)]
enum WalletError {
    InvalidInput(String),
    Internal(String),
    Forbidden,
    Paused,
    Unimplemented { network: String, operation: String },
}

#[derive(CandidType, Deserialize)]
struct AddressResponse {
    network: String,
    address: String,
    public_key_hex: Option<String>,
    key_name: Option<String>,
    message: Option<String>,
}

#[derive(CandidType, Deserialize)]
struct WalletNetworkInfo {
    id: String,
}

#[derive(CandidType, Deserialize)]
struct ServiceInfo {
    version: String,
    owner: Option<Principal>,
    paused: bool,
    caller: Principal,
    note: Option<String>,
}

#[derive(CandidType, Deserialize)]
struct AllowSigningResponse {
    ready: bool,
    allowance_refreshed: bool,
    message: Option<String>,
}

#[derive(CandidType, Deserialize)]
struct EthAddressRequest {
    principal: Option<Principal>,
}

#[derive(CandidType, Deserialize)]
enum PaymentType {
    AttachedCycles,
}

#[derive(CandidType, Deserialize)]
struct SignerEthAddressResponse {
    address: String,
}

#[derive(CandidType, Deserialize)]
enum SignerRejectionCode {
    NoError,
    CanisterError,
    SysTransient,
    DestinationInvalid,
    Unknown,
    SysFatal,
    CanisterReject,
}

#[derive(CandidType, Deserialize)]
struct CallerPaysIcrc2Tokens {
    ledger: Principal,
}

#[derive(CandidType, Deserialize)]
enum WithdrawFromError {
    GenericError { message: String, error_code: Nat },
    TemporarilyUnavailable,
    InsufficientAllowance { allowance: Nat },
    Duplicate { duplicate_of: Nat },
    InvalidReceiver { receiver: Principal },
    CreatedInFuture { ledger_time: u64 },
    TooOld,
    FailedToWithdrawFrom {
        withdraw_from_block: Option<Nat>,
        rejection_code: SignerRejectionCode,
        refund_block: Option<Nat>,
        approval_refund_block: Option<Nat>,
        rejection_reason: String,
    },
    InsufficientFunds { balance: Nat },
}

#[derive(CandidType, Deserialize)]
enum TransferFromError {
    GenericError { message: String, error_code: Nat },
    TemporarilyUnavailable,
    InsufficientAllowance { allowance: Nat },
    BadBurn { min_burn_amount: Nat },
    Duplicate { duplicate_of: Nat },
    BadFee { expected_fee: Nat },
    CreatedInFuture { ledger_time: u64 },
    TooOld,
    InsufficientFunds { balance: Nat },
}

#[derive(CandidType, Deserialize)]
enum PaymentError {
    LedgerWithdrawFromError {
        error: WithdrawFromError,
        ledger: Principal,
    },
    LedgerUnreachable(CallerPaysIcrc2Tokens),
    InvalidPatron,
    LedgerTransferFromError {
        error: TransferFromError,
        ledger: Principal,
    },
    UnsupportedPaymentType,
    InsufficientFunds { needed: u64, available: u64 },
}

#[derive(CandidType, Deserialize)]
enum SignerEthAddressError {
    SigningError((SignerRejectionCode, String)),
    PaymentError(PaymentError),
}

#[derive(CandidType, Deserialize)]
enum SignerEthAddressResult {
    Ok(SignerEthAddressResponse),
    Err(SignerEthAddressError),
}

#[derive(CandidType, Deserialize, Clone)]
struct Account {
    owner: Principal,
    subaccount: Option<ByteBuf>,
}

#[derive(CandidType, Deserialize)]
struct AllowanceArgs {
    account: Account,
    spender: Account,
}

#[derive(CandidType, Deserialize)]
struct Allowance {
    allowance: Nat,
    expires_at: Option<u64>,
}

#[derive(CandidType, Deserialize)]
struct ApproveArgs {
    fee: Option<Nat>,
    memo: Option<ByteBuf>,
    from_subaccount: Option<ByteBuf>,
    created_at_time: Option<u64>,
    amount: Nat,
    expected_allowance: Option<Nat>,
    expires_at: Option<u64>,
    spender: Account,
}

#[derive(CandidType, Deserialize)]
enum ApproveError {
    GenericError { message: String, error_code: Nat },
    TemporarilyUnavailable,
    Duplicate { duplicate_of: Nat },
    BadFee { expected_fee: Nat },
    AllowanceChanged { current_allowance: Nat },
    CreatedInFuture { ledger_time: u64 },
    TooOld,
    Expired { ledger_time: u64 },
    InsufficientFunds { balance: Nat },
}

#[derive(CandidType, Deserialize)]
struct DepositArgs {
    to: Account,
    memo: Option<ByteBuf>,
}

#[derive(CandidType, Deserialize)]
struct DepositResult {
    balance: Nat,
    block_index: Nat,
}

fn signer_canister_id() -> Principal {
    Principal::from_text(LOCAL_SIGNER_CANISTER_ID).expect("invalid signer canister id")
}

fn cycles_ledger_canister_id() -> Principal {
    Principal::from_text(LOCAL_CYCLES_LEDGER_CANISTER_ID).expect("invalid cycles ledger canister id")
}

fn normalize_evm_network(network: &str) -> String {
    let n = network.trim().to_lowercase();
    match n.as_str() {
        "sepolia" | "base" | "bsc" | "arbitrum" | "optimism" | "avalanche" | "okx"
        | "polygon" => n,
        _ => "ethereum".to_string(),
    }
}

fn format_call_rejection(code: RejectionCode, message: String) -> String {
    match code {
        RejectionCode::NoError => message,
        _ => format!("{code:?}: {message}"),
    }
}

fn nat_to_u128(value: &Nat) -> u128 {
    value.0.to_string().parse::<u128>().unwrap_or(u128::MAX)
}

fn principal_to_account(principal: &Principal) -> ByteBuf {
    let mut hasher = Sha224::new();
    hasher.update(ACCOUNT_DOMAIN_SEPARATOR);
    hasher.update(principal.as_slice());
    hasher.update([0; 32]);

    let hash = hasher.finalize();
    let checksum = crc32_hash(&hash);

    let mut bytes = Vec::with_capacity(32);
    bytes.extend_from_slice(&checksum.to_be_bytes());
    bytes.extend_from_slice(&hash);
    ByteBuf::from(bytes)
}

fn backend_ledger_account() -> Account {
    Account {
        owner: ic_cdk::id(),
        subaccount: None,
    }
}

fn signer_spender_account_for(caller: Principal) -> Account {
    Account {
        owner: signer_canister_id(),
        subaccount: Some(principal_to_account(&caller)),
    }
}

fn format_approve_error(error: ApproveError) -> String {
    match error {
        ApproveError::GenericError { message, .. } => message,
        ApproveError::TemporarilyUnavailable => "Cycles ledger temporarily unavailable".to_string(),
        ApproveError::Duplicate { duplicate_of } => {
            format!("Duplicate approve request: block {}", duplicate_of.0)
        }
        ApproveError::BadFee { expected_fee } => {
            format!("Bad approve fee, expected {}", expected_fee.0)
        }
        ApproveError::AllowanceChanged { current_allowance } => format!(
            "Allowance changed while approving, current {}",
            current_allowance.0
        ),
        ApproveError::CreatedInFuture { ledger_time } => {
            format!("Approve request created in future, ledger time {ledger_time}")
        }
        ApproveError::TooOld => "Approve request is too old".to_string(),
        ApproveError::Expired { ledger_time } => {
            format!("Approve request expired at ledger time {ledger_time}")
        }
        ApproveError::InsufficientFunds { balance } => {
            format!("Backend sponsor funds too low on cycles ledger: {}", balance.0)
        }
    }
}

fn format_signer_eth_error(error: SignerEthAddressError) -> String {
    match error {
        SignerEthAddressError::SigningError((_, message)) => {
            if message.is_empty() {
                "Signer signing error".to_string()
            } else {
                format!("Signer signing error: {message}")
            }
        }
        SignerEthAddressError::PaymentError(payment_error) => match payment_error {
            PaymentError::LedgerUnreachable(row) => {
                format!("Signer payment ledger unreachable: {}", row.ledger.to_text())
            }
            PaymentError::InsufficientFunds { needed, available } => format!(
                "Signer attached cycles insufficient: need {needed}, available {available}"
            ),
            PaymentError::UnsupportedPaymentType => {
                "Signer does not support the selected payment type".to_string()
            }
            PaymentError::InvalidPatron => "Signer patron configuration is invalid".to_string(),
            PaymentError::LedgerWithdrawFromError { .. } => {
                "Signer withdraw-from ledger call failed".to_string()
            }
            PaymentError::LedgerTransferFromError { .. } => {
                "Signer transfer-from ledger call failed".to_string()
            }
        },
    }
}

async fn cycles_ledger_balance(account: &Account) -> Result<Nat, WalletError> {
    let response: Result<(Nat,), _> =
        ic_cdk::call(cycles_ledger_canister_id(), "icrc1_balance_of", (account.clone(),)).await;
    let (balance,) = response.map_err(|(code, message)| {
        WalletError::Internal(format!(
            "Cycles ledger balance query rejected: {}",
            format_call_rejection(code, message)
        ))
    })?;
    Ok(balance)
}

async fn current_signer_allowance(caller: Principal) -> Result<Nat, WalletError> {
    let request = AllowanceArgs {
        account: backend_ledger_account(),
        spender: signer_spender_account_for(caller),
    };

    let response: Result<(Allowance,), _> =
        ic_cdk::call(cycles_ledger_canister_id(), "icrc2_allowance", (request,)).await;
    let (allowance,) = response.map_err(|(code, message)| {
        WalletError::Internal(format!(
            "Cycles ledger allowance query rejected: {}",
            format_call_rejection(code, message)
        ))
    })?;
    Ok(allowance.allowance)
}

async fn ensure_backend_ledger_liquidity() -> Result<Nat, WalletError> {
    let current_balance = cycles_ledger_balance(&backend_ledger_account()).await?;
    if nat_to_u128(&current_balance) >= BACKEND_LEDGER_MIN_BALANCE {
        return Ok(current_balance);
    }

    let backend_cycles = ic_cdk::api::canister_balance128();
    let available_to_send = backend_cycles.saturating_sub(BACKEND_CYCLES_RETAIN_MIN);
    if available_to_send == 0 {
        return Err(WalletError::Internal(
            "Backend sponsor canister cycles are too low to seed cycles ledger; redeploy backend or top up canister cycles".to_string(),
        ));
    }

    let current_balance_u128 = nat_to_u128(&current_balance);
    let min_deficit = BACKEND_LEDGER_MIN_BALANCE.saturating_sub(current_balance_u128);
    let desired_top_up = BACKEND_LEDGER_TOP_UP_AMOUNT.max(min_deficit);
    let to_send = available_to_send.min(desired_top_up);

    let response: Result<(DepositResult,), _> = call_with_payment128(
        cycles_ledger_canister_id(),
        "deposit",
        (
            DepositArgs {
                to: backend_ledger_account(),
                memo: None,
            },
        ),
        to_send,
    )
    .await;

    let (result,) = response.map_err(|(code, message)| {
        WalletError::Internal(format!(
            "Cycles ledger top-up rejected: {}",
            format_call_rejection(code, message)
        ))
    })?;

    Ok(result.balance)
}

async fn ensure_signer_allowance_for(caller: Principal) -> Result<AllowSigningResponse, WalletError> {
    let current_allowance = current_signer_allowance(caller).await?;
    if nat_to_u128(&current_allowance) >= u128::from(TARGET_SIGNER_ALLOWANCE) {
        return Ok(AllowSigningResponse {
            ready: true,
            allowance_refreshed: false,
            message: Some("Signer patron allowance already ready".to_string()),
        });
    }

    let _ = ensure_backend_ledger_liquidity().await?;

    let approve_request = ApproveArgs {
        fee: None,
        memo: None,
        from_subaccount: None,
        created_at_time: None,
        amount: Nat::from(TARGET_SIGNER_ALLOWANCE),
        expected_allowance: None,
        expires_at: None,
        spender: signer_spender_account_for(caller),
    };

    let response: Result<(Result<Nat, ApproveError>,), _> =
        ic_cdk::call(cycles_ledger_canister_id(), "icrc2_approve", (approve_request,)).await;

    let (result,) = response.map_err(|(code, message)| {
        WalletError::Internal(format!(
            "Cycles ledger approve rejected: {}",
            format_call_rejection(code, message)
        ))
    })?;

    result
        .map_err(|error| {
            WalletError::Internal(format!(
                "Backend sponsor failed to approve signer allowance: {}",
                format_approve_error(error)
            ))
        })?;

    Ok(AllowSigningResponse {
        ready: true,
        allowance_refreshed: true,
        message: Some("Signer patron allowance refreshed by backend sponsor".to_string()),
    })
}

async fn fetch_sponsored_evm_address(network: &str) -> Result<AddressResponse, WalletError> {
    let caller = ic_cdk::caller();
    if caller == Principal::anonymous() {
        return Err(WalletError::Forbidden);
    }

    let signer = signer_canister_id();
    let args = (
        EthAddressRequest {
            principal: Some(caller),
        },
        Some(PaymentType::AttachedCycles),
    );

    let response: Result<(SignerEthAddressResult,), _> =
        call_with_payment128(signer, "eth_address", args, SPONSORED_ETH_ADDRESS_CYCLES).await;

    let (result,) = response.map_err(|(code, message)| {
        WalletError::Internal(format!(
            "Signer call rejected: {}",
            format_call_rejection(code, message)
        ))
    })?;

    match result {
        SignerEthAddressResult::Ok(payload) => {
            let address = payload.address.trim().to_string();
            if address.is_empty() {
                return Err(WalletError::Internal(
                    "Signer returned an empty EVM address".to_string(),
                ));
            }
            Ok(AddressResponse {
                network: normalize_evm_network(network),
                address,
                public_key_hex: None,
                key_name: Some("key_1".to_string()),
                message: Some("Fetched from signer through backend sponsor".to_string()),
            })
        }
        SignerEthAddressResult::Err(error) => {
            Err(WalletError::Internal(format_signer_eth_error(error)))
        }
    }
}

#[ic_cdk::query]
fn whoami() -> Principal {
    ic_cdk::caller()
}

#[ic_cdk::query]
fn service_info() -> ServiceInfo {
    ServiceInfo {
        version: "0.1.0".to_string(),
        owner: None,
        paused: false,
        caller: ic_cdk::caller(),
        note: Some("OISY-style signer patron sponsor (storage disabled)".to_string()),
    }
}

#[ic_cdk::query]
fn wallet_networks() -> Vec<WalletNetworkInfo> {
    ["ethereum", "sepolia", "base", "bsc", "arbitrum", "optimism", "avalanche", "okx", "polygon", "internet-computer", "bitcoin", "solana"]
        .into_iter()
        .map(|id| WalletNetworkInfo { id: id.to_string() })
        .collect()
}

#[ic_cdk::update]
async fn allow_signing() -> Result<AllowSigningResponse, WalletError> {
    let caller = ic_cdk::caller();
    if caller == Principal::anonymous() {
        return Err(WalletError::Forbidden);
    }

    ensure_signer_allowance_for(caller).await
}

#[ic_cdk::update]
async fn ethereum_request_address() -> Result<AddressResponse, WalletError> {
    fetch_sponsored_evm_address("ethereum").await
}

#[ic_cdk::update]
async fn sepolia_request_address() -> Result<AddressResponse, WalletError> {
    fetch_sponsored_evm_address("sepolia").await
}

#[ic_cdk::update]
async fn base_request_address() -> Result<AddressResponse, WalletError> {
    fetch_sponsored_evm_address("base").await
}

#[ic_cdk::update]
async fn bsc_request_address() -> Result<AddressResponse, WalletError> {
    fetch_sponsored_evm_address("bsc").await
}

#[ic_cdk::update]
async fn arbitrum_request_address() -> Result<AddressResponse, WalletError> {
    fetch_sponsored_evm_address("arbitrum").await
}

#[ic_cdk::update]
async fn optimism_request_address() -> Result<AddressResponse, WalletError> {
    fetch_sponsored_evm_address("optimism").await
}

#[ic_cdk::update]
async fn avalanche_request_address() -> Result<AddressResponse, WalletError> {
    fetch_sponsored_evm_address("avalanche").await
}

#[ic_cdk::update]
async fn okx_request_address() -> Result<AddressResponse, WalletError> {
    fetch_sponsored_evm_address("okx").await
}

#[ic_cdk::update]
async fn polygon_request_address() -> Result<AddressResponse, WalletError> {
    fetch_sponsored_evm_address("polygon").await
}

ic_cdk::export_candid!();
