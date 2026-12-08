export const LAST_ACTIVE_KEY = "agente-last-active";
export const LOCK_EMAIL_KEY = "agente-lock-email";
export const IDLE_LIMIT_MS = 15 * 60 * 1000;

export function markSessionActive(now = Date.now()) {
  try {
    localStorage.setItem(LAST_ACTIVE_KEY, String(now));
  } catch {
    /* ignore */
  }
}

export function rememberLockEmail(email: string) {
  try {
    if (email) sessionStorage.setItem(LOCK_EMAIL_KEY, email);
  } catch {
    /* ignore */
  }
}

export function readLockEmail(): string {
  try {
    return sessionStorage.getItem(LOCK_EMAIL_KEY) ?? "";
  } catch {
    return "";
  }
}

export function sessionIsIdle(now = Date.now()): boolean {
  try {
    const raw = Number(localStorage.getItem(LAST_ACTIVE_KEY) || 0);
    return raw > 0 && now - raw >= IDLE_LIMIT_MS;
  } catch {
    return false;
  }
}
