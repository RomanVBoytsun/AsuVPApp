import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Building2, ChevronDown, ChevronLeft, ChevronRight, Eraser, ExternalLink, LoaderCircle, Pencil, Plus, Printer, FileText, RefreshCw, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { request } from './api';
import { requestAgreements, requestCompanyAgreementGroups } from './agreements-api';
import { ContractCard, filterContracts, type Contract } from './Contracts';
import ContractDetails from './ContractDetails';
import CounterpartySettlements from './CounterpartySettlements';
import TariffCalculator from './TariffCalculator';
import { useAgreementBalances } from './use-agreement-balances';
import QueryStatisticsButton, { type QueryStatistics } from './QueryStatistics';
import { counterpartyFilterCount, counterpartyName, defaultCounterpartyFilters, emptyCounterpartyFilters, filterCounterparties, sameCounterpartyFilters, type Counterparty, type CounterpartyFilters } from './counterparties-data';
import './contracts.css';
import './contract-filter.css';
import './contract-details.css';
import 'flag-icons/css/flag-icons.min.css';
import './counterparties.css';

const text = (value: string | null) => value || 'Не указано';
const later = () => window.alert('Будет сделано позже');

function CounterpartyDialog({ title, onClose, children, footer, className = '' }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const embedded = new URLSearchParams(window.location.search).has('counterpartyId');
  const id = useId();
  useEffect(() => {
    if(embedded)return;
    const el = ref.current!, previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    el.showModal(); document.body.style.overflow = 'hidden';
    return () => { el.close(); document.body.style.overflow = overflow; if(previous?.isConnected) previous.focus(); };
  }, []);
  if(embedded)return <section className={'contract-view-dialog cp-dialog cp-inline ' + className} aria-labelledby={id}>
    <header className="cv-header"><div><span className="cv-eyebrow">ВЗАИМОРАСЧЁТЫ / КОНТРАГЕНТЫ</span><h2 id={id}>{title}</h2></div><button type="button" className="cp-close-tab" onClick={onClose}>Закрыть вкладку</button></header>
    {children}{footer || <footer><button type="button" onClick={onClose}>Закрыть вкладку</button></footer>}
  </section>;
  return <dialog ref={ref} className={'contract-view-dialog cp-dialog ' + className} aria-labelledby={id} onCancel={onClose} onClick={event => {
    if(event.target !== ref.current) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if(event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
  }}>
    <header className="cv-header"><div><span className="cv-eyebrow">ВЗАИМОРАСЧЁТЫ / КОНТРАГЕНТЫ</span><h2 id={id}>{title}</h2></div><button type="button" className="cv-icon-button" aria-label="Закрыть окно" onClick={onClose}><X size={20}/></button></header>
    {children}{footer || <footer><button type="button" onClick={onClose}>Закрыть</button></footer>}
  </dialog>;
}
function CounterpartyDetails({ row, onClose, statistics = null }: { row: Counterparty; onClose: () => void; statistics?: QueryStatistics | null }) {
  const [tab,setTab] = useState(0);
  const [showRateRequests,setShowRateRequests] = useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    setShowRateRequests(false); setTab(0);
    request<{permissions:Record<string,{view:boolean}>}>('/bff/access/me',{signal:controller.signal})
      .then(async access=>{
        if(!access.permissions.precalculations?.view || !access.permissions['contracts.client']?.view)return;
        const agreements=await requestAgreements('/bff/agreements?type=client&companyId='+encodeURIComponent(row.id),{signal:controller.signal});
        if(!controller.signal.aborted)setShowRateRequests(agreements.length>0);
      }).catch(()=>{ /* Keep the optional tab hidden when access or agreements cannot be loaded. */ });
    return ()=>controller.abort();
  },[row.id]);
  const tabs=['Взаиморасчёты','Обзор контрагента','Договоры',...(showRateRequests?['Запросы ставок']:[]),'История взаимоотношений'];
  const tabId = useId();
  return <CounterpartyDialog title="Просмотр контрагента" onClose={onClose}>
    <div className="cv-content">
    <section className="cv-summary"><div className="cv-name"><Building2 size={22}/><h3>{counterpartyName(row)}</h3></div><p className="cp-full-name">{text(row.fullName)}</p><div className="cp-summary-tools"><span className={'cp-company-status ' + ((row.activeContractCount ?? 0) > 0 ? 'active' : 'inactive')}>{(row.activeContractCount ?? 0) > 0 ? 'Действующий' : 'Без договоров'}</span><QueryStatisticsButton value={statistics} loading={false} error={false} title="Статистика формирования карточки" showCount={false}/></div></section>
    <nav className="cp-view-tabs" role="tablist" aria-label="Закладки карточки контрагента" onKeyDown={event=>{
  const direction=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0;
  if(!direction && event.key!=='Home' && event.key!=='End')return;
  event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(tab+direction+tabs.length)%tabs.length;
  setTab(next);event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
}}>
  {tabs.map((title,index)=><button type="button" role="tab" id={tabId+'-tab-'+index} aria-selected={tab===index} aria-controls={tabId+'-panel'} tabIndex={tab===index?0:-1} className={'cp-view-tab'+(tab===index?' active':'')} onClick={()=>setTab(index)} key={title}>{title}</button>)}
</nav>
<div role="tabpanel" id={tabId+'-panel'} aria-labelledby={tabId+'-tab-'+tab}>
{tab===0 ? <CounterpartySettlements companyId={row.id}/> : tab===1 ? <>
<section className="cv-section"><h3>Реквизиты организации</h3><dl className="cv-fields"><div><dt>Краткое наименование</dt><dd>{text(row.shortName)}</dd></div><div><dt>Полное наименование</dt><dd>{text(row.fullName)}</dd></div>
      <div><dt>ИНН</dt><dd>{text(row.inn)}</dd></div><div><dt>КПП</dt><dd>{text(row.kpp)}</dd></div><div><dt>ОКПО</dt><dd>{text(row.okpo)}</dd></div><div><dt>ОГРН</dt><dd>{text(row.ogrn)}</dd></div><div><dt>Запись справочника</dt><dd>{row.isDeleted ? 'Архивная' : 'Актуальная'}</dd></div></dl></section>
    <section className="cv-section"><h3>Дополнительные сведения</h3><dl className="cv-fields"><div><dt>Вид организации</dt><dd>{row.entityType || 'Не указан'}</dd></div><div><dt>Страна</dt><dd>{row.countryName || 'Не указана'}</dd></div><div><dt>Адрес</dt><dd>{row.address || 'Не указан'}</dd></div><div><dt>Действующих договоров</dt><dd>{row.activeContractCount ?? 0}</dd></div></dl></section><section className="cv-section"><h3>Участие в договорах</h3><dl className="cv-fields cv-period"><div><dt>Всего договоров</dt><dd>{row.contractCount}</dd></div><div><dt>Как заказчик</dt><dd>{row.customerContractCount}</dd></div><div><dt>Как исполнитель</dt><dd>{row.performerContractCount}</dd></div></dl></section>
  </> : tab===2 ? <CounterpartyContracts companyId={row.id}/> : tab===3 && showRateRequests ? <TariffCalculator key={row.id} companyId={row.id}/> : <div className="cp-tab-development">В разработке</div>}</div>
  </div></CounterpartyDialog>;
}
function CounterpartyContracts({ companyId }: { companyId: string }) {
  const [rows,setRows] = useState<Contract[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [query,setQuery] = useState('');
  const [activeOnly,setActiveOnly] = useState(true);
  const [page,setPage] = useState(1);
  const [selected,setSelected] = useState<Contract | null>(null);
  useEffect(()=>{
    const controller = new AbortController();
    setLoading(true); setError(''); setRows([]);
    requestCompanyAgreementGroups(companyId, {signal:controller.signal})
      .then(groups=>{if(!controller.signal.aborted)setRows([...new Map(groups.flat().map(row=>[row.id,row])).values()]);})
      .catch(error=>{if(!controller.signal.aborted)setError(error.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[companyId]);
  const filtered = useMemo(()=>filterContracts(rows,query,activeOnly?'active':'all','newest'),[rows,query,activeOnly]);
  const pages = Math.max(1,Math.ceil(filtered.length/20));
  const visible=filtered.slice((page-1)*20,page*20);
  const balances=useAgreementBalances(visible);
  return <section className="cp-contracts" aria-label="Договоры контрагента">
    <div className="contracts-toolbar"><label className="contracts-search"><Search size={17}/><input aria-label="Поиск договоров контрагента" placeholder="Найти договор…" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}}/>{query && <button type="button" className="contracts-search-clear" aria-label="Очистить поиск договоров" onClick={()=>{setQuery('');setPage(1);}}><Eraser size={17}/></button>}</label><label className="cp-contract-active-only"><input type="checkbox" checked={activeOnly} onChange={event=>{setActiveOnly(event.target.checked);setPage(1);}}/>Только действующие</label></div>
    {loading ? <p role="status">Загрузка договоров…</p> : error ? <p role="alert">{error}</p> : <>
      {filtered.length===0 ? <p>Договоры не найдены.</p> : <div className="contract-list">{visible.map(row=><ContractCard key={row.id} row={row} finance={balances[row.id]} onView={setSelected}/>)}</div>}
      {pages>1 && <nav className="cp-contract-pagination" aria-label="Страницы договоров"><button type="button" disabled={page===1} onClick={()=>setPage(page-1)}>Назад</button><span>{page} / {pages}</span><button type="button" disabled={page===pages} onClick={()=>setPage(page+1)}>Далее</button></nav>}
    </>}
    {selected && <ContractDetails contract={selected} onClose={()=>setSelected(null)}/>}
  </section>;
}
function CounterpartyFilter({ value, onApply, onClose }: { value: CounterpartyFilters; onApply: (value: CounterpartyFilters) => void; onClose: () => void }) {
  const [draft,setDraft] = useState({...value});
  const set = (key: keyof CounterpartyFilters, value: string) => setDraft(current => ({...current,[key]:value}));
  return <CounterpartyDialog title="Фильтр контрагентов" onClose={onClose} className="contract-filter-dialog" footer={<></>}>
    <form onSubmit={event => {event.preventDefault();onApply(draft);}}>
      <div className="cf-block"><label className={'cf-check' + (draft.activeOnly ? ' cf-selected' : '')}><input type="checkbox" checked={draft.activeOnly} onChange={event=>setDraft(current=>({...current,activeOnly:event.target.checked}))}/>Только с действующими договорами</label></div><div className="cf-block"><h3>Организация</h3><div className="cf-grid">
        {([['name','Наименование'],['inn','ИНН'],['kpp','КПП'],['okpo','ОКПО'],['ogrn','ОГРН']] as const).map(([key,label]) => <label key={key} className={draft[key].trim() ? 'cf-selected' : ''}>{label}<input value={draft[key]} onChange={event=>set(key,event.target.value)} placeholder="Содержит…"/></label>)}
        <label className={draft.role !== 'all' ? 'cf-selected' : ''}>Сторона договора<select value={draft.role} onChange={event=>set('role',event.target.value)}><option value="all">Все стороны</option><option value="customer">Заказчик</option><option value="performer">Исполнитель</option><option value="both">С обеих сторон</option></select></label>
        <label className={draft.archive !== 'all' ? 'cf-selected' : ''}>Запись справочника<select value={draft.archive} onChange={event=>set('archive',event.target.value)}><option value="all">Все записи</option><option value="current">Актуальная</option><option value="archived">Архивная</option></select></label>
      </div></div>
      <footer><button type="button" className="cf-reset" onClick={()=>setDraft(emptyCounterpartyFilters())}>Сбросить всё</button><div><button type="button" className="cf-cancel" onClick={onClose}>Отмена</button><button type="submit" className="cf-apply"><SlidersHorizontal size={15}/>Применить{counterpartyFilterCount(draft) > 0 && <span>{counterpartyFilterCount(draft)}</span>}</button></div></footer>
    </form>
  </CounterpartyDialog>;
}
function Country({ row }: { row: Counterparty }) {
  const [open,setOpen] = useState(false);
  const id = useId();
  const code = row.countryCode?.trim().toLowerCase();
  const known = code && /^[a-z]{2}$/.test(code);
  const name = row.countryName || 'Не указана';
  return <span className="cp-country">Страна <span className="cp-country-value" tabIndex={0} aria-label={name} aria-describedby={open?id:undefined}
    onMouseEnter={()=>setOpen(true)} onMouseLeave={()=>setOpen(false)} onFocus={()=>setOpen(true)} onBlur={()=>setOpen(false)} onClick={()=>setOpen(true)} onKeyDown={event=>{if(event.key==='Escape')setOpen(false);}}>
    {known ? <i className={'fi fis fi-' + code + ' cp-country-svg'} role="img" aria-label={row.countryName || code}/> : <i className="cp-country-missing">—</i>}
    {open && <span id={id} className="cp-count-tooltip cp-country-tooltip" role="tooltip">{name}</span>}
  </span></span>;
}
function ActiveContractCount({ row }: { row: Counterparty }) {
  const [open,setOpen] = useState(false);
  const id = useId();
  const count = row.activeContractCount ?? 0;
  const form = (value:number) => value % 100 >= 11 && value % 100 <= 14 ? 'договоров' : value % 10 === 1 ? 'договор' : value % 10 >= 2 && value % 10 <= 4 ? 'договора' : 'договоров';
  return <span className="cp-contract-count" onMouseEnter={()=>{if(count>0)setOpen(true);}} onMouseLeave={()=>setOpen(false)} onKeyDown={event=>{if(event.key==='Escape')setOpen(false);}}>
    {count > 0 ? <button type="button" className="cp-count-trigger" aria-label="Действующие договоры по типам" aria-describedby={open?id:undefined} onFocus={()=>setOpen(true)} onBlur={()=>setOpen(false)} onClick={()=>setOpen(true)}>{count.toLocaleString('ru-RU')}</button> : <strong>0</strong>}
    <span>действующих<br/>договоров</span>
    {count>0 && open && <span className="cp-count-tooltip" role="tooltip" id={id}>
      <span>{row.activeClientContractCount ?? 0} {form(row.activeClientContractCount ?? 0)} организации перевозок</span>
      <span>{row.activePartnerContractCount ?? 0} {form(row.activePartnerContractCount ?? 0)} с экспедитором</span>
    </span>}
  </span>;
}
function CounterpartyCard({ row, onView }: { row: Counterparty; onView: (row: Counterparty) => void }) {
  const [expanded,setExpanded] = useState(false);
  const id = useId();
  return <article className={'contract-card cp-card cp-template-card ' + ((row.activeContractCount ?? 0) > 0 ? 'cp-has-active' : 'cp-no-active') + (expanded ? ' is-expanded' : '')}>
    <div className="cp-main">
      <h3 className="cp-full-title"><button type="button" aria-haspopup="dialog" onClick={()=>onView(row)}>{counterpartyName(row)}</button></h3>
      <p className="cp-second-name">{row.fullName || 'Не указано'}</p>
      <div className="cp-organization-line"><span>{row.entityType || 'Вид организации не указан'}</span><Country row={row}/>{row.isDeleted && <span className="cp-archive-label">Архивная запись</span>}</div>
      <dl className="cp-requisites"><div><dt>ИНН</dt><dd>{text(row.inn)}</dd></div><div><dt>ОКПО</dt><dd>{text(row.okpo)}</dd></div><div><dt>ОГРН</dt><dd>{text(row.ogrn)}</dd></div><div><dt>КПП</dt><dd>{text(row.kpp)}</dd></div></dl>
      {expanded && <div className="cp-expanded" id={id}><span className="cp-address-label">Адрес</span><p>{row.address || 'Не указан'}</p></div>}
    </div>
    <aside className="cp-side"><span className="cp-active-contracts-icon"><FileText size={22}/></span><ActiveContractCount row={row}/><button type="button" className="cp-expand" aria-label={(expanded ? 'Свернуть контрагента ' : 'Подробнее о контрагенте ') + counterpartyName(row)} aria-expanded={expanded} aria-controls={id} onClick={()=>setExpanded(!expanded)}><ChevronDown size={21}/></button></aside>
    <div className="contract-actions">
      {expanded ? <><button onClick={later}><Pencil size={13}/>Редактировать</button><button onClick={later}><Trash2 size={13}/>Удалить</button><button className="contract-icon-action" aria-label="Печать контрагента" title="Печать" onClick={later}><Printer size={15}/></button><button className="contract-icon-action" aria-label="Открыть контрагента" title="Открыть" onClick={()=>onView(row)}><ExternalLink size={15}/></button></> : <><button className="contract-icon-action" aria-label="Редактировать контрагента" title="Редактировать" onClick={later}><Pencil size={14}/></button><button className="contract-icon-action" aria-label="Удалить контрагента" title="Удалить" onClick={later}><Trash2 size={14}/></button></>}
    </div>
  </article>;
}
export default function Counterparties() {
  const [rows,setRows] = useState<Counterparty[]>([]);
  const [query,setQuery] = useState('');
  const [filters,setFilters] = useState<CounterpartyFilters>(defaultCounterpartyFilters);
  const [sort,setSort] = useState('name');
  const [page,setPage] = useState(1);
  const [revision,setRevision] = useState(0);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [filterOpen,setFilterOpen] = useState(false);
  const [selected,setSelected] = useState<Counterparty|null>(null);
  const [statistics,setStatistics] = useState<QueryStatistics|null>(null);
  const displayStarted = useRef<number|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    displayStarted.current=performance.now();
    setLoading(true);setError('');setRows([]);setStatistics(null);
    let queryMs: number|null=null;
    request<Counterparty[]>('/bff/counterparties',{signal:controller.signal},response=>{
      const timing=/(?:^|,)\s*db;dur=([\d.]+)/.exec(response.headers.get('Server-Timing') || '');
      if(timing && Number.isFinite(Number(timing[1])))queryMs=Number(timing[1]);
    }).then(data=>{if(!controller.signal.aborted){setRows(data);setStatistics({count:data.length,queryMs,displayMs:null});}})
      .catch(error=>{if(!controller.signal.aborted){displayStarted.current=null;setError(error.message);}})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>{controller.abort();displayStarted.current=null;};
  },[revision]);
  useEffect(()=>{
    if(loading || displayStarted.current===null)return;
    const start=displayStarted.current;let second=0;
    const first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>{setStatistics(current=>current?{...current,displayMs:performance.now()-start}:null);displayStarted.current=null;});});
    return()=>{cancelAnimationFrame(first);cancelAnimationFrame(second);};
  },[loading,rows]);
  const openCounterparty = (row: Counterparty) => { window.open('/settlements/counterparties?counterpartyId='+encodeURIComponent(row.id),'_blank','noopener'); };
  const activeCount=counterpartyFilterCount(filters);
  const apply=(value:CounterpartyFilters)=>{setFilterOpen(false);if(sameCounterpartyFilters(filters,value))return;setFilters(value);setPage(1);setRevision(current=>current+1);};
  const filtered=useMemo(()=>filterCounterparties(rows,query,filters,sort),[rows,query,filters,sort]);
  const pages=Math.max(1,Math.ceil(filtered.length/20)),currentPage=Math.min(page,pages);
  const visible=filtered.slice((currentPage-1)*20,currentPage*20);
  return <section className="card contract-section"><div className="contracts-register contracts-cards-view counterparties-register">
    {filterOpen && <CounterpartyFilter value={filters} onApply={apply} onClose={()=>setFilterOpen(false)}/>}
    {selected && <CounterpartyDetails row={selected} onClose={()=>setSelected(null)}/>}
    <div className="contracts-toolbar">
      <button type="button" className="contracts-tool-button" onClick={later}><Plus size={15}/>Добавить</button>
      <button type="button" className="contracts-tool-button" disabled={loading} onClick={()=>setRevision(value=>value+1)}><RefreshCw size={15} className={loading?'spin':''}/>Обновить</button>
      <label className="contracts-search"><Search size={17}/><input aria-label="Поиск контрагентов" placeholder="Найти…" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}}/>{query && <button type="button" className="contracts-search-clear" aria-label="Очистить поиск" title="Очистить поиск" onClick={event=>{setQuery('');setPage(1);event.currentTarget.parentElement?.querySelector('input')?.focus();}}><Eraser size={15}/></button>}</label>
      <button type="button" className="contracts-tool-button" aria-haspopup="dialog" onClick={()=>setFilterOpen(true)}><SlidersHorizontal size={15}/>Фильтр{activeCount>0 && <span>({activeCount})</span>}</button>
      <label className="contracts-sort"><select aria-label="Сортировка контрагентов" value={sort} onChange={event=>{setSort(event.target.value);setPage(1);}}><option value="name">По наименованию А–Я</option><option value="name-desc">По наименованию Я–А</option><option value="inn">По ИНН</option><option value="contracts">По действующим договорам</option></select><ChevronDown size={14}/></label>
      <QueryStatisticsButton value={statistics} loading={loading} error={!!error}/>
    </div>
    {activeCount>0 && <div className="contracts-filter-row contracts-active-filters"><span>Условий: {activeCount}</span><button onClick={()=>apply(emptyCounterpartyFilters())}>Сбросить фильтр</button></div>}
    {loading?<div className="empty" role="status"><LoaderCircle size={24} className="spin"/><p>Загружаем контрагентов…</p></div>:error?<div className="empty" role="alert"><p>{error}</p><button className="secondary" onClick={()=>setRevision(value=>value+1)}>Повторить</button></div>:!filtered.length?<div className="empty"><Building2 size={28}/><h3>Контрагенты не найдены</h3><p>{query || activeCount?'Измените условия поиска или фильтра.':'В договорах пока нет организаций.'}</p></div>:<>
      <div className="contract-card-list">{visible.map(row=><CounterpartyCard key={row.id} row={row} onView={openCounterparty}/>)}</div>
      <div className="contracts-pagination"><span>Показано {(currentPage-1)*20+1}–{Math.min(currentPage*20,filtered.length)} из {filtered.length.toLocaleString('ru-RU')}</span><div><button aria-label="Предыдущая страница" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}><ChevronLeft size={17}/></button><span>{currentPage} / {pages}</span><button aria-label="Следующая страница" disabled={currentPage===pages} onClick={()=>setPage(currentPage+1)}><ChevronRight size={17}/></button></div></div>
    </>}
  </div></section>;
}

export function CounterpartyWindow({ id }: { id: string }) {
  const [row,setRow]=useState<Counterparty|null>(null);
  const [error,setError]=useState('');
  const [statistics,setStatistics]=useState<QueryStatistics|null>(null);
  const started=useRef<number|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    started.current=performance.now();
    let queryMs:number|null=null;
    request<Counterparty[]>('/bff/counterparties',{signal:controller.signal},response=>{
      const match=/(?:^|,)\s*db;dur=([\d.]+)/.exec(response.headers.get('Server-Timing') || '');
      if(match && Number.isFinite(Number(match[1])))queryMs=Number(match[1]);
    }).then(rows=>{
      if(controller.signal.aborted)return;
      const selected=rows.find(row=>row.id===id);
      if(selected){setStatistics({count:rows.length,queryMs,displayMs:null});setRow(selected);document.title=counterpartyName(selected);}else setError('Контрагент не найден.');
    }).catch(error=>{if(!controller.signal.aborted)setError(error.message);});
    return()=>{controller.abort();started.current=null;};
  },[id]);
  useEffect(()=>{
    if(!row || started.current===null)return;
    const start=started.current;let second=0;
    const first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>setStatistics(value=>value?{...value,displayMs:performance.now()-start}:null));});
    return()=>{cancelAnimationFrame(first);cancelAnimationFrame(second);};
  },[row]);
  if(!row)return <div className="empty">{error?<p role="alert">{error}</p>:<><LoaderCircle className="spin" size={24}/><p>Загружаем контрагента…</p></>}</div>;
  return <CounterpartyDetails row={row} statistics={statistics} onClose={()=>window.close()}/>;
}
