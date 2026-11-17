export type Session = { authenticated: boolean; userId: string; name: string; username: string; roles: string[]; csrfToken: string; applicationVersion?: string };
export type Reading = { id: string; meterId: string; timestamp: string; value: number; receivedAt: string };
export type Health = { status: string; checks: Record<string, string> };
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function login() {
  window.location.replace('/auth/login?returnUrl=' + encodeURIComponent(window.location.pathname + window.location.search));
}
export async function request<T>(path: string, init?: RequestInit, onResponse?: (response: Response) => void): Promise<T> {
  const response = await fetch(path, { credentials: 'same-origin', ...init });
  if (response.status === 401) { login(); throw new ApiError(401, 'Сессия завершена. Выполняется вход…'); }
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
