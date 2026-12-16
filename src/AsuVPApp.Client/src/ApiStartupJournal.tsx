import { useCallback, useEffect, useState } from 'react';
import { request } from './api';

type JournalEvent = { id: number; startedAt: string; durationMs: number; method: string; route?: string; statusCode?: number; requestId?: string };
const dateTime = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'medium' });

export default function ApiStartupJournal({ failures }: { failures: boolean }) {
  const [events, setEvents] = useState<JournalEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setEvents(await request<JournalEvent[]>(failures ? '/bff/admin/api-failures' : '/bff/admin/api-startup')); }
    catch { setError('Не удалось получить журнал API.'); }
    finally { setLoading(false); }
  }, [failures]);
  useEffect(() => { void refresh(); }, [refresh]);

  return <section className="card">
    <div className="section-heading">
      <p>До 50 событий за последние 7 дней</p>
      <button className="secondary" disabled={loading} onClick={() => void refresh()}>Обновить</button>
    </div>
    {loading ? <p role="status">Загрузка журнала…</p>
      : error ? <p className="notice error" role="alert">{error}</p>
      : events.length === 0 ? <p>Событий за этот период нет.</p>
      : <div className="table-wrap"><table>
        <thead><tr><th>Метод / операция</th><th>Время запуска</th><th>Время выполнения</th><th>Результат</th>{failures && <th>Идентификатор запроса</th>}</tr></thead>
        <tbody>{events.map(event => <tr key={event.id}>
          <td>{event.method}{event.route && <> <code>{event.route}</code></>}</td>
          <td><time dateTime={event.startedAt}>{dateTime.format(new Date(event.startedAt))}</time></td>
          <td>{event.durationMs.toLocaleString('ru-RU')} мс</td>
          <td>{event.statusCode == null ? 'API запущен' : `HTTP ${event.statusCode}`}</td>
          {failures && <td><code>{event.requestId ?? '—'}</code></td>}
        </tr>)}</tbody>
      </table></div>}
  </section>;
}
