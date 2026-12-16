import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Activity, ArrowDownLeft, ArrowRight, ArrowUpRight, BarChart3, Check, ChevronDown, ChevronRight, CircleHelp, Clock3, Database, Download, ExternalLink, FileText, Gauge, LayoutDashboard, Layers3, LoaderCircle, LogOut, Menu, Plus, Radio, RefreshCw, Search, Server, Settings2, ShieldCheck, SlidersHorizontal, Users, Wifi, X, type LucideIcon } from 'lucide-react';
import HeaderTools, { type RateNotice } from './HeaderTools';
import Contracts from './Contracts';
import TariffCalculator, { RateRequestSession, RateReviewPage } from './TariffCalculator';
import Counterparties, { CounterpartyWindow } from './Counterparties';
import AccessSettings, { type MyAccess } from './AccessSettings';
import ApproverSettings from './ApproverSettings';
import { ApiError, initials, login, request, sessionFetch, summarize, watchSessionActivity, type Health, type Reading, type Session } from './api';
import ApiStartupJournal from './ApiStartupJournal';

const formatTime = (value?: string) => value ? new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : 'Нет данных';
const number = (value: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 }).format(value);
type MenuLink = { path: string; title: string; description: string; icon: LucideIcon };
const systemGroups: { title: string; caption: string; links: MenuLink[] }[] = [
  { title: 'Рабочая область', caption: 'Всё необходимое для ежедневной работы', links: [
    { path: '/', title: 'Обзор системы', description: 'Сводка и последние показания', icon: LayoutDashboard },
    { path: '/analytics', title: 'Аналитика', description: 'Динамика полученных измерений', icon: BarChart3 },
  ] },
  { title: 'Телеметрия', caption: 'От измерения до сохранённой записи', links: [
    { path: '/telemetry', title: 'Журнал показаний', description: 'Последние записи из API', icon: Database },
    { path: '/telemetry/new', title: 'Передать показание', description: 'Добавление нового измерения', icon: Plus },
    { path: '/meters', title: 'Приборы учёта', description: 'Приборы в текущей выборке', icon: Radio },
    { path: '/telemetry/api-startup', title: 'Журнал запуска API', description: 'Запуски AsuVPApi', icon: FileText },
    { path: '/telemetry/api-failures', title: 'Журнал сбоев API', description: 'Запросы AsuVPApi с ошибками сервера', icon: FileText },
  ] },
  { title: 'Система', caption: 'Контроль подключений и прав доступа', links: [
    { path: '/system', title: 'Состояние сервисов', description: 'Доступность API, БД и Keycloak', icon: Activity },
    { path: '/access', title: 'Мой доступ', description: 'Профиль и назначенные роли', icon: ShieldCheck },
  ] },
];
const navigationMenus = [
  { title: 'Взаиморасчеты', groups: [
    { title: 'Контрагенты', links: [
      { path: '/settlements/counterparties', title: 'Контрагенты', description: 'Справочник организаций и индивидуальных предпринимателей', icon: Users },
      { path: '/settlements/contracts', title: 'Договоры', description: 'Реестр договоров с контрагентами', icon: FileText },
    ] },
    { title: 'Заказы', links: [
      { path: '/settlements/tariff-calculator', title: 'Запрос ставки на перевозку', description: 'Расчёты стоимости перевозок', icon: Gauge },
    ] },
  ] },
  { title: 'Система', groups: systemGroups },
  { title: 'Администрирование', groups: [
    { title: 'Настройка прав', links: [
      { path: '/administration/access', title: 'Настройка прав', description: 'Права пользователей на просмотр, редактирование и удаление', icon: ShieldCheck },
      { path: '/administration/approvers', title: 'Согласующие расчётов', description: 'Назначение согласующих и утверждающего', icon: Users },
    ] },
  ] },
];
const pages = navigationMenus.flatMap(menu => menu.groups.flatMap(group => group.links));

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState('');
  const path = useLocation().pathname;
  const loadSession = useCallback(() => {
    setError('');
    fetch('/auth/session', { credentials: 'same-origin' }).then(async response => {
      if (!response.ok) throw new Error('Сервис входа временно недоступен.');
      const data = await response.json() as Session;
      if (!data.authenticated) { login(); return; }
      setSession(data);
    }).catch(() => setError('Не удалось подключиться к приложению. Проверьте соединение и повторите попытку.'));
  }, []);
  useEffect(() => { if (path !== '/auth-error') loadSession(); }, [loadSession, path === '/auth-error']);
  if (path === '/auth-error') return <div className="boot"><Brand /><ShieldCheck size={42} /><h1>Вход не завершён</h1><p>Keycloak не подтвердил вход. Попробуйте ещё раз или обратитесь к администратору.</p><a className="primary" href="/auth/login">Повторить вход <ArrowRight size={16}/></a></div>;
  if (!session) return <div className="boot"><Brand />{error ? <><h1>Нет соединения</h1><p role="alert">{error}</p><button className="primary" onClick={loadSession}>Повторить <RefreshCw size={16}/></button></> : <><LoaderCircle className="spin" size={32}/><h1>Подключаем рабочую область</h1><p>Проверяем защищённую сессию Keycloak…</p></>}</div>;
  return <RateRequestSession.Provider value={session}><Workspace key={session.userId} session={session}/></RateRequestSession.Provider>;
}

function Brand() { return <Link className="brand" to="/" aria-label="АСУ ВП — главная"><span className="brand-mark" aria-hidden="true"><i/><i/><i/></span><span>АСУ<span className="brand-light"> ВП</span><small>ОНЛАЙН · РАБОЧЕЕ ПРОСТРАНСТВО</small></span></Link>; }

function Workspace({ session }: { session: Session }) {
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState<number | null>(null);
  const [mobile, setMobile] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [health, setHealth] = useState<Health | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [healthError, setHealthError] = useState('');
  const [query, setQuery] = useState('');
  const [access, setAccess] = useState<MyAccess | null>(null);
  const [rateNotices, setRateNotices] = useState<RateNotice[]>([]);
  const [accessError, setAccessError] = useState('');
  const [sessionStatus, setSessionStatus] = useState<'sign-in' | 'unavailable' | null>(null);
  useEffect(() => watchSessionActivity(session, setSessionStatus), [session]);
  const loadAccess = useCallback(async () => {
    try { setAccess(await request<MyAccess>('/bff/access/me')); setAccessError(''); }
    catch { setAccessError('Не удалось проверить права доступа.'); }
  }, []);
  useEffect(() => { void loadAccess(); const timer = setInterval(() => { if (!document.hidden) void loadAccess(); }, 15000); return () => clearInterval(timer); }, [loadAccess]);
  const canCalculate = access?.permissions.precalculations?.view === true;
  const canOpen = (path: string) => path === '/telemetry/api-startup' || path === '/telemetry/api-failures'
    ? session.canReadStartupJournal === true
    : path.startsWith('/administration/') ? access?.isAdministrator === true
    : path === '/settlements/tariff-calculator' ? canCalculate || rateNotices.length > 0
    : path === '/settlements/counterparties' ? access?.permissions.counterparties?.view === true
    : path === '/settlements/contracts' ? (access?.permissions['contracts.client']?.view || access?.permissions['contracts.partner']?.view) === true : true;
  const visibleMenus = navigationMenus.map(menu => ({ ...menu, groups: menu.groups.map(group => ({ ...group, links: group.links.filter(link => canOpen(link.path)) })).filter(group => group.links.length) })).filter(menu => menu.groups.length);
  const visiblePages = visibleMenus.flatMap(menu => menu.groups.flatMap(group => group.links));
  const menuSignature = visibleMenus.map(menu => menu.title).join('|');
  useEffect(() => { setOpen(null); }, [menuSignature]);
  const restrictedPage = pathname.startsWith('/settlements/') || pathname.startsWith('/administration/') ||
    pathname === '/telemetry/api-startup' || pathname === '/telemetry/api-failures';
  const contractTypes = [
    { id: 'client', title: 'Организации перевозок', resource: 'contracts.client' },
    { id: 'partner', title: 'С экспедиторами', resource: 'contracts.partner' },
  ].filter(type => access?.permissions[type.resource]?.view);
  const contractType = new URLSearchParams(search).get('type') ?? contractTypes[0]?.id;
  const selectedContract = contractTypes.find(type => type.id === contractType);
  const canRead = session.roles.includes('asu_telemetry_reader');
  const canWrite = session.roles.includes('asu_telemetry_writer');
  const current = pages.find(p => p.path === pathname);
  const isCounterpartyView = pathname === '/settlements/counterparties' && new URLSearchParams(search).has('counterpartyId');
  const refresh = useCallback(async () => {
    setLoading(true); setError(''); setHealthError('');
    await Promise.all([
      canRead ? request<Reading[]>('/bff/telemetry').then(setReadings).catch(e => setError(e.message)) : Promise.resolve(),
      sessionFetch('/bff/health').then(async response => {
        if (response.status !== 200 && response.status !== 503) throw new Error();
        const body = await response.json() as Health;
        if (!body.checks) throw new Error();
        setHealth(body);
      }).catch(() => { setHealth(null); setHealthError('Не удалось проверить состояние сервисов.'); }),
    ]);
    setLoading(false);
  }, [canRead]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { setOpen(null); setMobile(false); setQuery(''); }, [pathname]);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(null); setMobile(false); } };
    document.addEventListener('keydown', handler);
    return () => { document.removeEventListener('keydown', handler); if (closeTimer.current) clearTimeout(closeTimer.current); };
  }, []);
  const keepOpen = () => { if (closeTimer.current) clearTimeout(closeTimer.current); };
  const closeSoon = () => { closeTimer.current = setTimeout(() => setOpen(null), 160); };
  const stats = summarize(readings);
  const logout = () => {
    const form = document.createElement('form'); form.method = 'POST'; form.action = '/auth/logout';
    const input = document.createElement('input'); input.type = 'hidden'; input.name = '__RequestVerificationToken'; input.value = session.csrfToken;
    form.appendChild(input); document.body.appendChild(form); form.submit();
  };
  return <div className="app-shell">
    <header className="header"><div className="header-inner">
      <Brand/>
      <div className={'navigation ' + (mobile ? 'mobile-open' : '')} ref={navRef} onMouseEnter={keepOpen} onMouseLeave={closeSoon}
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(null); }}>
        <nav aria-label="Основная навигация">{visibleMenus.map((menu, index) => <button key={menu.title}
          className={'nav-trigger ' + (open === index ? 'is-open ' : '') + (menu.groups.some(group => group.links.some(link => link.path === pathname)) ? 'is-current' : '')}
          aria-expanded={open === index} aria-controls={'mega-' + index}
          onMouseEnter={() => { keepOpen(); setOpen(index); }} onClick={() => setOpen(index)}
          onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(index); setTimeout(() => navRef.current?.querySelector<HTMLAnchorElement>('#mega-' + index + ' a')?.focus(), 0); } }}>
          {menu.title}<ChevronDown size={14}/></button>)}</nav>
        {open !== null && visibleMenus[open] && <section id={'mega-' + open} className="mega-panel grouped-mega" data-groups={visibleMenus[open].groups.length} aria-label={visibleMenus[open].title}>
          <div className="mega-group-grid">{visibleMenus[open].groups.map((group, index) => <section className="mega-column" key={group.title} aria-labelledby={'mega-group-' + open + '-' + index}>
            <h2 id={'mega-group-' + open + '-' + index}>{group.title}</h2>
            <div className="mega-column-links">{group.links.map(link => <NavLink end={link.path === '/'} className="mega-section-link" to={link.path} key={link.path} onClick={() => setOpen(null)}>{link.title}</NavLink>)}</div>
          </section>)}</div>
        </section>}
      </div>
      <HeaderTools session={session} sections={visiblePages} onLogout={logout} mobile={mobile} onMobile={() => setMobile(!mobile)} onRateNotices={setRateNotices}/>
    </div></header>
    {open !== null && <button className="menu-scrim" aria-label="Закрыть меню" onClick={() => setOpen(null)} tabIndex={-1}/>}
    <main className={'main' + (isCounterpartyView ? ' main-business-cards' : '')}>
      {sessionStatus && <div className="notice error" role="alert">
        <span>{sessionStatus === 'sign-in' ? 'Сессия Keycloak завершилась. Для продолжения войдите снова.' : 'Не удалось обновить сессию. Повторите действие.'}</span>
        {sessionStatus === 'sign-in' && <button type="button" onClick={login}>Войти снова</button>}
      </div>}
      {!isCounterpartyView && <div className="breadcrumb"><Link to="/">Рабочее пространство</Link><ChevronRight size={13}/><span>{current?.title ?? 'Страница не найдена'}</span><span className="breadcrumb-date">{new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())}</span></div>}

      {!isCounterpartyView && <section className="page-heading"><div><span className="eyebrow">АСУ ВП / ОПЕРАТИВНЫЙ КОНТРОЛЬ</span><h1>{current?.title ?? 'Страница не найдена'}</h1><p>{pathname === '/' ? 'Данные, приборы и состояние системы — в одном пространстве.' : current?.description}</p></div>{!restrictedPage && <div className="page-actions"><button className="secondary" disabled={loading} onClick={() => void refresh()}><RefreshCw size={16} className={loading ? 'spin' : ''}/>Обновить</button><Link className={'primary ' + (!canWrite ? 'subtle-primary' : '')} to="/telemetry/new"><Plus size={17}/>Передать показание</Link></div>}</section>}
      {error && <div className="notice error" role="alert"><CircleHelp size={19}/><span>{error}</span><button onClick={() => void refresh()}>Повторить</button></div>}
      {!canRead && ['/', '/telemetry', '/analytics', '/meters'].includes(pathname) && <div className="notice"><ShieldCheck size={18}/><span>Для просмотра измерений необходима роль <strong>asu_telemetry_reader</strong>. Обратитесь к администратору.</span></div>}
      {pathname === '/' && <>
        <div className="stats-grid"><Metric title="Записей в выборке" value={loading ? '—' : String(stats.count)} icon={Database} note="Последние 10 записей API"/><Metric title="Приборов в выборке" value={loading ? '—' : String(stats.meters)} icon={Radio} note="Уникальные идентификаторы"/><Metric title="Последнее показание" value={stats.latest ? number(stats.latest.value) : '—'} icon={Gauge} note={stats.latest ? stats.latest.meterId + ' · ' + formatTime(stats.latest.timestamp) : 'Показания ещё не получены'}/><Metric title="Состояние системы" value={health ? health.status === 'Healthy' ? 'В норме' : 'Внимание' : '—'} icon={Activity} note={healthError || 'Проверка PostgreSQL и Keycloak'} status={health?.status === 'Healthy'}/></div>
        <div className="content-grid"><div className="main-column"><Chart readings={readings}/><ReadingsTable readings={readings} loading={loading} compact query=""/></div><aside className="side-column"><QuickActions/><SystemCard health={health} error={healthError}/><div className="access-note"><ShieldCheck size={23}/><h3>Защищённое пространство</h3><p>Вход выполнен через Keycloak. Все действия доступны в соответствии с вашими ролями.</p><Link to="/access">Посмотреть мой доступ <ArrowRight size={15}/></Link></div></aside></div>
      </>}
      {pathname === '/telemetry' && <section className="card"><div className="section-heading"><div><h2>Журнал измерений</h2><p>Последние 10 записей, полученных сервером</p></div><div className="table-tools"><label className="search"><Search size={16}/><input placeholder="Найти прибор…" aria-label="Поиск по прибору" value={query} onChange={e => setQuery(e.target.value)}/></label><button className="secondary" disabled={!readings.length} onClick={() => exportCsv(readings)}><Download size={15}/>CSV</button></div></div><ReadingsTable readings={readings} loading={loading} query={query}/></section>}
      {pathname === '/telemetry/new' && <ReadingForm csrfToken={session.csrfToken} canWrite={canWrite} onSaved={refresh}/>}
      {(pathname === '/telemetry/api-startup' || pathname === '/telemetry/api-failures') && session.canReadStartupJournal &&
        <ApiStartupJournal key={pathname} failures={pathname === '/telemetry/api-failures'}/>}
      {pathname === '/analytics' && <><div className="notice"><BarChart3 size={18}/><span>График построен по последним 10 записям. Разные приборы отображаются отдельно; единицы измерения API не передаёт.</span></div><Chart readings={readings}/></>}
      {pathname === '/meters' && <section className="card"><div className="section-heading"><div><h2>Приборы в выборке</h2><p>Это приборы из последних 10 записей, а не полный реестр оборудования.</p></div><Radio size={21}/></div><div className="meter-grid">{[...new Set(readings.map(r => r.meterId))].map(id => { const items = readings.filter(r => r.meterId === id); return <div className="meter-card" key={id}><span className="menu-icon"><Radio size={20}/></span><h3>{id}</h3><p>{items.length} записей в выборке</p><strong>{number(items[0].value)}</strong><small>Последнее полученное показание</small></div>; })}</div>{!readings.length && <Empty title="Приборы ещё не появились" text="Они появятся здесь после получения телеметрии."/>}</section>}
      {pathname === '/system' && <div className="two-column"><SystemCard health={health} error={healthError}/><section className="card information"><span className="menu-icon"><Server size={22}/></span><h2>Подключённый контур</h2><dl><dt>Система авторизации</dt><dd>Keycloak / asuvp</dd><dt>Сервер данных</dt><dd>AsuVPApi</dd><dt>Транспорт</dt><dd>HTTPS · серверная сессия</dd></dl><p>Проверка готовности отражает доступность PostgreSQL и Keycloak со стороны API.</p></section></div>}
      {pathname === '/access' && <section className="card access-page"><span className="avatar large">{initials(session.name)}</span><div><span className="eyebrow">ПРОФИЛЬ ПОЛЬЗОВАТЕЛЯ</span><h2>{session.name}</h2><p>{session.username}</p><a className="secondary password-button" href="/auth/change-password"><ShieldCheck size={16}/>Сменить пароль в Keycloak</a><h3>Назначенные роли</h3><div className="role-list">{session.roles.map(role => <span className="role" key={role}><ShieldCheck size={14}/>{role}</span>)}</div><div className="permission-list"><p><span className={canRead ? 'good' : 'muted'}>{canRead ? <Check size={17}/> : <X size={17}/>}</span>Чтение телеметрии</p><p><span className={canWrite ? 'good' : 'muted'}>{canWrite ? <Check size={17}/> : <X size={17}/>}</span>Передача показаний</p></div><button className="secondary" onClick={logout}><LogOut size={16}/>Завершить сессию</button></div></section>}
      {pathname === '/settlements/counterparties' && canOpen(pathname) && (new URLSearchParams(search).get('counterpartyId') ? <CounterpartyWindow key={search} id={new URLSearchParams(search).get('counterpartyId')!}/> : <Counterparties/>)}
      {pathname === '/settlements/tariff-calculator' && canOpen(pathname) && <TariffCalculator canCalculate={canCalculate} rateNotices={rateNotices}/>}
      {pathname.startsWith('/rate-review/') && <RateReviewPage key={pathname} id={pathname.slice('/rate-review/'.length)}/>}
      {pathname === '/settlements/contracts' && canOpen(pathname) && <section className="card contract-section"><nav className="contract-type-tabs" aria-label="Типы договоров">{contractTypes.map(type => <Link className={type.id === contractType ? 'active' : ''} key={type.id} to={'/settlements/contracts?type=' + type.id}>{type.title}</Link>)}</nav>{selectedContract ? <Contracts type={selectedContract.id}/> : <div className="business-placeholder"><ShieldCheck size={32}/><h2>Нет доступа к этому типу договоров</h2><p>Выберите разрешённый тип или обратитесь к администратору.</p></div>}</section>}
      {restrictedPage && !access && <div className="notice"><LoaderCircle size={17} className="spin"/>{accessError || 'Проверяем права доступа…'}</div>}
      {restrictedPage && access && !canOpen(pathname) && <section className="card business-placeholder"><ShieldCheck size={32}/><h2>Доступ закрыт</h2><p>У вашей учётной записи нет права на просмотр этого раздела. Обратитесь к администратору.</p></section>}
      {pathname === '/administration/access' && access?.isAdministrator && <AccessSettings session={session}/>}
      {pathname === '/administration/approvers' && access?.isAdministrator && <ApproverSettings session={session}/>}
      {!current && <Empty title="Страница не найдена" text="Выберите раздел в верхнем меню."/>}
    </main>
  </div>;
}

function Metric({ title, value, note, icon: Icon, status }: { title: string; value: string; note: string; icon: LucideIcon; status?: boolean }) {
  return <section className="metric"><div className="metric-top"><span>{title}</span><Icon size={18}/></div><div className={'metric-value ' + (status ? 'good' : '')}>{status && <span className="status-dot"/>}{value}</div><p>{note}</p></section>;
}
function Empty({ title, text }: { title: string; text: string }) { return <div className="empty"><Database size={29}/><h3>{title}</h3><p>{text}</p></div>; }

function Chart({ readings }: { readings: Reading[] }) {
  const ids = [...new Set(readings.map(r => r.meterId))];
  const [selected, setSelected] = useState('');
  const id = ids.includes(selected) ? selected : ids[0] ?? '';
  const points = readings.filter(r => r.meterId === id).sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  const values = points.map(r => r.value);
  const low = Math.min(...values), high = Math.max(...values), range = high - low || Math.abs(high) * .1 || 1;
  const coord = points.map((r, i) => [40 + i * 660 / Math.max(points.length - 1, 1), 180 - (r.value - low) * 130 / range]);
  const line = coord.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' ');
  return <section className="card chart-card"><div className="section-heading"><div><h2>Динамика показаний <span className="label">ТЕЛЕМЕТРИЯ</span></h2><p>Измерения по времени снятия показаний</p></div>{ids.length > 0 && <label className="meter-select"><Radio size={14}/><select aria-label="Прибор для графика" value={id} onChange={e => setSelected(e.target.value)}>{ids.map(m => <option key={m}>{m}</option>)}</select></label>}</div>
    {!points.length ? <Empty title="Здесь будет динамика измерений" text="Передайте первое показание, чтобы увидеть данные."/> : <><div className="chart-meta"><span className="chart-legend"/><strong>{id}</strong><span>{points.length} измерений в выборке</span></div><svg className="chart" viewBox="0 0 740 230" role="img" aria-label={`График показаний прибора ${id}`}><defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#92c316" stopOpacity=".16"/><stop offset="100%" stopColor="#92c316" stopOpacity="0"/></linearGradient></defs>{[50, 115, 180].map(y => <line key={y} x1="40" y1={y} x2="700" y2={y} stroke="#edf0ef" strokeDasharray="4 5"/>)}<path d={line + ` L${coord.at(-1)![0]},195 L40,195 Z`} fill="url(#fill)"/><path d={line} stroke="#92c316" strokeWidth="2.5" fill="none" strokeLinejoin="round"/>{coord.map(([x,y], i) => <g key={points[i].id}><circle cx={x} cy={y} r="4.5" fill="#92c316" stroke="white" strokeWidth="2"/><title>{formatTime(points[i].timestamp)}: {number(points[i].value)}</title></g>)}<text x="40" y="220" className="chart-label">{formatTime(points[0].timestamp)}</text>{points.length > 1 && <text x="700" y="220" textAnchor="end" className="chart-label">{formatTime(points.at(-1)!.timestamp)}</text>}<text x="700" y="32" textAnchor="end" className="chart-label">Мин. {number(low)} · Макс. {number(high)}</text></svg>{points.length < 2 && <p className="chart-footnote">Для линии динамики нужно минимум два показания одного прибора.</p>}</>}
  </section>;
}

function ReadingsTable({ readings, loading, compact = false, query }: { readings: Reading[]; loading: boolean; compact?: boolean; query: string }) {
  const filtered = readings.filter(r => r.meterId.toLowerCase().includes(query.toLowerCase()));
  const rows = compact ? filtered.slice(0, 5) : filtered;
  const table = <>{loading ? <div className="empty"><LoaderCircle size={24} className="spin"/><p>Получаем показания…</p></div> : !rows.length ? <Empty title={query ? 'Ничего не найдено' : 'Показаний пока нет'} text={query ? 'Попробуйте другой идентификатор прибора.' : 'Новые измерения появятся здесь после сохранения в API.'}/> : <div className="table-scroll"><table><thead><tr><th>Прибор</th><th>Время измерения</th><th className="numeric">Значение</th><th>Получено сервером</th></tr></thead><tbody>{rows.map(r => <tr key={r.id}><td><span className="table-meter"><span className="table-icon"><Radio size={15}/></span>{r.meterId}</span></td><td>{formatTime(r.timestamp)}</td><td className="numeric value-cell">{number(r.value)}</td><td><span className="received"><Check size={13}/>{formatTime(r.receivedAt)}</span></td></tr>)}</tbody></table></div>}</>;
  return compact ? <section className="card"><div className="section-heading"><div><h2>Последние показания</h2><p>Новые записи из вашего контура</p></div><Link className="text-link" to="/telemetry">Весь журнал <ArrowRight size={15}/></Link></div>{table}<div className="table-caption"><span>Показано {rows.length} из {readings.length} полученных записей</span><span><ShieldCheck size={13}/>Данные API</span></div></section> : table;
}

function QuickActions() { return <section className="card quick-card"><h2>Быстрые действия</h2>{[
  { title: 'Передать показание', note: 'Новое измерение в систему', icon: Plus, path: '/telemetry/new' },
  { title: 'Открыть журнал', note: 'Просмотр записей телеметрии', icon: FileText, path: '/telemetry' },
  { title: 'Проверить сервисы', note: 'Состояние подключений', icon: SlidersHorizontal, path: '/system' },
].map(({title, note, icon: Icon, path}) => <Link key={path} to={path} className="quick-link"><span className="menu-icon"><Icon size={19}/></span><span><strong>{title}</strong><small>{note}</small></span><ChevronRight size={16}/></Link>)}</section>; }

function SystemCard({ health, error }: { health: Health | null; error: string }) {
  return <section className="card system-card"><div className="section-heading"><h2>Состояние сервисов</h2><span className={'tiny-dot ' + (health?.status === 'Healthy' ? 'healthy' : '')}/></div>{error && <p className="inline-error">{error}</p>}{[['Postgres_DB','База данных', Database], ['Keycloak_Availability','Авторизация', ShieldCheck]].map(([key, label, Icon]) => { const state = health?.checks[key as string]; const Component = Icon as LucideIcon; return <div className="service-row" key={key as string}><Component size={17}/><span>{label as string}</span><span className={'service-status ' + (state === 'Healthy' ? 'good' : '')}>{state === 'Healthy' ? <><span/>Доступна</> : state ? 'Недоступна' : 'Не проверена'}</span></div>; })}<p className="system-foot"><Clock3 size={13}/>Обновляется при загрузке и вручную</p></section>;
}

function ReadingForm({ csrfToken, canWrite, onSaved }: { csrfToken: string; canWrite: boolean; onSaved: () => Promise<void> }) {
  const [id, setId] = useState(() => crypto.randomUUID());
  const [meter, setMeter] = useState('');
  const [value, setValue] = useState('');
  const [time, setTime] = useState(() => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset()*60000).toISOString().slice(0, 16); });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<Reading | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setPending(true);
    try {
      const result = await request<Reading>('/bff/telemetry', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrfToken }, body: JSON.stringify({ id, meterId: meter.trim(), value: Number(value), timestamp: new Date(time).toISOString() }) });
      setSaved(result); await onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось сохранить показание.'); }
    finally { setPending(false); }
  };
  if (!canWrite) return <section className="card form-card"><Empty title="Требуется право на запись" text="Для передачи показаний администратор должен назначить вам роль asu_telemetry_writer."/><Link className="secondary" to="/access">Посмотреть мои роли <ArrowRight size={16}/></Link></section>;
  if (saved) return <section className="card form-card success-card"><span className="success-icon"><Check size={28}/></span><h2>Показание сохранено</h2><p>Прибор {saved.meterId} · значение {number(saved.value)}</p><code>{saved.id}</code><div className="form-actions"><Link className="secondary" to="/telemetry">Открыть журнал</Link><button className="primary" onClick={() => { setSaved(null); setId(crypto.randomUUID()); setValue(''); }}>Ещё показание <Plus size={16}/></button></div></section>;
  return <div className="form-layout"><section className="card form-card"><h2>Новое измерение</h2><p>Заполните данные прибора. Время получения сервер запишет автоматически.</p><form onSubmit={submit}><label>Идентификатор прибора<input required maxLength={128} placeholder="Например, meter-001" value={meter} onChange={e => setMeter(e.target.value)} disabled={pending}/></label><div className="form-row"><label>Значение<input required type="number" step="any" placeholder="0,00" value={value} onChange={e => setValue(e.target.value)} disabled={pending}/></label><label>Время измерения<input required type="datetime-local" value={time} onChange={e => setTime(e.target.value)} disabled={pending}/><small>Время вашего устройства; в API передаётся UTC.</small></label></div><label className="readonly-label">Идентификатор сообщения<code>{id}</code></label>{error && <div className="notice error" role="alert">{error}</div>}<div className="form-actions"><Link className="secondary" to="/telemetry">Отмена</Link><button type="submit" className="primary" disabled={pending || !meter.trim()}>{pending ? <LoaderCircle size={16} className="spin"/> : <ArrowUpRight size={16}/>}Сохранить показание</button></div></form></section><aside className="form-hint"><ShieldCheck size={25}/><h3>Без повторных записей</h3><p>При сетевой ошибке повторите отправку. Идентификатор сообщения сохранится, поэтому сервер не создаст дубликат.</p><p>После успешного сохранения следующее показание получает новый идентификатор.</p></aside></div>;
}

function exportCsv(readings: Reading[]) {
  const escape = (v: string | number) => '"' + String(v).replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""') + '"';
  const csv = '\uFEFF' + ['Прибор;Время измерения;Значение;Получено сервером;ID', ...readings.map(r => [r.meterId, r.timestamp, r.value, r.receivedAt, r.id].map(escape).join(';'))].join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = 'asuvp-telemetry.csv'; a.click(); URL.revokeObjectURL(url);
}
