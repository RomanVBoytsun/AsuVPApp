import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { CircleHelp, Wallet } from 'lucide-react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Eraser, LoaderCircle, Plus, RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react';
import { ApiError, request, type Session } from './api';
import { operationalCreditLimit } from './contract-finance';
import type { AgreementFinance } from './use-agreement-balances';
import type { RateNotice } from './HeaderTools';
import AgreementLookup, { type AgreementSelection } from './AgreementLookup';
import CountryLookup from './CountryLookup';
import StationLookup, { type StationSelection } from './StationLookup';
import EtsngLookup, { type EtsngSelection } from './EtsngLookup';
import GngLookup, { type GngSelection } from './GngLookup';
import { CarKindLookup, ShipmentTypeLookup, loadDefaultCarKind, type CarKindSelection } from './TransportLookups';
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
const rateRequestAgreementTypes = ['client'] as const;
const moscowDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' });
const displayRequestDate = (iso: string) => iso.split('-').reverse().join('.');
function parseRequestDate(value: string) {
  if (!/^\d{2}\.\d{2}\.\d{4}$/.test(value)) return null;
  const iso = value.split('.').reverse().join('-');
  const parsed = new Date(iso + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso ? iso : null;
}
const requiredCalculationFields = [
  'stationFrom', 'countryFrom', 'stationTo', 'countryTo', 'etsng', 'carKind', 'shipmentType', 'weight', 'wagonCount',
] as const;
type ApprovalStatus = 'Не согласована' | 'На согласовании' | 'Согласована' | 'Отклонена' | 'На утверждении' | 'Утверждена';
type Decision = 'approve' | 'reject' | 'recall';
type ParticipantStatus = 'pending' | 'approved' | 'rejected';
export type ReviewStatus = ParticipantStatus | 'awaiting-approval' | 'authorized';
type ReviewRole = 'reviewer' | 'approver';
const statusText: Record<ReviewStatus, ApprovalStatus> = {
  pending: 'На согласовании', approved: 'Согласована', rejected: 'Отклонена',
  'awaiting-approval': 'На утверждении', authorized: 'Утверждена',
};
const statusStyle: Record<ApprovalStatus, string> = {
  'Не согласована': 'unsubmitted', 'На согласовании': 'pending', 'Согласована': 'approved',
  'Отклонена': 'rejected', 'На утверждении': 'awaiting', 'Утверждена': 'authorized',
};
const participantText = (status: ParticipantStatus, role: ReviewRole | null) =>
  role === 'approver' && status !== 'rejected' ? statusText[status === 'pending' ? 'awaiting-approval' : 'authorized'] : statusText[status];
type Review = {
  card: RateRequestDraft; status: ReviewStatus; myStatus: ParticipantStatus | null; myRole: ReviewRole | null;
  participants: { user: { id: string; name: string }; role: ReviewRole; status: ParticipantStatus; sentAt?: string; statusChangedAt?: string }[];
};
const approvalDate = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', dateStyle: 'short', timeStyle: 'short' });
export const RateRequestSession = createContext<Session | null>(null);
const approvalEndpoint = '/bff/rate-approvals/';
type RateRequestDraft = {
  id: string;
  companyId?: string;
  agreement: AgreementSelection | null; calculationDate: string;
  countryFrom: string; stationFrom: StationSelection | null;
  countryTo: string; stationTo: StationSelection | null; etsng: EtsngSelection | null; gng: GngSelection | null;
  carKind: CarKindSelection | null; shipmentType: string; weight: string; wagonCount: string; extraWagonDays: string;
  calculation: { number: number; baseTariff: number; approvalStatus: ApprovalStatus; sivKopecks?: number; tripDays?: number } | null;
  discountPercent: string;
  directPortTransfer: boolean; contractorPaysLoadedTrip: boolean; contractorPaysEmptyTrip: boolean;
};
type RatePreview = { number?: number; stationFrom?: string; stationTo?: string; tariff?: string; cost?: string;
  parameters?: Partial<Omit<RateRequestDraft, 'id' | 'companyId' | 'calculation' | 'discountPercent'>>;
};

function previewDraft(id: string, preview: RatePreview): RateRequestDraft {
  const parameters = preview.parameters;
  const digits = (value?: string) => value && /^[0-9]+$/.test(value) ? value : '';
  return { ...newRateRequestDraft(), ...parameters, id,
    calculationDate: parameters?.calculationDate ?? '',
    weight: digits(parameters?.weight), wagonCount: digits(parameters?.wagonCount),
    shipmentType: parameters?.shipmentType ?? '',
  };
}
type RegisterEntry = { id: string; status: ReviewStatus | 'unsubmitted' } & (
  { card: RateRequestDraft; preview?: never } | { preview: RatePreview; card?: never }
);
const newRateRequestDraft = (): RateRequestDraft => ({
  id: crypto.randomUUID(),
  agreement: null, calculationDate: moscowDate.format(new Date()),
  countryFrom: '', stationFrom: null,
  countryTo: '', stationTo: null, etsng: null, gng: null,
  carKind: null, shipmentType: 'Повагонная', weight: '', wagonCount: '', extraWagonDays: '',
  calculation: null, discountPercent: '0,0',
  directPortTransfer: false, contractorPaysLoadedTrip: true, contractorPaysEmptyTrip: true,
});
type RequestRegister = { unsent?: RateRequestDraft; rows: Map<string, RateRequestDraft> };
type StoredRequestRegister = { unsent?: RateRequestDraft; rows: RateRequestDraft[] };
const requestRegisters = new Map<string, RequestRegister>();
const registerStoragePrefix = 'asuvp.rate-requests.v1:';
const registerStorageKey = (key: string) => registerStoragePrefix + key;
const registerGenerationKey = 'asuvp.rate-requests.generation';
let currentRegisterGeneration: string | undefined;

function syncRegisterGeneration(generation: string) {
  let previous = currentRegisterGeneration;
  try { previous ??= sessionStorage.getItem(registerGenerationKey) ?? undefined; }
  catch { /* The in-memory marker still tracks API restarts. */ }
  currentRegisterGeneration = generation;
  if (previous === generation) return false;
  for (const register of requestRegisters.values()) {
    register.rows.clear();
    register.unsent = undefined;
  }
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index--) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(registerStoragePrefix)) sessionStorage.removeItem(key);
    }
    sessionStorage.setItem(registerGenerationKey, generation);
  } catch { /* The open registers were already cleared. */ }
  return true;
}

function loadRegister(key: string): RequestRegister {
  const cached = requestRegisters.get(key);
  if (cached) return cached;
  const register: RequestRegister = { rows: new Map() };
  try {
    const stored = sessionStorage.getItem(registerStorageKey(key));
    if (stored) {
      const data = JSON.parse(stored) as StoredRequestRegister;
      register.rows = new Map(data.rows.map(card => [card.id, card]));
      register.unsent = data.unsent;
    }
  } catch {
    // In-memory drafts still work when browser storage is unavailable.
  }
  requestRegisters.set(key, register);
  return register;
}

function storeRegister(key: string, register: RequestRegister) {
  try {
    const data: StoredRequestRegister = { unsent: register.unsent, rows: [...register.rows.values()] };
    sessionStorage.setItem(registerStorageKey(key), JSON.stringify(data));
  } catch {
    // Keep the current page's in-memory copy if the tab cannot write to storage.
  }
}
const emptyPeriod: Period = { from: '', to: '', stationFrom: '', stationTo: '', agreement: '', agreementStatus: 'all' };
const money = (n: number) => n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₽';
const moneyFromKopecks = (n: bigint) => {
  const absolute = n < 0n ? -n : n;
  return `${n < 0n ? '−' : ''}${(absolute / 100n).toLocaleString('ru-RU')},${(absolute % 100n).toString().padStart(2, '0')} ₽`;
};
function discountTenths(percent: string) {
  const [whole, fraction] = percent.split(',');
  return BigInt(whole || '0') * 10n + BigInt(fraction || '0');
}
const displayDiscount = (tenths: bigint) => `${tenths / 10n},${tenths % 10n}`;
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

function registerRow(value: RateRequestDraft): Calculation {
  const tariff = BigInt(value.calculation?.baseTariff ?? 0) * 100n;
  const amount = (tariff - (tariff * discountTenths(value.discountPercent) + 500n) / 1000n) * BigInt(value.weight || '0');
  return {
    id: value.id, date: value.calculationDate, createdOn: value.calculationDate,
    stationFrom: value.stationFrom?.name ?? null, stationTo: value.stationTo?.name ?? null,
    countryFrom: value.countryFrom, countryTo: value.countryTo, carKind: value.carKind?.name ?? null,
    freight: value.etsng?.name ?? null, groupType: value.shipmentType, transferType: null,
    weight: Number(value.weight), distance: 0, amount: Number(amount) / 100,
    note: null, status: null, matrixNumber: null,
    agreements: value.agreement ? [{ agreementId: value.agreement.id, agreementName: value.agreement.name ?? value.agreement.number }] : [],
  };
}

const noRateNotices: RateNotice[] = [];

export default function TariffCalculator({ companyId, canCalculate = true, rateNotices = noRateNotices }: {
  companyId?: string; canCalculate?: boolean; rateNotices?: RateNotice[];
} = {}) {
  const session = useContext(RateRequestSession);
  const navigate = useNavigate();
  const registerKey = (session?.userId ?? '') + '/' + (companyId ?? '');
  const [register] = useState(() => loadRegister(registerKey));
  const [, refreshRegister] = useState(0);
  const [reviewStatuses, setReviewStatuses] = useState<Record<string, ReviewStatus>>({});
  const hasSentRequests = [...register.rows.values()].some(value => value.calculation && value.calculation.approvalStatus !== 'Не согласована');
  useEffect(() => {
    if (!hasSentRequests) return;
    const controller = new AbortController();
    const refresh = () => void request<{ id: string; status: ReviewStatus }[]>(approvalEndpoint + 'statuses', { signal: controller.signal })
      .then(items => setReviewStatuses(Object.fromEntries(items.map(item => [item.id, item.status])))).catch(() => {});
    refresh();
    const interval = setInterval(refresh, 5000);
    return () => { controller.abort(); clearInterval(interval); };
  }, [hasSentRequests]);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('newest');
  const [period, setPeriod] = useState<Period>(emptyPeriod);
  const [filterOpen, setFilterOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestDraft, setRequestDraft] = useState(newRateRequestDraft);
  const [draftSaved, setDraftSaved] = useState(false);
  const [selected, setSelected] = useState<Calculation | null>(null);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [sharedRegister, setSharedRegister] = useState<RegisterEntry[]>([]);
  const [registerReady, setRegisterReady] = useState(false);
  const [selectedPreview, setSelectedPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!canCalculate) return;
    const controller = new AbortController();
    const path = approvalEndpoint + 'register' + (companyId ? '?companyId=' + encodeURIComponent(companyId) : '');
    const load = () => void request<{ generation: string; rows: RegisterEntry[] }>(path, { signal: controller.signal }).then(({ generation, rows }) => {
      if (controller.signal.aborted || !generation || !Array.isArray(rows)) return;
      if (syncRegisterGeneration(generation)) {
        setRequestOpen(false);
        setSelectedPreview(null);
        setDraftSaved(false);
        setReviewStatuses({});
      }
      setSharedRegister(rows);
      setRegisterReady(true);
    }).catch(() => {});
    load();
    const timer = setInterval(load, 5000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [canCalculate, companyId, revision]);
  const assignedCache = useRef(new Map<string, RateRequestDraft>());
  const [assignedCards, setAssignedCards] = useState<Record<string, RateRequestDraft>>({});
  const [assignedError, setAssignedError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const cache = assignedCache.current;
    const keyOf = (notice: RateNotice) => notice.id + '/' + notice.createdAt;
    const keys = new Set(rateNotices.map(keyOf));
    for (const key of cache.keys()) {
      if (!keys.has(key)) cache.delete(key);
    }
    const load = async () => {
      const result = await Promise.allSettled(rateNotices.map(async notice => {
        const key = keyOf(notice);
        const card = cache.get(key) ??
          (await request<Review>(approvalEndpoint + encodeURIComponent(notice.id), { signal: controller.signal })).card;
        if (!controller.signal.aborted) cache.set(key, card);
        return [key, card] as const;
      }));
      if (controller.signal.aborted) return;
      setAssignedCards(Object.fromEntries(result.flatMap(item => item.status === 'fulfilled' ? [item.value] : [])));
      setAssignedError(result.some(item => item.status === 'rejected'));
    };
    void load();
    return () => controller.abort();
  }, [rateNotices, revision]);
  const [data, setData] = useState<Page | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statistics, setStatistics] = useState<QueryStatistics | null>(null);
  const openRequest = (value: RateRequestDraft) => {
    setRequestDraft(value);
    setRequestOpen(true);
  };
  const remember = (value: RateRequestDraft) => {
    register.rows.set(value.id, value);
    if (register.unsent?.id === value.id) register.unsent = undefined;
    refreshRegister(n => n + 1);
    storeRegister(registerKey, register);
  };
  const started = useRef<number | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => { setSearch(query.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    if (!canCalculate) return;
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
  }, [page, search, sort, period, revision, companyId, canCalculate]);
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
  const ownRows = new Map(registerReady ? register.rows : undefined);
  for (const entry of sharedRegister) if (entry.card && !ownRows.has(entry.id)) {
    const card = entry.card;
    ownRows.set(entry.id, card.calculation ? { ...card, calculation: { ...card.calculation,
      approvalStatus: entry.status === 'unsubmitted' ? 'Не согласована' : statusText[entry.status],
    } } : card);
  }
  const sharedPreviews = sharedRegister.filter(entry => entry.preview && !rateNotices.some(notice => notice.id === entry.id));
  const preview = sharedPreviews.find(entry => entry.id === selectedPreview)?.preview;
  return <section className={companyId ? 'cp-contracts cp-rate-requests' : 'card contract-section'}><div className={'contracts-register tariff-register' + (companyId ? '' : ' contracts-cards-view')}>
    {canCalculate && <div className="contracts-toolbar">
      <button type="button" className="contracts-tool-button" aria-haspopup="dialog" disabled={!registerReady} onClick={() => openRequest(register.unsent ?? newRateRequestDraft())}><Plus size={15}/><span>Добавить</span></button>
      <button className="contracts-tool-button" disabled={loading} onClick={() => setRevision(n => n + 1)}><RefreshCw size={15} className={loading ? 'spin' : ''}/><span>Обновить</span></button>
      <label className="contracts-search"><Search size={17}/><input aria-label="Поиск расчётов" placeholder="Найти маршрут, груз, примечание…" maxLength={200} value={query} onChange={e => setQuery(e.target.value)}/>{query && <button className="contracts-search-clear" aria-label="Очистить поиск" title="Очистить поиск" onClick={e => { setQuery(''); e.currentTarget.parentElement?.querySelector('input')?.focus(); }}><Eraser size={15}/></button>}</label>
      <button className="contracts-tool-button" onClick={() => setFilterOpen(true)} aria-haspopup="dialog"><SlidersHorizontal size={15}/>Фильтр{activeCount > 0 && <span>({activeCount})</span>}</button>
      <label className="contracts-sort"><select aria-label="Сортировка расчётов" value={sort} onChange={e => { setSort(e.target.value); setPage(1); }}><option value="newest">Сначала новые</option><option value="oldest">Сначала старые</option><option value="amountDesc">Сумма по убыванию</option><option value="amountAsc">Сумма по возрастанию</option></select><ChevronDown size={14}/></label>
      <QueryStatisticsButton value={statistics} loading={loading} error={!!error}/>
    </div>}
    {rateNotices.length > 0 && <section className="assigned-rate-requests" aria-label="Назначенные расчёты">
      <h3>Назначенные расчёты</h3>
      {assignedError && <p role="alert">Часть расчётов не загрузилась. <button className="secondary" onClick={() => setRevision(n => n + 1)}>Повторить</button></p>}
      {!assignedError && !Object.keys(assignedCards).length && <p role="status">Загрузка назначенных расчётов…</p>}
      <div className="contract-card-list">{rateNotices.map(notice => {
        const card = assignedCards[notice.id + '/' + notice.createdAt];
        return card && <CalculationCard key={notice.id} row={registerRow(card)}
          onView={() => void navigate('/rate-review/' + notice.id)}
          requestInfo={{ number: card.calculation?.number,
            status: notice.calculationStatus ? statusText[notice.calculationStatus] : statusText.pending,
            personalStatus: participantText(notice.status, notice.role),
          }}/>;
      })}</div>
    </section>}
    {draftSaved && <p className="tariff-draft-status" role="status">Черновик сохранён.</p>}
    {canCalculate && ownRows.size > 0 && <div className="contract-card-list">
      {[...ownRows.values()].reverse().map(value => {
        const fallback = value.calculation?.approvalStatus ?? 'Не согласована';
        const status = fallback !== 'Не согласована' && reviewStatuses[value.id] ? statusText[reviewStatuses[value.id]] : fallback;
        return <CalculationCard key={value.id} row={registerRow(value)} onView={() => openRequest(value)}
          requestInfo={{ number: value.calculation?.number, status }}/>;
      })}
    </div>}
    {canCalculate && sharedPreviews.length > 0 && <div className="contract-card-list">
      {sharedPreviews.map(({ id, preview, status }) => preview && <CalculationCard key={id}
        row={{ ...registerRow(previewDraft(id, preview)), amount: Number(preview.cost ?? 0) / 100 }}
        onView={() => setSelectedPreview(id)}
        requestInfo={{ number: preview.number, status: status === 'unsubmitted' ? 'Не согласована' : statusText[status] }}/>)}
    </div>}
    {activeCount > 0 && <div className="contracts-filter-row contracts-active-filters"><span>{[
      (period.from || period.to) ? `Дата расчёта: ${period.from ? 'с ' + date(period.from) : ''} ${period.to ? 'по ' + date(period.to) : ''}` : '',
      period.stationFrom ? 'Отправление: ' + period.stationFrom : '', period.stationTo ? 'Назначение: ' + period.stationTo : '',
      period.agreement ? 'Договор: ' + period.agreement : '', period.agreementStatus === 'without' ? 'Без договора' : period.agreementStatus === 'with' ? 'С договором' : '',
    ].filter(Boolean).join(' · ')}</span><button onClick={() => apply(emptyPeriod)}>Сбросить фильтр</button></div>}
    {canCalculate && (loading ? <div className="empty" role="status"><LoaderCircle className="spin" size={24}/><p>Загружаем расчёты…</p></div>
      : error ? <div className="empty" role="alert"><p>{error}</p><button className="secondary" onClick={() => setRevision(n => n + 1)}>Повторить</button></div>
      : !data?.items.length ? ownRows.size === 0 && !rateNotices.length && !sharedPreviews.length && <div className="empty"><h3>Расчёты не найдены</h3><p>Измените условия поиска или период.</p></div>
      : <><div className="contract-card-list">{data.items.map(row => <CalculationCard key={row.id} row={row} onView={() => setSelected(row)}/>)}</div>
        <div className="contracts-pagination"><span>Показано {(page - 1) * 20 + 1}–{(page - 1) * 20 + data.items.length} из {data.totalCount.toLocaleString('ru-RU')}</span><div>
          <button aria-label="Предыдущая страница" disabled={page === 1} onClick={() => setPage(n => n - 1)}><ChevronLeft size={17}/></button><span>{page} / {pages}</span>
          <button aria-label="Следующая страница" disabled={page === pages} onClick={() => setPage(n => n + 1)}><ChevronRight size={17}/></button></div></div></>)}
    {filterOpen && <PeriodFilter value={period} onApply={apply} onClose={() => setFilterOpen(false)}/>}
    {selected && <CalculationDetails row={selected} onClose={() => setSelected(null)}/>}
    {canCalculate && preview && selectedPreview && <RateRequestForm key={selectedPreview}
      value={previewDraft(selectedPreview, preview)} publicPreview={preview} onClose={() => setSelectedPreview(null)}/>}
    {requestOpen && <RateRequestForm key={requestDraft.id} value={requestDraft} companyId={companyId} onClose={() => setRequestOpen(false)}
      onCalculate={remember} onApprovalChange={remember} onSave={value => {
      remember(value);
      setDraftSaved(true);
      setRequestOpen(false);
    }}/>}
  </div></section>;
}

function CalculationCard({ row, onView, requestInfo }: {
  row: Calculation; onView: () => void; requestInfo?: { number?: number; status: ApprovalStatus; personalStatus?: ApprovalStatus };
}) {
  const [expanded, setExpanded] = useState(false);
  return <article className="tariff-card">
    <div className="tariff-card-heading"><div><div className="tariff-title-line"><button className="tariff-title" onClick={onView}>{route(row)}{requestInfo?.number && ` «Расчет № ${requestInfo.number}»`}</button>
      {requestInfo && <span className={'contract-status-pill rate-status-' + statusStyle[requestInfo.status]}>{requestInfo.status}</span>}
      {requestInfo?.personalStatus && <span className="tariff-subtitle">Ваш статус — {requestInfo.personalStatus}</span>}
    </div><p className="tariff-subtitle">{row.freight || 'Груз не указан'}</p></div><strong className="tariff-amount">{money(row.amount)}</strong>
      <button className="tariff-expand" aria-label={expanded ? 'Свернуть расчёт' : 'Развернуть расчёт'} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? <ChevronUp size={20}/> : <ChevronDown size={20}/>}</button></div>
    <Agreements row={row}/>
    <div className="tariff-fields"><Field name="Дата расчёта"><span className="tariff-date"><CalendarDays size={16}/>{date(row.date)}</span></Field><Field name="Тип вагона">{row.carKind}</Field><Field name="Расчётный вес">{row.weight.toLocaleString('ru-RU', { maximumFractionDigits: 3 })} т</Field><Field name="Расстояние">{requestInfo ? '—' : row.distance.toLocaleString('ru-RU') + ' км'}</Field></div>
    {expanded && <div className="tariff-extra"><ExtraFields row={row} showMatrix={false}/></div>}
  </article>;
}
function ExtraFields({ row, showMatrix = true }: { row: Calculation; showMatrix?: boolean }) {
  return <><div className="tariff-fields"><Field name="Страна отправления">{row.countryFrom}</Field><Field name="Страна назначения">{row.countryTo}</Field><Field name="Тип отправки">{row.groupType}</Field><Field name="Вид сообщения">{row.transferType}</Field>{showMatrix && <Field name="Тарифная матрица">{row.matrixNumber}</Field>}<Field name="Код статуса расчёта">{row.status == null ? 'Не указан' : String(row.status)}</Field><Field name="Создан">{date(row.createdOn)}</Field></div><Field name="Примечание">{row.note}</Field></>;
}
function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current!; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} className={'contract-view-dialog tariff-dialog' + (wide ? ' tariff-request-dialog' : '')} aria-label={title} onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }} onClick={e => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose(); } }}><header className="cv-header"><h2>{title}</h2><button type="button" className="cv-icon-button" aria-label="Закрыть" onClick={onClose}><X size={20}/></button></header><div className="cv-content">{children}</div></dialog>;
}

type RateHelpRole = 'author' | 'reviewer' | 'approver' | 'viewer';

function RateHelpButton({ role }: { role: RateHelpRole }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="icon-button request-help-button" aria-label="Справка по расчёту"
      title="Справка по расчёту" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
      <CircleHelp size={19} aria-hidden="true"/>
    </button>
    {open && <RateHelp role={role} onClose={() => setOpen(false)}/>}
  </>;
}

function RateHelp({ role, onClose }: { role: RateHelpRole; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  const rows = role === 'author' ? [
    ['Рассчитать', 'Заполните обязательные параметры. Расчёт добавится в реестр.', 'Не согласована'],
    ['Пересчитать', 'Доступна после расчёта, кроме статуса «Утверждена». Для отправленного расчёта подтвердите отзыв.', 'Не согласована'],
    ['Согласовать скидку', 'Доступна при статусе «Не согласована» и скидке больше нуля. Отправляет уведомления участникам текущего этапа.', 'На согласовании или следующий этап, если согласование уже завершено'],
    ['Сформировать КП', 'Видна при статусах «Согласована» и «Утверждена». После утверждения скачивает КП в формате .txt.', 'Утверждена'],
    ['Сохранить черновик', 'Добавляет карточку в реестр, в том числе до первого расчёта.', 'Не согласована'],
    ['Отмена / Закрыть', 'Закрывает карточку.', 'Без изменений'],
  ] : role === 'viewer' ? [
    ['Закрыть', 'Закрывает карточку. До утверждения тариф и стоимость показаны без скидки, после утверждения — с учётом скидки.', 'Без изменений'],
  ] : [
    ['Пересчитать', 'Параметры и расчёт доступны для чтения.', 'Без изменений'],
    [role === 'approver' ? 'Утвердить скидку' : 'Согласовать скидку',
      role === 'approver' ? 'Доступна на этапе утверждения.' : 'Доступна на этапе согласования. После последнего согласия расчёт переходит на следующий этап.',
      role === 'approver' ? 'Утверждена' : 'Личный: Согласована. Общий: зависит от решений других участников и наличия утверждающего.'],
    ['Отклонить', 'Доступна до принятия решения на вашем этапе.', 'Отклонена'],
    [role === 'approver' ? 'Отозвать утверждение' : 'Отозвать согласование', 'Доступна после принятия скидки. Позволяет принять решение повторно.',
      role === 'approver' ? 'На утверждении' : 'Личный: На согласовании. Общий: На согласовании, если нет действующего отказа.'],
    ['Закрыть', 'Закрывает карточку.', 'Без изменений'],
  ];
  const titles = { author: 'Карточка автора', reviewer: 'Карточка согласующего', approver: 'Карточка утверждающего', viewer: 'Просмотр расчёта' };
  return createPortal(<dialog ref={dialog} className="tools-dialog request-help-dialog" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }}>
    <header><h2 id={titleId}>Справка по разделу</h2><button type="button" className="icon-button" aria-label="Закрыть справку" onClick={onClose}><X size={18}/></button></header>
    <div className="help-panel">
      <span className="panel-eyebrow">ТЕКУЩИЙ РАЗДЕЛ</span>
      <h3>Запрос ставки на перевозку</h3>
      <p>{titles[role]}</p>
      <table className="request-help-table">
        <thead><tr>
          <th scope="col">Кнопка</th>
          <th scope="col">Когда доступна и что делает</th>
          <th scope="col">Будущий статус</th>
        </tr></thead>
        <tbody>{rows.map(([name, action, status]) => <tr key={name}>
          <th scope="row">{name}</th><td>{action}</td><td>{status}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </dialog>, document.body);
}
export function RateReviewPage({ id }: { id: string }) {
  const navigate = useNavigate();
  const session = useContext(RateRequestSession);
  const [review, setReview] = useState<Review | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void request<Review>(approvalEndpoint + encodeURIComponent(id), { signal: controller.signal })
      .then(setReview).catch(() => { if (!controller.signal.aborted) setError('Карточка расчёта недоступна.'); });
    return () => controller.abort();
  }, [id]);
  const close = () => window.history.state?.idx > 0 ? navigate(-1) : navigate('/', { replace: true });
  if (!review) return <Modal title="Согласование расчёта" onClose={close}><p role={error ? 'alert' : 'status'}>{error || 'Загрузка расчёта…'}</p></Modal>;
  if (review.myRole) return <RateRequestForm value={review.card} initialReview={review} onClose={close}/>;
  const card = review.card;
  const value = card.calculation ? { ...card, calculation: { ...card.calculation, approvalStatus: statusText[review.status] } } : card;
  const remember = (next: RateRequestDraft) => {
    if (!session) return;
    const key = session.userId + '/' + (card.companyId ?? '');
    const register = loadRegister(key);
    register.rows.set(next.id, next);
    storeRegister(key, register);
  };
  return <RateRequestForm value={value} companyId={card.companyId} initialReview={review} onClose={close}
    onCalculate={remember} onApprovalChange={remember} onSave={next => { remember(next); void close(); }}/>;
}

const defaultTripDays = 20;

function RateAgreementBalance({ agreement, total, calculation, weight, closeDetails }: {
  agreement: AgreementSelection; total: bigint | null; calculation: RateRequestDraft['calculation']; weight: bigint;
  closeDetails?: () => void;
}) {
  const { id, type } = agreement;
  const [result, setResult] = useState<{ balance: number | null; failed?: boolean } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ type, ids: id });
    void request<AgreementFinance[]>('/bff/agreements/operational-balances?' + query, { signal: controller.signal })
      .then(rows => {
        if (!controller.signal.aborted) setResult({ balance: rows.find(row => row.agreementId === id)?.balance ?? null });
      }).catch(() => {
        if (!controller.signal.aborted) setResult({ balance: null, failed: true });
      });
    return () => controller.abort();
  }, [id, type]);
  const balance = result?.balance == null ? null : BigInt(Math.round(result.balance * 100));
  const metrics = [
    { label: 'Оперативное сальдо', amount: balance },
    { label: 'Сальдо с учётом лимита', amount: balance === null ? null : balance + BigInt(operationalCreditLimit) * 100n },
  ];
  const renderAmount = (amount: bigint | null) => <strong className={amount === null ? undefined : amount < 0n ? 'negative' : 'nonnegative'}>
    {amount === null ? '—' : (amount < 0n ? '' : '+') + moneyFromKopecks(amount)}
  </strong>;
  const tripDays = calculation?.tripDays ?? defaultTripDays;
  const divisor = 200n * BigInt(Number.isSafeInteger(tripDays) && tripDays > 0 ? tripDays : defaultTripDays) * weight;
  const profitability = total === null || divisor <= 0n ? null : (total * 199n + divisor / 2n) / divisor;
  const sivKopecks = calculation?.sivKopecks;
  const siv = sivKopecks != null && Number.isSafeInteger(sivKopecks) ? BigInt(sivKopecks) : null;
  const content = <section className="request-agreement-balances" aria-label="Сальдо по договору" aria-live="polite">
    {metrics.map(({ label, amount }) => <div key={label} className="request-balance-card">
      <div><span>{label}</span>{renderAmount(amount)}</div>
      {total !== null && <div className="request-balance-after-transport">
        <span>С учётом перевозки</span>
        {renderAmount(amount === null ? null : amount - total)}
      </div>}
    </div>)}
    <div className="request-trip-metrics">
      <div><span>СИВ</span><strong>{siv === null ? '—' : moneyFromKopecks(siv)}</strong></div>
      <div title="Итоговая стоимость после скидки × 1,99 ÷ (2 × продолжительность рейса × вес)">
        <span>Рентабельность перевозки</span><strong>{profitability === null ? '—' : moneyFromKopecks(profitability)}</strong>
      </div>
    </div>
    {!result && <p>Загрузка сальдо…</p>}
    {result?.failed && <p>Не удалось получить сальдо по договору.</p>}
  </section>;
  return <>{content}{closeDetails && createPortal(
    <Modal title="Сальдо, СИВ и рентабельность" onClose={closeDetails}>{content}</Modal>, document.body
  )}</>;
}

function RateRequestForm({ value, companyId, onSave, onClose, onCalculate, onApprovalChange, initialReview, publicPreview }: {
  value: RateRequestDraft; companyId?: string; onSave?: (value: RateRequestDraft) => void; onClose: () => void;
  onCalculate?: (value: RateRequestDraft) => void;
  onApprovalChange?: (value: RateRequestDraft) => void;
  initialReview?: Review;
  publicPreview?: RatePreview;
}) {
  const session = useContext(RateRequestSession);
  const [draft, setDraft] = useState(value);
  const [review, setReview] = useState(initialReview);
  const [approvalError, setApprovalError] = useState('');
  const [reviewLoadError, setReviewLoadError] = useState('');
  const [approvalBusy, setApprovalBusy] = useState(false);
  const reviewing = Boolean(initialReview?.myRole);
  const sent = Boolean(draft.calculation && draft.calculation.approvalStatus !== 'Не согласована');
  const activeReview = reviewing || sent ? review : undefined;
  const locked = Boolean(publicPreview) || reviewing || sent || approvalBusy;
  const currentStatus = reviewing ? activeReview?.myStatus : activeReview?.status;
  const approvalStatus = reviewing && activeReview?.myStatus ? participantText(activeReview.myStatus, activeReview.myRole)
    : activeReview ? statusText[activeReview.status] : draft.calculation?.approvalStatus;
  const approverMode = reviewing && review?.myRole === 'approver';
  useEffect(() => {
    if ((!sent && !reviewing) || approvalBusy) return;
    const controller = new AbortController();
    const load = () => void request<Review>(approvalEndpoint + value.id, { signal: controller.signal })
      .then(next => { if (!controller.signal.aborted) { setReview(next); setReviewLoadError(''); } })
      .catch(error => {
        if (controller.signal.aborted) return;
        if (reviewing && error instanceof ApiError && error.status === 404) {
          setReview(undefined);
          setReviewLoadError('Карточка больше недоступна на вашем этапе согласования.');
        } else setReviewLoadError('Не удалось загрузить статусы согласования.');
      });
    load();
    const interval = setInterval(load, 5000);
    return () => { controller.abort(); clearInterval(interval); };
  }, [sent, reviewing, approvalBusy, value.id]);
  const submitApproval = async (action?: Decision) => {
    if (!session || !draft.calculation || approvalBusy) return;
    setApprovalBusy(true);
    setApprovalError('');
    try {
      const next = await request<Review>(approvalEndpoint + draft.id + (action ? '/decision' : ''), {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': session.csrfToken },
        body: JSON.stringify(action ? { action } : { ...draft, companyId }),
      });
      setReview(next);
      if (!action) {
        const submitted = { ...draft, calculation: { ...draft.calculation, approvalStatus: statusText[next.status] } };
        setDraft(submitted);
        onApprovalChange?.(submitted);
      }
    } catch (error) {
      setApprovalError(error instanceof ApiError && error.status === 409
        ? action ? 'Статус изменился. Откройте карточку снова.' : 'Назначьте согласующих в разделе «Администрирование».'
        : 'Не удалось выполнить согласование.');
    } finally { setApprovalBusy(false); }
  };
  const [dateText, setDateText] = useState<string | null>(null);
  const [balanceDetailsOpen, setBalanceDetailsOpen] = useState(false);
  const [dateChecked, setDateChecked] = useState(false);
  const dateId = useId();
  const today = moscowDate.format(new Date());
  const displayedDate = dateText ?? displayRequestDate(draft.calculationDate);
  const enteredDate = parseRequestDate(displayedDate);
  const dateError = !enteredDate ? 'Введите дату в формате ДД.ММ.ГГГГ.'
    : enteredDate < today ? 'Дата расчёта не может быть раньше сегодняшней.' : '';
  const [calculationAttempted, setCalculationAttempted] = useState(false);
  const [confirmRecall, setConfirmRecall] = useState(false);
  const [pendingRouteChange, setPendingRouteChange] = useState<{
    changes: Partial<RateRequestDraft>;
    resolve: (confirmed: boolean) => void;
  } | null>(null);
  const invalid = (field: typeof requiredCalculationFields[number]) => calculationAttempted && !draft[field];
  const percentTenths = discountTenths(draft.discountPercent);
  const baseTariff = BigInt(draft.calculation?.baseTariff ?? 0) * 100n;
  const beforeDiscount = baseTariff * BigInt(draft.weight || '0');
  const tariffDiscount = (baseTariff * percentTenths + 500n) / 1000n;
  const discountedTariff = baseTariff - tariffDiscount;
  const discountSum = discountedTariff * BigInt(draft.weight || '0');
  const total = discountSum < 0n ? 0n : discountSum;
  useEffect(() => {
    if (value.carKind || publicPreview) return;
    const controller = new AbortController();
    void loadDefaultCarKind(controller.signal).then(carKind => {
      if (!controller.signal.aborted && carKind)
        setDraft(current => current.carKind ? current : { ...current, carKind });
    }).catch(() => { /* The lookup can retry loading the catalog. */ });
    return () => controller.abort();
  }, [value.carKind, publicPreview]);
  const set = <K extends keyof RateRequestDraft>(name: K, value: RateRequestDraft[K]) =>
    setDraft(current => ({ ...current, [name]: value }));
  const changeRoute = (changes: Partial<RateRequestDraft>) => {
    if (draft.calculation) {
      return new Promise<boolean>(resolve => setPendingRouteChange({ changes, resolve }));
    }
    setDraft(current => ({ ...current, ...changes }));
  };
  const finishRouteChange = (confirmed: boolean) => {
    if (!pendingRouteChange) return;
    if (confirmed) setDraft(current => ({
      ...current, ...pendingRouteChange.changes, calculation: null, discountPercent: '0,0',
    }));
    setPendingRouteChange(null);
    pendingRouteChange.resolve(confirmed);
  };
  const setRoute = <K extends keyof RateRequestDraft>(field: K, next: RateRequestDraft[K]) => {
    const current = draft[field];
    const unchanged = current === next ||
      (current !== null && next !== null && typeof current === 'object' && typeof next === 'object' &&
        'id' in current && 'id' in next && current.id === next.id &&
        (!('type' in current) || ('type' in next && current.type === next.type)));
    if (!unchanged) return changeRoute({ [field]: next });
  };
  const chooseDate = (iso: string) => {
    if (iso < moscowDate.format(new Date())) return;
    setDateText(null);
    setRoute('calculationDate', iso);
  };
  const setDiscount = (percent: string) => {
    if (!/^[0-9]*(?:,[0-9]?)?$/.test(percent)) return;
    const next = discountTenths(percent);
    if (next > 1000n) return;
    setDraft(current => ({
      ...current, discountPercent: percent,
      calculation: current.calculation && next !== discountTenths(current.discountPercent)
        ? { ...current.calculation, approvalStatus: 'Не согласована' } : current.calculation,
    }));
  };
  const stepDiscount = (step: 1 | -1) => {
    const next = percentTenths + BigInt(step) * 10n;
    setDiscount(displayDiscount(next < 0n ? 0n : next));
  };
  const setStation = (field: 'stationFrom' | 'stationTo', station: StationSelection | null) => {
    if (draft[field]?.id !== station?.id)
      return changeRoute({ [field]: station, [field === 'stationFrom' ? 'countryFrom' : 'countryTo']: station?.countryName ?? '' });
  };
  const setEtsng = (etsng: EtsngSelection | null) => {
    if (draft.etsng?.id !== etsng?.id) return changeRoute({ etsng, gng: null });
  };
  const saveCard = async (value: RateRequestDraft) => {
    if (!session) throw new Error('Сессия недоступна.');
    await request(approvalEndpoint + value.id + '/draft', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': session.csrfToken },
      body: JSON.stringify({ ...value, companyId }),
    });
  };
  const saveDraft = async () => {
    if (locked || pendingRouteChange) return;
    const value = { ...draft, calculationDate: enteredDate && !dateError ? enteredDate : draft.calculationDate };
    setApprovalBusy(true);
    setApprovalError('');
    try {
      await saveCard(value);
      onSave?.(value);
    } catch { setApprovalError('Не удалось сохранить черновик в реестре. Повторите попытку.'); }
    finally { setApprovalBusy(false); }
  };
  const performCalculation = async () => {
    const calculated: RateRequestDraft = { ...draft, calculation: {
      number: 100000 + Math.floor(Math.random() * 900001),
      baseTariff: 1000 + Math.floor(Math.random() * 9001),
      sivKopecks: 20_000 + Math.floor(Math.random() * 20_001),
      tripDays: defaultTripDays,
      approvalStatus: 'Не согласована',
    }};
    setReview(undefined);
    setReviewLoadError('');
    setApprovalError('');
    setDraft(calculated);
    onCalculate?.(calculated);
    setApprovalBusy(true);
    try { await saveCard(calculated); }
    catch { setApprovalError('Расчёт сохранён в этой вкладке. Чтобы добавить его в общий реестр, сохраните черновик.'); }
    finally { setApprovalBusy(false); }
  };
  const calculate = () => {
    setDateChecked(true);
    if (reviewing || approvalBusy || pendingRouteChange || dateError) return;
    if (requiredCalculationFields.some(field => !draft[field])) {
      setCalculationAttempted(true);
      return;
    }
    setCalculationAttempted(false);
    if (sent) setConfirmRecall(true);
    else void performCalculation();
  };
  const withdrawAndCalculate = async () => {
    if (!session) return;
    setApprovalBusy(true);
    setApprovalError('');
    try {
      await request(approvalEndpoint + draft.id + '/withdraw', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': session.csrfToken }, body: '{}',
      }).catch(async error => {
        if (!(error instanceof ApiError) || error.status !== 409) throw error;
        // The API may have restarted while the tab still retains the sent card.
        try { await request<Review>(approvalEndpoint + draft.id); }
        catch (lookupError) {
          if (lookupError instanceof ApiError && lookupError.status === 404) return;
          throw lookupError;
        }
        throw error;
      });
      await performCalculation();
    } catch { setApprovalError('Не удалось отозвать расчёт. Проверьте его текущий статус.'); }
    finally { setApprovalBusy(false); }
  };
  const downloadProposal = () => {
    if (approvalStatus !== 'Утверждена' || !draft.calculation) return;
    const text = [
      'Коммерческое предложение на перевозку',
      `Расчёт № ${draft.calculation.number} от ${displayRequestDate(draft.calculationDate)}`,
      `Маршрут: ${draft.stationFrom?.name ?? '—'} → ${draft.stationTo?.name ?? '—'}`,
      `Тариф: ${moneyFromKopecks(discountedTariff)}`,
      `Стоимость перевозки: ${moneyFromKopecks(total)}`,
    ].join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `КП-${draft.calculation.number}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const positiveIntegerField = (field: 'weight' | 'wagonCount', label: string, required = false) =>
    <label>{label}<input type="text" inputMode="numeric" required={required} aria-invalid={invalid(field)}
      value={draft[field].replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')}
      onChange={event => {
        const digits = event.target.value.replace(/[ \u00a0\u202f]/g, '');
        if (digits !== '' && !/^[1-9][0-9]*$/.test(digits)) return;
        if (field === 'weight') setDraft(current => digits === current.weight ? current : {
          ...current, weight: digits,
          calculation: current.calculation && { ...current.calculation, approvalStatus: 'Не согласована' },
        });
        else setRoute(field, digits);
      }}/></label>;
  return <Modal title={reviewing ? 'Согласование запроса ставки на перевозку' : 'Запрос ставки на перевозку'} onClose={onClose} wide>
    <form className="tariff-request-form" noValidate onSubmit={event => {
      event.preventDefault();
      void saveDraft();
    }}>
      <div className="tariff-period tariff-request-main request-main-fields">
        <fieldset disabled={locked} className="request-agreement-field">
          <AgreementLookup value={draft.agreement} types={rateRequestAgreementTypes} companyId={companyId} onChange={value => setRoute('agreement', value)}/>
        </fieldset>
        <div className="request-date-field">
          <label htmlFor={dateId}>Расчёт на дату</label>
          <div className="request-date-with-help"><div className="request-date-control">
            <input id={dateId} type="text" inputMode="numeric" placeholder="ДД.ММ.ГГГГ" maxLength={10} required
              value={displayedDate} disabled={locked} aria-invalid={dateChecked && !!dateError}
              aria-describedby={dateChecked && dateError ? dateId + '-error' : undefined}
              onChange={event => setDateText(event.target.value)}
              onKeyDown={event => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                event.currentTarget.blur();
              }}
              onBlur={() => {
                setDateChecked(true);
                if (enteredDate && !dateError) chooseDate(enteredDate);
              }}/>
            <span className="request-date-calendar">
              <CalendarDays size={16} aria-hidden="true"/>
              <input type="date" aria-label="Выбрать дату расчёта в календаре" min={today} disabled={locked}
                value={draft.calculationDate} onChange={event => {
                  if (event.target.validity.valid && event.target.value) chooseDate(event.target.value);
                }}/>
            </span>
          </div>
            {!publicPreview && <button type="button" className="icon-button request-help-button" aria-label="Сальдо, СИВ и рентабельность"
              title="Сальдо, СИВ и рентабельность" aria-haspopup="dialog" disabled={!draft.agreement}
              onClick={() => setBalanceDetailsOpen(true)}><Wallet size={18} aria-hidden="true"/></button>}
            <RateHelpButton role={publicPreview ? 'viewer' : reviewing ? (approverMode ? 'approver' : 'reviewer') : 'author'}/>
          </div>
          {dateChecked && dateError && <p id={dateId + '-error'} role="alert" className="request-date-error">{dateError}</p>}
        </div>
      </div>
      <div className="tariff-request-columns">
      <div className="tariff-request-fields">
        <fieldset disabled={locked}><legend>Параметры маршрута</legend>
          <div className="tariff-request-grid request-station-grid">
          <div className="request-lookup-field" aria-invalid={invalid('stationFrom')}><StationLookup label="Станция отправления" value={draft.stationFrom} onChange={station => setStation('stationFrom', station)}/></div>
          <div className="request-lookup-field" aria-invalid={invalid('countryFrom')}><CountryLookup label="Страна отправления" value={draft.countryFrom} disabled={!draft.stationFrom} onChange={name => setRoute('countryFrom', name)}/></div>
          <div className="request-lookup-field" aria-invalid={invalid('stationTo')}><StationLookup label="Станция назначения" value={draft.stationTo} onChange={station => setStation('stationTo', station)}/></div>
          <div className="request-lookup-field" aria-invalid={invalid('countryTo')}><CountryLookup label="Страна назначения" value={draft.countryTo} disabled={!draft.stationTo} onChange={name => setRoute('countryTo', name)}/></div>
          </div>
          <div className="tariff-request-grid">
          <div className="request-lookup-field" aria-invalid={invalid('etsng')}><EtsngLookup value={draft.etsng} onChange={setEtsng}/></div>
          <GngLookup value={draft.gng} etsngCode={draft.etsng?.code6} onChange={cargo => setRoute('gng', cargo)}/>
          <div className="request-lookup-field" aria-invalid={invalid('carKind')}><CarKindLookup value={draft.carKind} onChange={carKind => setRoute('carKind', carKind)}/></div>
          <div className="request-lookup-field" aria-invalid={invalid('shipmentType')}><ShipmentTypeLookup value={draft.shipmentType} onChange={type => setRoute('shipmentType', type)}/></div>
          {positiveIntegerField('weight', 'Расчётный вес, т', true)}
          {positiveIntegerField('wagonCount', 'Вагонов')}
          </div>
        </fieldset>
      <fieldset disabled={locked}><legend>Дополнительные параметры</legend>
        <label className="tariff-request-check"><input type="checkbox" checked={draft.directPortTransfer} onChange={event => setRoute('directPortTransfer', event.target.checked)}/>Прямая перевалка груза в порту</label>
        <label className="tariff-request-check"><input type="checkbox" checked={draft.contractorPaysLoadedTrip} onChange={event => setRoute('contractorPaysLoadedTrip', event.target.checked)}/>Оплата за гружёный рейс по территории России исполнителем</label>
        <label className="tariff-request-check"><input type="checkbox" checked={draft.contractorPaysEmptyTrip} onChange={event => setRoute('contractorPaysEmptyTrip', event.target.checked)}/>Оплата за порожний рейс по территории России исполнителем</label>
        <label>Предоставление вагонов сверх сроков, оговорённых договором, дней<input type="number" min="0" step="1" value={draft.extraWagonDays} onChange={event => setRoute('extraWagonDays', event.target.value)}/></label>
      </fieldset>
      </div>
      <div className="request-calculation-column">
      {!publicPreview && draft.agreement && <RateAgreementBalance
        key={draft.agreement.type + '/' + draft.agreement.id} agreement={draft.agreement}
        total={draft.calculation ? total : null} calculation={draft.calculation} weight={BigInt(draft.weight || '0')}
        closeDetails={balanceDetailsOpen ? () => setBalanceDetailsOpen(false) : undefined}/>}
      <fieldset className="tariff-request-calculation"><legend>Расчёт ставки</legend>
        {publicPreview ? <>
          {publicPreview.number && <p>Номер расчёта: <strong className="request-calculation-number">{publicPreview.number}</strong></p>}
          <div className="tariff-request-grid request-costs">
            <div><span>Тариф</span><strong>{publicPreview.tariff == null ? '—' : moneyFromKopecks(BigInt(publicPreview.tariff))}</strong></div>
            <div><span>Стоимость перевозки</span><strong>{publicPreview.cost == null ? '—' : moneyFromKopecks(BigInt(publicPreview.cost))}</strong></div>
          </div>
        </> : <>
        <div className="request-calculation-header">
          <button type="button" className="request-calculate" disabled={reviewing || approvalBusy || approvalStatus === 'Утверждена'} onClick={calculate}>{draft.calculation ? 'Пересчитать' : 'Рассчитать'}</button>
          {draft.calculation && <p role="status">Номер расчёта: <strong className="request-calculation-number">{draft.calculation.number}</strong></p>}
        </div>
        {requiredCalculationFields.some(invalid) && <p className="request-validation-error" role="alert">Заполните все параметры перевозки</p>}
        {draft.calculation && <>
        <div className="tariff-request-grid request-costs">
          <div><span>Базовый тариф</span><strong>{moneyFromKopecks(baseTariff)}</strong></div>
          <div><span>Стоимость до скидки</span><strong>{moneyFromKopecks(beforeDiscount)}</strong></div>
        </div>
        <div className="request-discount">
          <label htmlFor="rate-request-discount">Размер скидки, %</label>
          <div className="request-discount-control">
          <input id="rate-request-discount" type="text" inputMode="decimal" value={draft.discountPercent} readOnly={locked}
            onChange={event => setDiscount(event.target.value.replace('.', ','))}
            onBlur={() => setDiscount(displayDiscount(percentTenths))}
            onKeyDown={event => {
              if (locked || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
              event.preventDefault();
              stepDiscount(event.key === 'ArrowUp' ? 1 : -1);
            }}/>
          <div className="request-discount-steps">
            <button type="button" aria-label="Увеличить скидку на 1 процентный пункт" disabled={locked} onClick={() => stepDiscount(1)}><ChevronUp size={14}/></button>
            <button type="button" aria-label="Уменьшить скидку на 1 процентный пункт" disabled={locked || percentTenths === 0n} onClick={() => stepDiscount(-1)}><ChevronDown size={14}/></button>
          </div>
          </div>
          {reviewing ? activeReview && <div className="request-review-statuses" aria-live="polite">
            <div>Статус заявки — <strong className={'request-approval-state rate-status-' + statusStyle[statusText[activeReview.status]]}>{statusText[activeReview.status]}</strong></div>
            <div>Ваш статус — <strong className={'request-approval-state ' + (approvalStatus ? 'rate-status-' + statusStyle[approvalStatus] : '')}>{approvalStatus}</strong></div>
          </div> : <span className={'request-approval-state ' + (approvalStatus ? 'rate-status-' + statusStyle[approvalStatus] : '')} aria-live="polite">
            {approvalStatus}
          </span>}
        </div>
        <div className="request-costs request-total">
          <div className="request-tariff-discount"><span>Скидка тарифа</span><strong>{moneyFromKopecks(tariffDiscount)}</strong></div>
          <div className="request-discount-sum"><span>Сумма скидки</span><strong>{moneyFromKopecks(discountSum)}</strong></div>
          <div className="request-discounted-tariff"><span>Базовый тариф с учётом скидки</span><strong>{moneyFromKopecks(discountedTariff)}</strong></div>
          <div className="request-final-cost"><span>Итоговая стоимость</span><strong>{moneyFromKopecks(total)}</strong></div>
          {reviewing ? <div className="request-review-actions">
            <button type="button" className="request-approve" disabled={approvalBusy || review?.myStatus !== 'pending'} onClick={() => void submitApproval('approve')}>{approverMode ? 'Утвердить скидку' : 'Согласовать скидку'}</button>
            <button type="button" className="secondary" disabled={approvalBusy || currentStatus !== 'pending'} onClick={() => void submitApproval('reject')}>Отклонить</button>
            <button type="button" className="secondary" disabled={approvalBusy || currentStatus !== 'approved'} onClick={() => void submitApproval('recall')}>{approverMode ? 'Отозвать утверждение' : 'Отозвать согласование'}</button>
          </div> : <button type="button" className="request-approve" disabled={!session || locked || approvalStatus !== 'Не согласована' || percentTenths <= 0n}
            onClick={() => void submitApproval()}>Согласовать скидку</button>}
        </div>
        {(!reviewing || approverMode) && !!activeReview?.participants.length && <div className="table-scroll"><table className="request-approval" aria-label="Согласующие">
          <thead><tr><th scope="col">Тип пользователя</th><th scope="col">Пользователь</th><th scope="col">Скидка, %</th><th scope="col">Статус</th><th scope="col">Отправлено</th><th scope="col">Дата согласования</th></tr></thead>
          <tbody>{activeReview.participants.map(({ user, role, status, sentAt, statusChangedAt }) => {
            const label = participantText(status, role);
            return <tr key={user.id}>
              <td>{role === 'approver' ? 'Утверждающий' : 'Согласующий'}</td><td>{user.name}</td>
              <td>{displayDiscount(percentTenths)}</td><td className={'rate-status-' + statusStyle[label]}>{label}</td>
              <td>{sentAt ? approvalDate.format(new Date(sentAt)) : '—'}</td>
              <td>{statusChangedAt ? approvalDate.format(new Date(statusChangedAt)) : '—'}</td>
            </tr>;
          })}</tbody>
        </table></div>}
        {!reviewing && (approvalStatus === 'Согласована' || approvalStatus === 'Утверждена') &&
          <button type="button" className="request-issue" disabled={approvalStatus !== 'Утверждена' || approvalBusy} onClick={downloadProposal}>Сформировать КП</button>}
        </>}
        </>}
      </fieldset>
      </div>
      </div>
      {(approvalError || reviewLoadError) && <p className="request-validation-error" role="alert">{approvalError || reviewLoadError}</p>}
      <footer className="tariff-filter-actions"><button type="button" className="contracts-tool-button" onClick={onClose}>{locked ? 'Закрыть' : 'Отмена'}</button>{!locked && <button type="submit" className="primary">Сохранить черновик</button>}</footer>
      {pendingRouteChange && <CalculationConfirmation title="Сброс расчёта ставки"
        message="При изменении параметров маршрута расчет сбросится" confirmLabel="Сбросить расчёт" onDecision={finishRouteChange}/>}
      {confirmRecall && <CalculationConfirmation title="Расчёт на согласовании"
        message="Отозвать согласование и пересчитать ставку?" confirmLabel="Отозвать и пересчитать" onDecision={confirmed => {
          setConfirmRecall(false);
          if (confirmed) void withdrawAndCalculate();
        }}/>}
    </form>
  </Modal>;
}

function CalculationConfirmation({ title, message, confirmLabel, onDecision }: {
  title: string;
  message: string;
  confirmLabel: string;
  onDecision: (confirmed: boolean) => void;
}) {
  const titleId = useId();
  const messageId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    cancel.current?.focus();
    return () => element.close();
  }, []);
  return createPortal(<dialog ref={dialog} className="agreement-picker country-picker"
    aria-labelledby={titleId} aria-describedby={messageId} onCancel={event => {
      event.preventDefault();
      event.stopPropagation();
      onDecision(false);
    }}>
    <header><h2 id={titleId}>{title}</h2></header>
    <div className="agreement-picker-body">
      <p id={messageId}>{message}</p>
    </div>
    <div className="agreement-picker-actions">
      <button ref={cancel} type="button" className="contracts-tool-button" onClick={() => onDecision(false)}>Отмена</button>
      <button type="button" className="primary" onClick={() => onDecision(true)}>{confirmLabel}</button>
    </div>
  </dialog>, document.body);
}

function CalculationDetails({ row, onClose }: { row: Calculation; onClose: () => void }) {
  return <Modal title="Просмотр расчёта" onClose={onClose}><div className="cv-summary"><h3>{route(row)}</h3><p>{row.freight || 'Груз не указан'}</p><strong className="tariff-amount">{money(row.amount)}</strong></div><Agreements row={row}/><div className="tariff-fields"><Field name="Дата расчёта">{date(row.date)}</Field><Field name="Тип вагона">{row.carKind}</Field><Field name="Расчётный вес">{row.weight.toLocaleString('ru-RU')} т</Field><Field name="Расстояние">{row.distance.toLocaleString('ru-RU')} км</Field></div><ExtraFields row={row}/></Modal>;
}
function PeriodFilter({ value, onApply, onClose }: { value: Period; onApply: (v: Period) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(value);
  const invalid = !!(draft.from && draft.to && draft.from > draft.to);
  return <Modal title="Фильтр расчётов" onClose={onClose}><form onSubmit={e => { e.preventDefault(); if (!invalid) onApply(draft); }}><div className="tariff-period tariff-agreement-filter"><label>Наличие договора<select aria-label="Наличие договора" value={draft.agreementStatus} onChange={e => setDraft({ ...draft, agreementStatus: e.target.value, agreement: e.target.value === 'without' ? '' : draft.agreement })}><option value="all">Все расчёты</option><option value="with">С договором</option><option value="without">Без договора</option></select></label><label>Договор<input type="text" maxLength={200} placeholder="Наименование или номер договора" disabled={draft.agreementStatus === 'without'} value={draft.agreement} onChange={e => setDraft({ ...draft, agreement: e.target.value })}/></label></div><div className="tariff-period tariff-stations"><label>Станция отправления<input type="text" maxLength={200} placeholder="Название или часть названия" value={draft.stationFrom} onChange={e => setDraft({ ...draft, stationFrom: e.target.value })}/></label><label>Станция назначения<input type="text" maxLength={200} placeholder="Название или часть названия" value={draft.stationTo} onChange={e => setDraft({ ...draft, stationTo: e.target.value })}/></label></div><p>Дата расчёта</p><div className="tariff-period"><label>С<input type="date" aria-label="Дата расчёта с" value={draft.from} onChange={e => setDraft({ ...draft, from: e.target.value })}/></label><label>По<input type="date" aria-label="Дата расчёта по" value={draft.to} onChange={e => setDraft({ ...draft, to: e.target.value })}/></label></div>{invalid && <p role="alert">Дата «По» должна быть не раньше даты «С».</p>}<footer className="tariff-filter-actions"><button type="button" className="contracts-tool-button" onClick={() => setDraft(emptyPeriod)}>Сбросить всё</button><button type="button" className="contracts-tool-button" onClick={onClose}>Отмена</button><button className="primary" type="submit" disabled={invalid}>Применить</button></footer></form></Modal>;
}
