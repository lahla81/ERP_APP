const STORAGE_KEY = 'erp_system_settings_v1';

export const DEFAULT_PREFS = {
  date_format: 'YYYY-MM-DD',
  time_format: '12h',
  printer_size: '80mm',
  batch_policy: 'FEFO_FIFO',
  expiry_alert_days: 30,
  require_open_shift: true,
  require_drawer_count: true,
  hide_cost_from_cashier: true,
};

export function readSystemPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    return { ...DEFAULT_PREFS, ...(saved || {}) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function writeSystemPrefs(prefs) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...DEFAULT_PREFS, ...(prefs || {}) }));
}
