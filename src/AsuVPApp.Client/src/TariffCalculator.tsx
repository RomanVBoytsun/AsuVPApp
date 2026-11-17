import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Eraser, LoaderCircle, Plus, RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react';
import { request } from './api';
import QueryStatisticsButton, { type QueryStatistics } from './QueryStatistics';
import './contracts.css';
import './contract-details.css';
import './tariff-calculator.css';

type Agreement = { agreementId: string; agreementNumber?: string | null; agreementDate?: string | null; agreementName?: string | null };
type Calculation = { id: string; date: string | null; createdOn: string; stationFrom: string | null; stationTo: string | null;
  countryFrom: string | null; countryTo: string | null; carKind: string | null; freight: string | null;
  groupType: string | null; transferType: string | null; weight: number; distance: number; amount: number;
  note: string | null; status: number | null; matrixNumber: string | null; agreements?: Agreement[] };
type Page = { items: Calculation[]; totalCount: number; page: number; pageSize: number };
type Period = { from: string; to: string; stationFrom: string; stationTo: string; agreement: string; agreementStatus: string };
const emptyPeriod: Period = { from: '', to: '', stationFrom: '', stationTo: '', agreement: '', agreementStatus: 'all' };
const money = (n: number) => n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₽';
const date = (s: string | null) => s ? new Date(s).toLocaleDateString('ru-RU') : 'Не указана';
const route = (row: Calculation) => `${row.stationFrom || 'Станция не указана'} → ${row.stationTo || 'Станция не указана'}`;
function Field({ name, children }: { name: string; children: ReactNode }) {
  return <div className="tariff-field"><span>{name}</span><strong>{children || '—'}</strong></div>;
}
function Agreements({ row }: { row: Calculation }) {
  const agreements = row.agreements || [];
  return <div className="tariff-agreements">
    {!agreements.length ? <p>Договор не указан</p> : agreements.map(agreement => <div key={agreement.agreementId}>
      <p>{agreement.agreementName || agreement.agreementNumber || 'Договор без наименования'}</p>
    </div>)}
  </div>;
}

export default function TariffCalculator({ companyId }: { companyId?: string } = {}) {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('newest');
  const [period, setPeriod] = useState<Period>(emptyPeriod);
  const [filterOpen, setFilterOpen] = useState(false);
  const [selected, setSelected] = useState<Calculation | null>(null);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<Page | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statistics, setStatistics] = useState<QueryStatistics | null>(null);
  const started = useRef<number | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => { setSearch(query.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    const controller = new AbortController();
    started.current = performance.now(); setLoading(true); setError(''); setStatistics(null);
    const params = new URLSearchParams({ page: String(page), pageSize: '20', search, sort });
    if (companyId) params.set('companyId', companyId);
    if (period.from) params.set('from', period.from);
    if (period.to) params.set('to', period.to);
    if (period.stationFrom) params.set('stationFrom', period.stationFrom);
    if (period.stationTo) params.set('stationTo', period.stationTo);
    if (period.agreement) params.set('agreement', period.agreement);
    if (period.agreementStatus !== 'all') params.set('agreementStatus', period.agreementStatus);
    let queryMs: number | null = null;
    request<Page>('/bff/precalculations?' + params, { signal: controller.signal }, response => {
      const match = /(?:^|,)\s*db;dur=([\d.]+)/.exec(response.headers.get('Server-Timing') || '');
      if (match) queryMs = Number(match[1]);
    }).then(result => {
      if (!controller.signal.aborted) {
        const lastPage = Math.max(1, Math.ceil(result.totalCount / result.pageSize));
        if (page > lastPage) { setPage(lastPage); return; }
        setData(result); setStatistics({ count: result.items.length, queryMs, displayMs: null });
      }
    }).catch(reason => { if (!controller.signal.aborted) { setError(reason.message); started.current = null; } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => { controller.abort(); started.current = null; };
  }, [page, search, sort, period, revision, companyId]);
  useEffect(() => {
    if (loading || started.current === null) return;
    const start = started.current;
    let second = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => {
      setStatistics(current => current ? { ...current, displayMs: performance.now() - start } : null);
      started.current = null;
    }); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, [loading, data]);
  const apply = (value: Period) => {
    setFilterOpen(false);
    const normalized = { ...value, stationFrom: value.stationFrom.trim(), stationTo: value.stationTo.trim(), agreement: value.agreementStatus === 'without' ? '' : value.agreement.trim() };
    if (Object.keys(normalized).every(key => normalized[key as keyof Period] === period[key as keyof Period])) return;
    setPeriod(normalized); setPage(1);
  };
  const pages = Math.max(1, Math.ceil((data?.totalCount || 0) / 20));
  const activeCount = Object.entries(period).filter(([key, value]) => key === 'agreementStatus' ? value !== 'all' : !!value).length;
  return <section className={companyId ? 'cp-contracts cp-rate-requests' : 'card contract-section'}><div className={'contracts-register tariff-register' + (companyId ? '' : ' contracts-cards-view')}>
    <div className="contracts-toolbar">
      <button type="button" className="contracts-tool-button" onClick={() => window.alert('Будет сделано позже')}><Plus size={15}/><span>Добавить</span></button>
      <button className="contracts-tool-button" disabled={loading} onClick={() => setRevision(n => n + 1)}><RefreshCw size={15} className={loading ? 'spin' : ''}/><span>Обновить</span></button>
      <label className="contracts-search"><Search size={17}/><input aria-label="Поиск расчётов" placeholder="Найти маршрут, груз, примечание…" maxLength={200} value={query} onChange={e => setQuery(e.target.value)}/>{query && <button className="contracts-search-clear" aria-label="Очистить поиск" title="Очистить поиск" onClick={e => { setQuery(''); e.currentTarget.parentElement?.querySelector('input')?.focus(); }}><Eraser size={15}/></button>}</label>
      <button className="contracts-tool-button" onClick={() => setFilterOpen(true)} aria-haspopup="dialog"><SlidersHorizontal size={15}/>Фильтр{activeCount > 0 && <span>({activeCount})</span>}</button>
      <label className="contracts-sort"><select aria-label="Сортировка расчётов" value={sort} onChange={e => { setSort(e.target.value); setPage(1); }}><option value="newest">Сначала новые</option><option value="oldest">Сначала старые</option><option value="amountDesc">Сумма по убыванию</option><option value="amountAsc">Сумма по возрастанию</option></select><ChevronDown size={14}/></label>
      <QueryStatisticsButton value={statistics} loading={loading} error={!!error}/>
    </div>
    {activeCount > 0 && <div className="contracts-filter-row contracts-active-filters"><span>{[
      (period.from || period.to) ? `Дата расчёта: ${period.from ? 'с ' + date(period.from) : ''} ${period.to ? 'по ' + date(period.to) : ''}` : '',
      period.stationFrom ? 'Отправление: ' + period.stationFrom : '', period.stationTo ? 'Назначение: ' + period.stationTo : '',
      period.agreement ? 'Договор: ' + period.agreement : '', period.agreementStatus === 'without' ? 'Без договора' : period.agreementStatus === 'with' ? 'С договором' : '',
    ].filter(Boolean).join(' · ')}</span><button onClick={() => apply(emptyPeriod)}>Сбросить фильтр</button></div>}
    {loading ? <div className="empty" role="status"><LoaderCircle className="spin" size={24}/><p>Загружаем расчёты…</p></div>
      : error ? <div className="empty" role="alert"><p>{error}</p><button className="secondary" onClick={() => setRevision(n => n + 1)}>Повторить</button></div>
      : !data?.items.length ? <div className="empty"><h3>Расчёты не найдены</h3><p>Измените условия поиска или период.</p></div>
      : <><div className="contract-card-list">{data.items.map(row => <CalculationCard key={row.id} row={row} onView={() => setSelected(row)}/>)}</div>
        <div className="contracts-pagination"><span>Показано {(page - 1) * 20 + 1}–{(page - 1) * 20 + data.items.length} из {data.totalCount.toLocaleString('ru-RU')}</span><div>
          <button aria-label="Предыдущая страница" disabled={page === 1} onClick={() => setPage(n => n - 1)}><ChevronLeft size={17}/></button><span>{page} / {pages}</span>
          <button aria-label="Следующая страница" disabled={page === pages} onClick={() => setPage(n => n + 1)}><ChevronRight size={17}/></button></div></div></>}
    {filterOpen && <PeriodFilter value={period} onApply={apply} onClose={() => setFilterOpen(false)}/>}
    {selected && <CalculationDetails row={selected} onClose={() => setSelected(null)}/>}
  </div></section>;
}

function CalculationCard({ row, onView }: { row: Calculation; onView: () => void }) {
  const [expanded, setExpanded] = useState(false);
  return <article className="tariff-card">
    <div className="tariff-card-heading"><div><button className="tariff-title" onClick={onView}>{route(row)}</button><p className="tariff-subtitle">{row.freight || 'Груз не указан'}</p></div><strong className="tariff-amount">{money(row.amount)}</strong>
      <button className="tariff-expand" aria-label={expanded ? 'Свернуть расчёт' : 'Развернуть расчёт'} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? <ChevronUp size={20}/> : <ChevronDown size={20}/>}</button></div>
    <Agreements row={row}/>
    <div className="tariff-fields"><Field name="Дата расчёта"><span className="tariff-date"><CalendarDays size={16}/>{date(row.date)}</span></Field><Field name="Тип вагона">{row.carKind}</Field><Field name="Расчётный вес">{row.weight.toLocaleString('ru-RU', { maximumFractionDigits: 3 })} т</Field><Field name="Расстояние">{row.distance.toLocaleString('ru-RU')} км</Field></div>
    {expanded && <div className="tariff-extra"><ExtraFields row={row} showMatrix={false}/></div>}
  </article>;
}
function ExtraFields({ row, showMatrix = true }: { row: Calculation; showMatrix?: boolean }) {
  return <><div className="tariff-fields"><Field name="Страна отправления">{row.countryFrom}</Field><Field name="Страна назначения">{row.countryTo}</Field><Field name="Тип отправки">{row.groupType}</Field><Field name="Вид сообщения">{row.transferType}</Field>{showMatrix && <Field name="Тарифная матрица">{row.matrixNumber}</Field>}<Field name="Код статуса расчёта">{row.status == null ? 'Не указан' : String(row.status)}</Field><Field name="Создан">{date(row.createdOn)}</Field></div><Field name="Примечание">{row.note}</Field></>;
}
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current!; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} className="contract-view-dialog tariff-dialog" aria-label={title} onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose(); } }}><header className="cv-header"><h2>{title}</h2><button className="cv-icon-button" aria-label="Закрыть" onClick={onClose}><X size={20}/></button></header><div className="cv-content">{children}</div></dialog>;
}
function CalculationDetails({ row, onClose }: { row: Calculation; onClose: () => void }) {
  return <Modal title="Просмотр расчёта" onClose={onClose}><div className="cv-summary"><h3>{route(row)}</h3><p>{row.freight || 'Груз не указан'}</p><strong className="tariff-amount">{money(row.amount)}</strong></div><Agreements row={row}/><div className="tariff-fields"><Field name="Дата расчёта">{date(row.date)}</Field><Field name="Тип вагона">{row.carKind}</Field><Field name="Расчётный вес">{row.weight.toLocaleString('ru-RU')} т</Field><Field name="Расстояние">{row.distance.toLocaleString('ru-RU')} км</Field></div><ExtraFields row={row}/></Modal>;
}
function PeriodFilter({ value, onApply, onClose }: { value: Period; onApply: (v: Period) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(value);
  const invalid = !!(draft.from && draft.to && draft.from > draft.to);
  return <Modal title="Фильтр расчётов" onClose={onClose}><form onSubmit={e => { e.preventDefault(); if (!invalid) onApply(draft); }}><div className="tariff-period tariff-agreement-filter"><label>Наличие договора<select aria-label="Наличие договора" value={draft.agreementStatus} onChange={e => setDraft({ ...draft, agreementStatus: e.target.value, agreement: e.target.value === 'without' ? '' : draft.agreement })}><option value="all">Все расчёты</option><option value="with">С договором</option><option value="without">Без договора</option></select></label><label>Договор<input type="text" maxLength={200} placeholder="Наименование или номер договора" disabled={draft.agreementStatus === 'without'} value={draft.agreement} onChange={e => setDraft({ ...draft, agreement: e.target.value })}/></label></div><div className="tariff-period tariff-stations"><label>Станция отправления<input type="text" maxLength={200} placeholder="Название или часть названия" value={draft.stationFrom} onChange={e => setDraft({ ...draft, stationFrom: e.target.value })}/></label><label>Станция назначения<input type="text" maxLength={200} placeholder="Название или часть названия" value={draft.stationTo} onChange={e => setDraft({ ...draft, stationTo: e.target.value })}/></label></div><p>Дата расчёта</p><div className="tariff-period"><label>С<input type="date" aria-label="Дата расчёта с" value={draft.from} onChange={e => setDraft({ ...draft, from: e.target.value })}/></label><label>По<input type="date" aria-label="Дата расчёта по" value={draft.to} onChange={e => setDraft({ ...draft, to: e.target.value })}/></label></div>{invalid && <p role="alert">Дата «По» должна быть не раньше даты «С».</p>}<footer className="tariff-filter-actions"><button type="button" className="contracts-tool-button" onClick={() => setDraft(emptyPeriod)}>Сбросить всё</button><button type="button" className="contracts-tool-button" onClick={onClose}>Отмена</button><button className="primary" type="submit" disabled={invalid}>Применить</button></footer></form></Modal>;
}
