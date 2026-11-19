import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Bell, Check, CheckCheck, ChevronDown, CircleHelp, ExternalLink, Info, KeyRound, LoaderCircle, LogOut, Mail, Menu, MessageCircle, Search, Send, ShieldCheck, X } from 'lucide-react';
import { initials, request, type Session } from './api';
import type { ReviewStatus } from './TariffCalculator';
import { feedbackMailto, searchSections, sectionHelp, type Section } from './portal-tools';
import './header-tools.css';

type Notice = { id: number | string; title: string; text: string; link: string; read: boolean; createdAt: string };
export type RateNotice = { id: string; createdAt: string; read: boolean; cancelled?: boolean; status: 'pending' | 'approved' | 'rejected'; role: 'reviewer' | 'approver'; calculationId?: string; actor?: string; calculationStatus?: ReviewStatus };
const allRateNotices = '00000000-0000-0000-0000-000000000000';
type Snapshot = { notices: Notice[]; unreadChat: number; unreadNotifications: number; feedbackEmail: string };
type Message = { sequence: number; id: string; authorId: string; authorName: string; text: string; createdAt: string };
type Panel = 'search' | 'chat' | 'notifications' | 'help' | 'feedback' | 'about';
const date = (value: string) => new Date(value).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });

export default function HeaderTools({ session, sections, onLogout, mobile, onMobile, onRateNotices }: {
  session: Session; sections: Section[]; onLogout: () => void; mobile: boolean; onMobile: () => void;
  onRateNotices: (notices: RateNotice[]) => void;
}) {
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);
  const navigate = useNavigate();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [profile, setProfile] = useState(false);
  const [portalSnapshot, setPortalSnapshot] = useState<Snapshot | null>(null);
  const [rateSnapshot, setRateSnapshot] = useState<RateNotice[] | null>(null);
  const [portalError, setPortalError] = useState(false);
  const [rateError, setRateError] = useState(false);
  const [writeError, setError] = useState('');
  const portalQuery = useRef(0);
  const rateQuery = useRef(0);
  const [draft, setDraft] = useState('');
  const draftId = useRef(crypto.randomUUID());
  const opener = useRef<HTMLElement | null>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const section = sections.find(s => s.path === pathname) ?? { path: pathname, title: 'Рабочая область', description: '' };
  const post = useCallback(<T,>(path: string, body: unknown) => request<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': session.csrfToken }, body: JSON.stringify(body) }), [session.csrfToken]);
  const refreshPortal = useCallback(async () => {
    const query = ++portalQuery.current;
    try {
      const data = await request<Snapshot>('/bff/portal/snapshot', { signal: AbortSignal.timeout(10000) });
      if (query === portalQuery.current) { setPortalSnapshot(data); setPortalError(false); }
    } catch { if (query === portalQuery.current) setPortalError(true); }
  }, []);
  const refreshRates = useCallback(async () => {
    const query = ++rateQuery.current;
    try {
      const data = await request<RateNotice[]>('/bff/rate-approvals/notices', { signal: AbortSignal.timeout(4000) });
      if (query === rateQuery.current) {
        setRateSnapshot(data);
        onRateNotices(data.filter(notice => !notice.calculationId));
        setRateError(false);
      }
    } catch { if (query === rateQuery.current) setRateError(true); }
  }, [onRateNotices]);
  const refresh = useCallback(async () => {
    setError('');
    await Promise.all([refreshPortal(), refreshRates()]);
  }, [refreshPortal, refreshRates]);
  const error = writeError || (portalError || rateError ? 'Не удалось загрузить часть уведомлений.' : '');
  const snapshot = useMemo(() => {
    if (!portalSnapshot && !rateSnapshot) return null;
    const data = portalSnapshot ?? { notices: [], unreadChat: 0, unreadNotifications: 0, feedbackEmail: '' };
    const rateNotices = rateSnapshot?.filter(notice => !notice.cancelled) ?? [];
    const notices = [...data.notices, ...rateNotices.map(notice => notice.calculationId ? {
      ...notice,
      title: notice.role === 'approver' ? 'Результат утверждения расчёта' : 'Результат согласования расчёта',
      text: (notice.actor ?? 'Участник') + ' — ' + (notice.status === 'pending'
        ? (notice.role === 'approver' ? 'утверждение отозвано' : 'согласование отозвано')
        : notice.status === 'rejected' ? 'скидка отклонена'
          : notice.role === 'approver' ? 'скидка утверждена' : 'скидка согласована') + '.',
      link: '/rate-review/' + notice.calculationId,
    } : ({
      ...notice, title: notice.role === 'approver' ? 'Утверждение расчёта ставки' : 'Согласование расчёта ставки',
      text: notice.status === 'pending' ? 'Требуется решение по скидке.' : notice.status === 'approved'
        ? (notice.role === 'approver' ? 'Скидка утверждена.' : 'Скидка согласована.') : 'Скидка отклонена.',
      link: '/rate-review/' + notice.id,
    }))].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return { ...data, notices, unreadNotifications: data.unreadNotifications + rateNotices.filter(notice => !notice.read).length };
  }, [portalSnapshot, rateSnapshot]);
  const open = useCallback((next: Panel) => {
    if (!(document.activeElement as HTMLElement)?.closest('[role="dialog"]')) opener.current = next === 'about' ? profileRef.current?.querySelector('.profile-trigger') ?? null : document.activeElement as HTMLElement;
    if (next === 'notifications') void refresh();
    setProfile(false);
    setPanel(next);
  }, [refresh]);
  useEffect(() => {
    void refresh();
    const portalTimer = setInterval(() => { if (!document.hidden) void refreshPortal(); }, 15000);
    const ratesTimer = setInterval(() => { if (!document.hidden) void refreshRates(); }, 5000);
    const onVisible = () => { if (!document.hidden) void refreshRates(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(portalTimer);
      clearInterval(ratesTimer);
      document.removeEventListener('visibilitychange', onVisible);
      portalQuery.current++;
      rateQuery.current++;
    };
  }, [refresh, refreshPortal, refreshRates]);
  useEffect(() => {
    if (previousPath.current !== pathname && previousPath.current.startsWith('/rate-review/')) void refresh();
    previousPath.current = pathname;
  }, [pathname, refresh]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); open('search'); }
      if (e.key === 'Escape') setProfile(false);
    };
    const outside = (e: MouseEvent) => { if (!profileRef.current?.contains(e.target as Node)) setProfile(false); };
    document.addEventListener('keydown', handler); document.addEventListener('mousedown', outside);
    return () => { document.removeEventListener('keydown', handler); document.removeEventListener('mousedown', outside); };
  }, [open]);
  const badge = (count: number) => count > 0 ? <span className="tool-badge">{count > 99 ? '99+' : count}</span> : null;
  const markNotice = async (id: number | string) => {
    const writes = [];
    if (typeof id === 'number') writes.push(post('/bff/portal/notifications/' + id + '/read', {}));
    if (typeof id === 'string' || id === 0) writes.push(post('/bff/rate-approvals/notices/' + (id || allRateNotices), {}));
    await Promise.all(writes);
    await refresh();
  };
  const titles: Record<Panel, string> = { about: 'О программе', search: 'Поиск по разделам', chat: 'Общий чат', notifications: 'Уведомления', help: 'Справка по разделу', feedback: 'Обратная связь' };
  return <>
    <div className="header-right portal-toolbar">
      <button className="section-search-button" aria-label="Поиск по разделам" title="Поиск по разделам (Ctrl+K)" onClick={() => open('search')}><Search size={18}/><span>Найти раздел</span><kbd>Ctrl K</kbd></button>
      <button className="tool-button" aria-label={'Сообщения чата, непрочитанных: ' + (snapshot?.unreadChat ?? 0)} title="Сообщения чата" onClick={() => open('chat')}><MessageCircle size={21}/>{badge(snapshot?.unreadChat ?? 0)}</button>
      <button className="tool-button" aria-label={'Уведомления, непрочитанных: ' + (snapshot?.unreadNotifications ?? 0)} title="Уведомления" onClick={() => open('notifications')}><Bell size={21}/>{badge(snapshot?.unreadNotifications ?? 0)}</button>
      <button className="tool-button" aria-label="Справка по текущему разделу" title="Справка по разделу" onClick={() => open('help')}><CircleHelp size={21}/></button>
      <button className="tool-button" aria-label="Обратная связь" title="Обратная связь" onClick={() => open('feedback')}><Mail size={21}/></button>
      <div className="toolbar-divider"/>
      <div className="profile-menu" ref={profileRef} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setProfile(false); }}>
        <button className="profile-trigger" aria-label={'Профиль пользователя: ' + session.name} aria-expanded={profile} aria-controls="profile-dropdown" onClick={() => setProfile(!profile)}><span className="profile-name">{session.name}</span><span className="avatar">{initials(session.name)}</span><ChevronDown size={13}/></button>
        {profile && <div className="profile-dropdown" id="profile-dropdown"><strong>{session.name}</strong><small>{session.username}</small><Link to="/access" onClick={() => setProfile(false)}><ShieldCheck size={16}/>Мой профиль</Link><a href="/auth/change-password"><KeyRound size={16}/>Сменить пароль<KeyRound className="profile-link-end" size={12}/></a><button onClick={() => open('about')}><Info size={16}/>{titles.about}</button><button onClick={onLogout}><LogOut size={16}/>Выйти из приложения</button></div>}
      </div>
      <button className="icon-button mobile-toggle" aria-label="Открыть меню" aria-expanded={mobile} onClick={onMobile}>{mobile ? <X/> : <Menu/>}</button>
    </div>
    {panel && <Dialog title={titles[panel]} onClose={() => setPanel(null)} opener={opener} wide={panel === 'search'}>
      {panel === 'search' && <SectionSearch sections={sections} onSelect={path => { setPanel(null); navigate(path); }}/>} 
      {panel === 'chat' && <ChatPanel session={session} post={post} refresh={refresh} draft={draft} setDraft={setDraft} draftId={draftId}/>}
      {panel === 'notifications' && <div className="notification-panel"><div className="panel-subheading"><span>{snapshot?.unreadNotifications ?? 0} непрочитанных</span><button disabled={!snapshot?.unreadNotifications} onClick={() => void markNotice(0).catch(() => setError('Не удалось отметить уведомления.'))}><CheckCheck size={15}/>Прочитать все</button></div>{error && <p className="tool-error" role="alert">{error}<button onClick={() => void refresh()}>Повторить</button></p>}{!snapshot ? <Loading/> : !snapshot.notices.length ? <PanelEmpty title="Уведомлений пока нет" text="Здесь появятся новые сообщения чата и подтверждения сохранения показаний."/> : snapshot.notices.map(notice => <button className={'notification-item ' + (!notice.read ? 'unread' : '')} key={notice.id} onClick={() => { void markNotice(notice.id).catch(() => setError('Не удалось отметить уведомление.')); if (notice.link === '/?panel=chat') open('chat'); else { setPanel(null); navigate(notice.link); } }}><span className="notice-indicator"/><span><strong>{notice.title}</strong><p>{notice.text}</p><time>{date(notice.createdAt)}</time></span><ArrowRight size={15}/></button>)}</div>}
      {panel === 'help' && <div className="help-panel"><span className="panel-eyebrow">ТЕКУЩИЙ РАЗДЕЛ</span><h3>{sectionHelp[pathname]?.title ?? section.title}</h3><p>{sectionHelp[pathname]?.text ?? section.description}</p><ol>{(sectionHelp[pathname]?.steps ?? ['Выберите раздел в основном меню.']).map(step => <li key={step}>{step}</li>)}</ol><div className="help-tip"><Search size={19}/><p>Быстро найти другой раздел можно через поиск в шапке или сочетание <kbd>Ctrl K</kbd>.</p></div><button className="secondary" onClick={() => open('feedback')}><Mail size={16}/>Сообщить о проблеме</button></div>}
      {panel === 'about' && <AboutPanel applicationVersion={session.applicationVersion}/>}
      {panel === 'feedback' && <FeedbackPanel section={section} session={session} defaultEmail={snapshot?.feedbackEmail ?? ''}/>}
    </Dialog>}
  </>;
}

function Dialog({ title, children, onClose, opener, wide }: { title: string; children: ReactNode; onClose: () => void; opener: RefObject<HTMLElement | null>; wide?: boolean }) {
  const container = useRef<HTMLElement>(null);
  const titleId = useId();
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const root = document.getElementById('root');
    const previousOverflow = document.body.style.overflow;
    if (root) root.inert = true;
    document.body.style.overflow = 'hidden';
    const focus = container.current?.querySelector<HTMLElement>('[data-initial-focus]') ?? container.current?.querySelector<HTMLElement>('button');
    focus?.focus();
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); close.current(); }
      if (event.key === 'Tab') {
        const all = Array.from(container.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input,textarea,select,[tabindex="0"]') ?? []).filter(el => el.offsetParent !== null);
        if (!all.length) return;
        if (event.shiftKey && document.activeElement === all[0]) { event.preventDefault(); all.at(-1)?.focus(); }
        else if (!event.shiftKey && document.activeElement === all.at(-1)) { event.preventDefault(); all[0].focus(); }
      }
    };
    document.addEventListener('keydown', handler);
    return () => { document.removeEventListener('keydown', handler); document.body.style.overflow = previousOverflow; if (root) root.inert = false; opener.current?.focus(); };
  }, [opener, title]);
  return createPortal(<div className={'tools-overlay ' + (wide ? 'search-overlay' : '')}><button className="tools-backdrop" tabIndex={-1} aria-label="Закрыть панель" onClick={onClose}/><section className="tools-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={container}><header><h2 id={titleId}>{title}</h2><button className="icon-button" aria-label="Закрыть" onClick={onClose}><X size={20}/></button></header><div className="tools-dialog-body">{children}</div></section></div>, document.body);
}
function AboutPanel({ applicationVersion }: { applicationVersion?: string }) {
  const [apiVersion, setApiVersion] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void request<{ version?: string }>('/bff/api-version', { signal: controller.signal, cache: 'no-store' })
      .then(result => setApiVersion(result.version || 'недоступна'))
      .catch(() => { if (!controller.signal.aborted) setApiVersion('недоступна'); });
    return () => controller.abort();
  }, []);
  return <div className="help-panel"><h3>АСУ ВП</h3><p>Версия приложения: {applicationVersion ?? 'недоступна'}</p><p aria-live="polite">Версия API: {apiVersion ?? 'загрузка…'}</p></div>;
}

function Loading() { return <div className="tool-loading"><LoaderCircle className="spin" size={22}/><span>Загрузка…</span></div>; }
function PanelEmpty({ title, text }: { title: string; text: string }) { return <div className="panel-empty"><Bell size={30}/><h3>{title}</h3><p>{text}</p></div>; }

function SectionSearch({ sections, onSelect }: { sections: Section[]; onSelect: (path: string) => void }) {
  const [query, setQuery] = useState(''); const [active, setActive] = useState(0);
  const results = searchSections(sections, query);
  return <div className="section-search-panel"><label className="global-search-input"><Search size={21}/><input data-initial-focus placeholder="Название или назначение раздела…" aria-label="Поиск раздела" value={query} onChange={e => { setQuery(e.target.value); setActive(0); }} onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => Math.min(i + 1, results.length - 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(i - 1, 0)); } if (e.key === 'Enter' && results[active]) onSelect(results[active].path); }}/><kbd>Esc</kbd></label><div className="search-results">{!results.length ? <PanelEmpty title="Раздел не найден" text="Попробуйте другое название или более короткий запрос."/> : results.map((section, index) => <button className={index === active ? 'selected' : ''} key={section.path} onClick={() => onSelect(section.path)}><span><strong>{section.title}</strong><small>{section.description}</small></span><ArrowRight size={17}/></button>)}</div><div className="search-hint">↑ ↓ Выбрать <span>Enter Открыть</span><span>{results.length} разделов</span></div></div>;
}

type Post = <T>(path: string, body: unknown) => Promise<T>;
function ChatPanel({ session, post, refresh, draft, setDraft, draftId }: { session: Session; post: Post; refresh: () => Promise<void>; draft: string; setDraft: (text: string) => void; draftId: RefObject<string> }) {
  const [messages, setMessages] = useState<Message[] | null>(null); const [pending, setPending] = useState(false); const [error, setError] = useState('');
  const list = useRef<HTMLDivElement>(null); const last = useRef(0);
  const load = useCallback(async () => {
    try {
      const data = await request<Message[]>('/bff/portal/chat'); setMessages(data); setError('');
      const through = data.at(-1)?.sequence ?? 0;
      if (through > last.current) { last.current = through; await post('/bff/portal/chat/read', { through }); await refresh(); requestAnimationFrame(() => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' })); }
    } catch { setError('Не удалось загрузить чат. Повторите попытку.'); }
  }, [post, refresh]);
  useEffect(() => { void load(); const timer = setInterval(() => { if (!document.hidden) void load(); }, 5000); return () => clearInterval(timer); }, [load]);
  const send = async (event: FormEvent) => {
    event.preventDefault(); if (!draft.trim() || pending) return;
    setPending(true); setError('');
    try { await post('/bff/portal/chat', { id: draftId.current, text: draft }); setDraft(''); draftId.current = crypto.randomUUID(); await load(); }
    catch { setError('Не удалось отправить сообщение. Повторите отправку: дубликат не создастся.'); }
    finally { setPending(false); }
  };
  return <div className="chat-panel"><div className="chat-description"><MessageCircle size={17}/><span>Общий чат пользователей · последние 100 сообщений</span></div>{error && <p className="tool-error" role="alert">{error}<button onClick={() => void load()}>Повторить</button></p>}<div className="chat-messages" ref={list} aria-live="polite" aria-label="Сообщения общего чата">{!messages ? <Loading/> : !messages.length ? <PanelEmpty title="Начните общение" text="Сообщения видны всем пользователям приложения. Не публикуйте пароли и другие секреты."/> : messages.map(message => <article key={message.id} className={'chat-message ' + (message.authorId === session.userId ? 'own' : '')}><div><strong>{message.authorName}</strong><time>{date(message.createdAt)}</time></div><p>{message.text}</p></article>)}</div><form className="chat-composer" onSubmit={send}><label className="sr-only" htmlFor="chat-draft">Сообщение</label><textarea data-initial-focus id="chat-draft" maxLength={2000} rows={3} placeholder="Напишите сообщение…" value={draft} disabled={pending} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}/><div><span>Enter — отправить · Shift+Enter — новая строка</span><button className="primary" type="submit" disabled={pending || !draft.trim()}>{pending ? <LoaderCircle size={16} className="spin"/> : <Send size={16}/>}Отправить</button></div></form></div>;
}

function FeedbackPanel({ section, session, defaultEmail }: { section: Section; session: Session; defaultEmail: string }) {
  const [email, setEmail] = useState(defaultEmail); const [subject, setSubject] = useState('Обратная связь: ' + section.title); const [text, setText] = useState(''); const [opened, setOpened] = useState(false);
  const compose = (event: FormEvent) => {
    event.preventDefault();
    const body = `${text}\n\nРаздел: ${section.title}\nАдрес: ${window.location.origin}${section.path}\nПользователь: ${session.name} (${session.username ?? ''})`;
    window.location.href = feedbackMailto(email, subject, body); setOpened(true);
  };
  return <form className="feedback-panel" onSubmit={compose}><p>Откроется установленная почтовая программа. Проверьте письмо и отправьте его в ней.</p><label>Получатель<input data-initial-focus type="email" required maxLength={254} placeholder="support@company.ru" value={email} onChange={e => setEmail(e.target.value)}/></label><label>Тема<input required maxLength={160} value={subject} onChange={e => setSubject(e.target.value)}/></label><label>Сообщение<textarea required maxLength={4000} rows={7} placeholder="Опишите вопрос или проблему…" value={text} onChange={e => setText(e.target.value)}/></label><div className="feedback-context"><CircleHelp size={16}/><span>К письму добавятся название раздела, его адрес и имя пользователя. Пароли и токены не передаются.</span></div>{opened && <p className="feedback-opened" role="status">Если почтовая программа не открылась, настройте приложение по умолчанию для ссылок mailto. Отправка письма выполняется в почтовой программе.</p>}<button className="primary" type="submit"><Mail size={16}/>Открыть письмо<ExternalLink size={13}/></button></form>;
}
