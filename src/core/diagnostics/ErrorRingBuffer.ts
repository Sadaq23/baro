export interface ErrorEntry {
  ts: string;
  context: string;
  message: string;
}

const KEY = 'hadaleng_err_log_v1';

export function logLocalError(context: string, err: unknown): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const existing: ErrorEntry[] = JSON.parse(localStorage.getItem(KEY) || '[]');
    const message = err instanceof Error ? err.message : String(err);
    existing.push({ ts: new Date().toISOString(), context, message });
    localStorage.setItem(KEY, JSON.stringify(existing.slice(-25)));
  } catch {
    // Ignore storage quota issues
  }
}

export function getDebugReport(): string {
  if (typeof localStorage === 'undefined') return '';
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown';
  const logs = localStorage.getItem(KEY) || '[]';
  return `UA: ${ua}\nLogs: ${logs}`;
}
