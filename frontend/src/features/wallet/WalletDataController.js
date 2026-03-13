import {
  buildExplorerUrlFromConfig,
  ensureSignerAllowance as ensureBackendSignerAllowance,
  loadBackendActor,
  loadBackendSnapshot,
  queryConfiguredExplorer,
  queryConfiguredTokens
} from '../../api/backend';
import {
  initAuthClient,
  loginWithInternetIdentity,
  logoutFromInternetIdentity,
  getSignerRuntimeConfig,
  querySignerBitcoinAddress,
  querySignerEthAddress,
  querySignerSolanaPublicKey,
  querySignerSignEvmTransaction,
  restoreAuthenticatedSigner
} from '../../api/signer';
import {
  queryEvmNativeBalance,
  queryEvmTokenBalance,
  sendEvmTransactionWithSigner
} from '../../api/evm';
import {
  queryBitcoinNativeBalance,
  encodeBase58,
  queryIcpNativeBalance,
  querySolanaNativeBalance
} from '../../api/nonEvm';

export class WalletDataController {
  #backendActorPromise = null;

  async loadBackendSnapshot() {
    return loadBackendSnapshot();
  }

  async createAuthClient() {
    return initAuthClient();
  }

  async restoreSession(authClient) {
    return restoreAuthenticatedSigner(authClient);
  }

  async login(authClient) {
    return loginWithInternetIdentity(authClient);
  }

  async logout(authClient) {
    return logoutFromInternetIdentity(authClient);
  }

  async loadConfiguredTokens(network) {
    const actor = await this.#loadBackendActor();
    if (!actor) return [];
    return queryConfiguredTokens(actor, network);
  }

  async loadConfiguredExplorer(network) {
    const actor = await this.#loadBackendActor();
    if (!actor) return null;
    return queryConfiguredExplorer(actor, network);
  }

  async ensureSignerAllowance(authClient) {
    const identity = authClient?.getIdentity?.();
    if (!identity) {
      return { ok: false, error: '请先通过 Internet Identity 登录' };
    }
    return ensureBackendSignerAllowance(identity);
  }

  async requestSignerAddress({
    authClient,
    signerActor,
    backendCanisterId,
    principalText,
    accountIndex
  }) {
    const sponsorResult = await this.ensureSignerAllowance(authClient);
    if (!sponsorResult.ok) {
      return sponsorResult;
    }

    return querySignerEthAddress(signerActor, backendCanisterId, principalText, accountIndex);
  }

  async requestBitcoinAddress({
    authClient,
    signerActor,
    backendCanisterId,
    principalText,
    accountIndex
  }) {
    const sponsorResult = await this.ensureSignerAllowance(authClient);
    if (!sponsorResult.ok) {
      return sponsorResult;
    }

    return querySignerBitcoinAddress(signerActor, backendCanisterId, principalText, accountIndex);
  }

  async queryBitcoinBalance(network, config, address) {
    return queryBitcoinNativeBalance(network, config, address);
  }

  async requestSolanaAddress({
    authClient,
    signerActor,
    backendCanisterId,
    principalText,
    accountIndex
  }) {
    const sponsorResult = await this.ensureSignerAllowance(authClient);
    if (!sponsorResult.ok) {
      return sponsorResult;
    }

    const result = await querySignerSolanaPublicKey(
      signerActor,
      backendCanisterId,
      principalText,
      accountIndex
    );
    if (!result.ok) {
      return result;
    }

    const publicKeyBytes = result.data?.publicKeyBytes || new Uint8Array();
    const address = encodeBase58(publicKeyBytes);
    return {
      ok: true,
      data: {
        address,
        publicKeyBytes,
        publicKeyBase58: address
      }
    };
  }

  async querySolanaBalance(network, config, address) {
    return querySolanaNativeBalance(network, config, address);
  }

  async queryIcpBalance(principalText) {
    const runtime = getSignerRuntimeConfig();
    if (runtime.mode === 'local' && !String(runtime.icpLedgerCanisterId || '').trim()) {
      return {
        ok: false,
        error: '本地 ICP ledger 未配置，请先运行 tool/deploy-local-icp-ledger.sh'
      };
    }

    return queryIcpNativeBalance(principalText);
  }

  async queryNativeBalance(network, config, address) {
    return queryEvmNativeBalance(network, config, address);
  }

  async queryTokenBalance(network, config, address, tokenAddress, decimals) {
    return queryEvmTokenBalance(network, config, address, tokenAddress, decimals);
  }

  async sendEvmTransaction({
    authClient,
    signerActor,
    backendCanisterId,
    principalText,
    accountIndex,
    network,
    config,
    asset,
    fromAddress,
    toAddress,
    amount
  }) {
    const sponsorResult = await this.ensureSignerAllowance(authClient);
    if (!sponsorResult.ok) {
      return sponsorResult;
    }

    return sendEvmTransactionWithSigner(
      signerActor,
      (actor, request) =>
        querySignerSignEvmTransaction(
          actor,
          request,
          backendCanisterId,
          principalText,
          accountIndex,
          fromAddress
        ),
      network,
      config,
      asset,
      fromAddress,
      toAddress,
      amount
    );
  }

  buildExplorerUrl(configuredExplorer, account, tokenAddress) {
    return buildExplorerUrlFromConfig(configuredExplorer, account, tokenAddress);
  }

  async #loadBackendActor() {
    if (!this.#backendActorPromise) {
      this.#backendActorPromise = loadBackendActor().catch(() => null);
    }
    return this.#backendActorPromise;
  }
}
