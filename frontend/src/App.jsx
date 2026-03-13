import AssetDetailModal from './components/AssetDetailModal';
import AssetPanel from './components/AssetPanel';
import TopBar from './components/TopBar';
import { useWalletPage } from './features/wallet/useWalletPage';

export default function App() {
  const { toast, topBarProps, assetPanelProps, detailModalProps } = useWalletPage();

  return (
    <div className="app-shell">
      <div className="bg-grid" aria-hidden="true" />
      <div className="bg-orb bg-orb--a" aria-hidden="true" />
      <div className="bg-orb bg-orb--b" aria-hidden="true" />

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <span className="toast__dot" aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}

      <TopBar {...topBarProps} />
      <AssetPanel {...assetPanelProps} />
      {detailModalProps && <AssetDetailModal {...detailModalProps} />}
    </div>
  );
}
