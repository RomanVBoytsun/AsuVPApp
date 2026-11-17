import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Pencil, Trash2, Printer, ExternalLink, ChevronDown, ChevronLeft, ChevronRight, Copy, FileText, LoaderCircle, RefreshCw, Search, SlidersHorizontal, Eraser, Plus } from 'lucide-react';
import { requestAgreements } from './agreements-api';
import ContractFilter from './ContractFilter';
import ContractDetails from './ContractDetails';
import { defaultFilters, emptyFilters, filterCount, matchesFilters, sameFilters, type ContractFilters } from './contract-filters';
import './contracts.css';
import { money } from './contract-finance';
import { useAgreementBalanceResult, unavailableFinance, type AgreementFinance } from './use-agreement-balances';
import QueryStatisticsButton, { type QueryStatistics } from './QueryStatistics';

export type Contract = {
  id: string; number: string | null; date: string | null; name: string | null;
  customer: string | null; customerInn: string | null; customerOkpo: string | null;
  performer: string | null; performerInn: string | null; performerOkpo: string | null;
  isActive: boolean; template: string | null; type: string;
  dateBeg: string | null; dateEnd: string | null; dateStop: string | null;
  customerId?: string | null; performerId?: string | null;
};
const pageSize = 20;
const text = (value: string | null) => value || 'Не указано';
const date = (value: string | null) => value ? new Date(value).toLocaleDateString('ru-RU') : '—';
const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
export function filterContracts(rows: Contract[], query: string, status: string, sort: string) {
  const search = query.trim().toLocaleLowerCase('ru-RU');
  return rows.filter(row => (status === 'all' || row.isActive === (status === 'active')) &&
    [row.number, date(row.date), row.name, row.customer, row.customerInn, row.customerOkpo,
      row.performer, row.performerInn, row.performerOkpo, row.template]
      .some(value => value?.toLocaleLowerCase('ru-RU').includes(search)))
    .sort((a, b) => {
      const result = sort === 'number' ? collator.compare(a.number || '', b.number || '')
        : sort === 'customer' ? collator.compare(a.customer || '', b.customer || '')
        : sort === 'oldest' ? collator.compare(a.date || '', b.date || '')
        : collator.compare(b.date || '', a.date || '');
      return result || collator.compare(a.id, b.id);
    });
}

export function ContractCard({ row, onView, finance = unavailableFinance }: { row: Contract; onView: (row: Contract) => void; finance?: Pick<AgreementFinance,'balance'|'debtSince'|'accrued'|'paid'> }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = 'contract-' + row.id;
  const balanceClass = finance.balance === null ? 'unknown' : finance.balance < 0 ? 'negative' : 'positive';
  const later = () => window.alert('Будет сделано позже');
  return <article className={'contract-card agreement-card ' + (finance.balance !== null && finance.balance < 0 ? 'agreement-inactive' : finance.balance === null ? 'agreement-unknown' : 'agreement-active') + (expanded ? ' is-expanded' : '')}>
    <div className="contract-card-main">
      <div className="contract-title-line">
        <h3><button type="button" className="contract-title" aria-haspopup="dialog" onClick={() => onView(row)}>{row.name || row.number || 'Договор без номера'}</button></h3>
      </div>
      <p className="contract-template">{text(row.template)}</p>
      {expanded && <div className="contract-status-line">Статус: <span className={'contract-status-pill ' + (row.isActive ? 'active' : 'inactive')}>{row.isActive ? 'Действует' : 'Не действует'}</span></div>}
      <div className="contract-meta"><span>Номер: <strong>{text(row.number)}</strong></span><span><CalendarDays size={17}/><time>{date(row.date)}</time></span></div>
      <div className="contract-parties">
        <div><span className="contract-label">Заказчик</span><p>{text(row.customer)}</p></div>
        <div><span className="contract-label">Исполнитель</span><p>{text(row.performer)}</p></div>
        <div className="contract-period"><span className="contract-label">Период действия:</span><p><span>с</span> <time>{row.dateBeg ? date(row.dateBeg) : 'Не указан'}</time><span>по</span> <time>{row.dateEnd ? date(row.dateEnd) : 'Бессрочно'}</time></p></div>
      </div>
      {expanded && <div id={detailsId} className="contract-details">
        <dl><div><dt>ОКПО Заказчика</dt><dd>{text(row.customerOkpo)}</dd></div><div><dt>ОКПО Исполнителя</dt><dd>{text(row.performerOkpo)}</dd></div><div><dt>Тип договора</dt><dd>{row.type === 'client' ? 'Организации перевозок' : 'С экспедиторами'}</dd></div><div><dt>ИНН Заказчика</dt><dd>{text(row.customerInn)}</dd></div><div><dt>ИНН Исполнителя</dt><dd>{text(row.performerInn)}</dd></div><div><dt>Дата прекращения</dt><dd>{date(row.dateStop)}</dd></div></dl>
      </div>}
    </div>
    <aside className="contract-card-side">
      <span className={'contract-balance ' + balanceClass} tabIndex={0} aria-label={'Оперативный остаток: ' + money(finance.balance, true)}>{money(finance.balance, true)}<span className="contract-balance-hint" role="tooltip">Оперативный остаток</span></span>
      <div className="contract-debt"><span className="contract-kind-icon"><FileText size={20}/></span><span><span className="contract-label">Задолженность</span><span className={'contract-debt-value ' + balanceClass}>{finance.balance === null ? 'Не определена' : finance.balance < 0 ? finance.debtSince ? <>с <time>{date(finance.debtSince)}</time></> : 'Дата не определена' : 'Отсутствует'}</span></span></div>
      <button className="contract-expand" type="button" aria-expanded={expanded} aria-controls={detailsId} aria-label={(expanded ? 'Свернуть' : 'Подробнее о договоре') + ' ' + (row.number || row.id)} onClick={() => setExpanded(!expanded)}><ChevronDown size={22}/></button>
      {expanded && <div className="contract-movement" aria-label="Движение в текущем периоде" title="Движение в текущем периоде"><span className="contract-label">Движение в текущем периоде</span><div><span className="contract-label">Начислено:</span><strong>{money(finance.accrued)}</strong></div><div><span className="contract-label">Оплачено:</span><strong>{money(finance.paid)}</strong></div></div>}
    </aside>
    <div className="contract-actions" aria-label="Действия с договором">
      {expanded && <><button onClick={later}><Pencil size={13}/>Редактировать</button><button onClick={later}>Действие<ChevronDown size={12}/></button><button onClick={later}><Copy size={13}/>Создать копию</button><button onClick={later}><Trash2 size={13}/>Удалить</button></>}
      {!expanded && <><button className="contract-icon-action" aria-label="Редактировать договор" title="Редактировать" onClick={later}><Pencil size={14}/></button><button className="contract-icon-action" aria-label="Удалить договор" title="Удалить" onClick={later}><Trash2 size={14}/></button></>}
      <button className="contract-icon-action" aria-label="Печать договора" title="Печать" onClick={later}><Printer size={15}/></button><button className="contract-icon-action" aria-label="Открыть договор" title="Открыть" onClick={() => onView(row)}><ExternalLink size={15}/></button>
    </div>
  </article>;
}

export default function Contracts({ type }: { type: string }) {
  const [rows, setRows] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<ContractFilters>(defaultFilters);
  const [filterOpen, setFilterOpen] = useState(false);
  const [viewContract, setViewContract] = useState<Contract | null>(null);
  const activeCount = filterCount(filters);
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [statistics, setStatistics] = useState<QueryStatistics | null>(null);
  const displayStarted = useRef<number | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    displayStarted.current = performance.now();
    setLoading(true); setError(''); setRows([]); setStatistics(null);
    let queryMs: number | null = null;
    requestAgreements('/bff/agreements?type=' + encodeURIComponent(type), { signal: controller.signal }, response => {
      const timing = /(?:^|,)\s*db;dur=([\d.]+)/.exec(response.headers.get('Server-Timing') || '');
      if (timing && Number.isFinite(Number(timing[1]))) queryMs = Number(timing[1]);
    })
      .then(data => { if (!controller.signal.aborted) { setRows(data); setStatistics({ count: data.length, queryMs, displayMs: null }); } })
      .catch(error => { if (!controller.signal.aborted) { displayStarted.current = null; setError(error.message); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => { controller.abort(); displayStarted.current = null; };
  }, [type, revision]);
  useEffect(() => {
    if (loading || displayStarted.current === null) return;
    const start = displayStarted.current;
    let secondFrame = 0;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        setStatistics(current => current ? { ...current, displayMs: performance.now() - start } : null);
        displayStarted.current = null;
      });
    });
    return () => { cancelAnimationFrame(firstFrame); cancelAnimationFrame(secondFrame); };
  }, [loading, rows]);
  const applyFilters = (value: ContractFilters) => {
    setFilterOpen(false);
    if (sameFilters(filters, value)) return;
    setFilters(value);
    setPage(1);
    setRevision(current => current + 1);
  };
  const candidates = useMemo(() => filterContracts(rows.filter(row => matchesFilters(row, filters)), query, 'all', sort), [rows, query, filters, sort]);
  const candidatePage = Math.min(page, Math.max(1, Math.ceil(candidates.length / pageSize)));
  const { values: balances, loading: balancesLoading, failed: balancesFailed } = useAgreementBalanceResult(
    filters.negativeBalanceOnly ? candidates : candidates.slice((candidatePage - 1) * pageSize, candidatePage * pageSize), revision);
  const filtered = filters.negativeBalanceOnly
    ? candidates.filter(row => (balances[row.id]?.balance ?? 0) < 0)
    : candidates;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const listError = error || (filters.negativeBalanceOnly && balancesFailed ? 'Не удалось проверить сальдо договоров.' : '');
  return <div className="contracts-register contracts-cards-view">
    {viewContract && <ContractDetails contract={viewContract} onClose={() => setViewContract(null)}/>}
    {filterOpen && <ContractFilter value={filters} onClose={() => setFilterOpen(false)} onApply={applyFilters}/>}
    <div className="contracts-toolbar">
      <button type="button" className="contracts-tool-button" onClick={() => window.alert('Будет сделано позже')}><Plus size={15}/><span>Добавить</span></button>
      <button className="contracts-tool-button" disabled={loading} onClick={() => setRevision(value => value + 1)}><RefreshCw size={15} className={loading ? 'spin' : ''}/><span>Обновить</span></button>
      <label className="contracts-search"><Search size={17}/><input aria-label="Поиск договоров" placeholder="Найти…" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }}/>{query && <button type="button" className="contracts-search-clear" aria-label="Очистить поиск" title="Очистить поиск" onClick={event => { setQuery(''); setPage(1); event.currentTarget.parentElement?.querySelector('input')?.focus(); }}><Eraser size={15}/></button>}</label>
      <button className="contracts-tool-button" onClick={() => setFilterOpen(true)} aria-haspopup="dialog"><SlidersHorizontal size={15}/>Фильтр{activeCount > 0 && <span>({activeCount})</span>}</button>
      <label className="contracts-sort"><select aria-label="Сортировка договоров" value={sort} onChange={event => { setSort(event.target.value); setPage(1); }}><option value="newest">Сначала новые</option><option value="oldest">Сначала старые</option><option value="number">По номеру</option><option value="customer">По заказчику</option></select><ChevronDown size={14}/></label>
      <QueryStatisticsButton value={statistics} loading={loading} error={!!error}/>
    </div>
    {activeCount > 0 && <div className="contracts-filter-row contracts-active-filters"><span>Условий: {activeCount}</span><button onClick={() => applyFilters(emptyFilters())}>Сбросить фильтр</button></div>}
    {loading ? <div className="empty" role="status"><LoaderCircle className="spin" size={24}/><p>Загружаем договоры…</p></div>
      : listError ? <div className="empty" role="alert"><p>{listError}</p><button className="secondary" onClick={() => setRevision(value => value + 1)}>Повторить</button></div>
      : filters.negativeBalanceOnly && balancesLoading ? <div className="empty" role="status"><LoaderCircle className="spin" size={24}/><p>Проверяем сальдо договоров…</p></div>
      : !filtered.length ? <div className="empty"><h3>Договоры не найдены</h3><p>{query || activeCount > 0 ? 'Измените условия поиска или статус.' : 'Для выбранного типа договоров записей нет.'}</p></div>
      : <><div className="contract-card-list">{visible.map(row => <ContractCard key={row.id} row={row} finance={balances[row.id]} onView={setViewContract}/>)}</div>
      <div className="contracts-pagination"><span>Показано {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filtered.length)} из {filtered.length.toLocaleString('ru-RU')}</span>
        <div><button aria-label="Предыдущая страница" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={17}/></button><span>{currentPage} / {pages}</span><button aria-label="Следующая страница" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}><ChevronRight size={17}/></button></div>
      </div></>}
  </div>;
}
