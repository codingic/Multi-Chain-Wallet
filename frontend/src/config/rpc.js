export function readFrontendEnv(key) {
  if (!key) return '';

  const viteValue =
    typeof import.meta !== 'undefined' ? String(import.meta.env?.[key] || '').trim() : '';
  if (viteValue) return viteValue;

  const processValue =
    typeof process !== 'undefined' ? String(process.env?.[key] || '').trim() : '';
  return processValue;
}

export function getConfiguredRpcUrl(config) {
  const configured = readFrontendEnv(config?.rpcEnvKey);
  const fallback = String(config?.defaultRpcUrl || '').trim();
  return configured || fallback;
}

export function ensureConfiguredRpcUrl(config, label) {
  const rpcUrl = getConfiguredRpcUrl(config);
  if (!rpcUrl) {
    throw new Error(`未配置 ${label || config?.title || 'RPC'} RPC`);
  }
  return rpcUrl;
}
