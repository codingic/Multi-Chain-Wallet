import { NETWORK_CONFIG, fallbackNetworkConfig } from '../config/networks';

export default function TopBar({
  backendCanisterId,
  signerRuntimeLabel,
  trText,
  lang,
  setLang,
  selectedNetwork,
  onSelectedNetworkChange,
  networkOptions,
  networkDisplayNames,
  selectedAccountIndex,
  accountOptions,
  onSelectedAccountIndexChange,
  onAddAccountClick,
  isAccountActionDisabled,
  onLoginClick,
  loginLabel
}) {
  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand__eyebrow">AGENT WALLET CONTROL PLANE</div>
        <div className="brand__title">Muti-Chain-Wallet</div>
        <div className="brand__meta" title={backendCanisterId || ''}>
          <span className="brand__meta-label">{trText('后端 Canister ID', 'Backend Canister ID')}</span>
          <code className="brand__meta-value">{backendCanisterId || trText('未读取', 'Not loaded')}</code>
        </div>
        <div className="brand__meta" title={signerRuntimeLabel || ''}>
          <span className="brand__meta-label">{trText('Signer 运行环境', 'Signer Runtime')}</span>
          <code className="brand__meta-value">
            {signerRuntimeLabel || trText('未配置', 'Not configured')}
          </code>
        </div>
      </div>

      <div className="topbar__actions">
        <div className="account-controls">
          <label className="account-picker">
            <span className="account-picker__label">{trText('账户', 'ACCOUNT')}</span>
            <select
              className="account-picker__select"
              value={String(selectedAccountIndex ?? 0)}
              onChange={(event) => onSelectedAccountIndexChange(event.target.value)}
              aria-label={trText('选择账户', 'Select account')}
              disabled={isAccountActionDisabled}
            >
              {(accountOptions || []).map((account) => (
                <option key={account.value} value={account.value}>
                  {account.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="button button--ghost account-add-btn"
            onClick={onAddAccountClick}
            disabled={isAccountActionDisabled}
          >
            {trText('添加账户', 'Add account')}
          </button>
        </div>

        <div className="lang-toggle" role="group" aria-label={trText('语言切换', 'Language switch')}>
          <button
            type="button"
            className={`lang-toggle__btn${lang === 'zh' ? ' is-active' : ''}`}
            onClick={() => setLang('zh')}
            aria-pressed={lang === 'zh'}
          >
            中文
          </button>
          <button
            type="button"
            className={`lang-toggle__btn${lang === 'en' ? ' is-active' : ''}`}
            onClick={() => setLang('en')}
            aria-pressed={lang === 'en'}
          >
            EN
          </button>
        </div>

        <label className="network-picker">
          <span className="network-picker__label">{trText('网络', 'NETWORK')}</span>
          <select
            className="network-picker__select"
            value={selectedNetwork}
            onChange={(event) => onSelectedNetworkChange(event.target.value)}
            aria-label={trText('选择网络', 'Select network')}
          >
            {networkOptions.map((networkId) => {
              const cfg = NETWORK_CONFIG[networkId] || fallbackNetworkConfig(networkId);
              const displayName = networkDisplayNames[networkId] || cfg.title;
              return (
                <option key={networkId} value={networkId}>
                  {displayName}
                </option>
              );
            })}
          </select>
        </label>

        <button type="button" className="button button--ghost" onClick={onLoginClick}>
          {loginLabel || trText('登录', 'Login')}
        </button>
      </div>
    </header>
  );
}
