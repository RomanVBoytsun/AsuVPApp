export type Session = { authenticated: boolean; userId: string; name: string; username: string; roles: string[]; csrfToken: string; accessTokenExpiresAt?: string | null; applicationVersion?: string; canReadStartupJournal?: boolean };
export type Reading = { id: string; meterId: string; timestamp: string; value: number; receivedAt: string };
export type Health = { status: string; checks: Record<string, string> };
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function login() {
  window.location.replace('/auth/login?returnUrl=' + encodeURIComponent(window.location.pathname + window.location.search));
}
let accessTokenExpiry = Infinity;
let activeRefresh: Promise<void> | undefined;

export function watchSessionActivity(session: Session, report: (status: 'sign-in' | 'unavailable' | null) => void) {
  const expires = Date.parse(session.accessTokenExpiresAt ?? '');
  accessTokenExpiry = Number.isFinite(expires) ? expires : Infinity;
  let stopped = false;
  let signInRequired = false;
  let retryAfter = 0;
  const activity = (event: Event) => {
    if (!event.isTrusted || activeRefresh || signInRequired || Date.now() < retryAfter ||
      accessTokenExpiry > Date.now()) return;
    activeRefresh = fetch('/auth/activity', {
      method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF-TOKEN': session.csrfToken },
    }).then(async response => {
      if (stopped) return;
      if (response.status === 401) {
        signInRequired = true;
        report('sign-in');
        return;
      }
      if (!response.ok) throw new Error();
      const result = await response.json() as { accessTokenExpiresAt: string };
      const expiry = Date.parse(result.accessTokenExpiresAt);
      if (!Number.isFinite(expiry)) throw new Error();
      if (!stopped) {
        accessTokenExpiry = expiry;
        report(null);
      }
    }).catch(() => {
      if (stopped) return;
      retryAfter = Date.now() + 3000;
      report('unavailable');
    }).finally(() => { activeRefresh = undefined; });
  };
  document.addEventListener('click', activity, true);
  document.addEventListener('input', activity, true);
  document.addEventListener('change', activity, true);
  return () => {
    stopped = true;
    document.removeEventListener('click', activity, true);
    document.removeEventListener('input', activity, true);
    document.removeEventListener('change', activity, true);
  };
}

export async function sessionFetch(path: string, init?: RequestInit) {
  await activeRefresh;
  const response = await fetch(path, { credentials: 'same-origin', ...init });
  if (response.status === 401) accessTokenExpiry = 0;
  return response;
}

export async function request<T>(path: string, init?: RequestInit, onResponse?: (response: Response) => void): Promise<T> {
  const response = await sessionFetch(path, init);
  if (response.status === 401) throw new ApiError(401, 'Срок действия токена истёк. Повторите действие.');
  if (!response.ok) {
    throw new ApiError(response.status, response.status === 403 ? 'У вашей учётной записи нет прав для этого действия.'
      : response.status === 409 ? 'Это сообщение уже существует с другими данными. Проверьте показание.'
      : response.status === 400 ? 'Проверьте заполнение полей.'
      : 'Не удалось получить ответ от API. Попробуйте ещё раз.');
  }
  onResponse?.(response);
  return response.json() as Promise<T>;
}
export function summarize(readings: Reading[]) {
  const latest = [...readings].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
  return { count: readings.length, meters: new Set(readings.map(r => r.meterId)).size, latest };
}
export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(n => n[0]?.toUpperCase()).join('') || 'АС';
}
