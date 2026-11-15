import { useEffect, useId, useRef, useState } from 'react';
import { ChartNoAxesCombined } from 'lucide-react';
import './query-statistics.css';
export type QueryStatistics = { count: number; queryMs: number | null; displayMs: number | null };
const duration = (value: number | null) => value === null ? '—' : new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(value / 1000) + ' с';
export default function QueryStatisticsButton({ value, loading, error, title = 'Статистика запроса', showCount = true }: { value: QueryStatistics | null; loading: boolean; error: boolean; title?: string; showCount?: boolean }) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [pinned, setPinned] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const open = hover || focus || pinned;
  const close = () => { setHover(false); setFocus(false); setPinned(false); };
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) close(); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, []);
  return <div ref={root} className="query-statistics" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
    <button type="button" className="query-statistics-button" aria-label={title} aria-expanded={open} aria-controls={id}
      onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onClick={() => { if (pinned) close(); else setPinned(true); }}><ChartNoAxesCombined size={19}/></button>
    {open && <section id={id} className="query-statistics-panel" aria-label="Статистика последнего запроса">
      <h3>{title}</h3>
      {loading ? <p role="status">Запрос выполняется…</p> : error ? <p>Запрос завершился с ошибкой</p> : !value ? <p>Нет данных о запросе</p> : <>
        <dl>{showCount && <div><dt>Получено записей</dt><dd>{value.count.toLocaleString('ru-RU')}</dd></div>}
          <div><dt>Время выполнения запроса</dt><dd>{duration(value.queryMs)}</dd></div>
          <div><dt>Итоговое время отображения</dt><dd>{duration(value.displayMs)}</dd></div></dl>
        <p>Итоговое время — от отправки запроса до отображения карточек.</p>
      </>}
    </section>}
  </div>;
}
