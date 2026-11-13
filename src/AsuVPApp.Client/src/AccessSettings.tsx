import { useEffect, useState } from 'react';
import { Check, LoaderCircle, Save, ShieldCheck, Users } from 'lucide-react';
import { request, type Session } from './api';
import './access-settings.css';

export type Permission = { view: boolean; edit: boolean; delete: boolean };
export type MyAccess = { isAdministrator: boolean; permissions: Record<string, Permission> };
type UserAccess = { user: { id: string; name: string; username: string }; version: number; permissions: Record<string, Permission> };
type Settings = { users: UserAccess[]; resources: { id: string; name: string; group: string }[] };

export default function AccessSettings({ session }: { session: Session }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [selected, setSelected] = useState('');
  const [draft, setDraft] = useState<Record<string, Permission>>({});
  const [version, setVersion] = useState(0);
  const [pending, setPending] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const select = (value: UserAccess) => { setSelected(value.user.id); setVersion(value.version); setDraft(structuredClone(value.permissions)); setDirty(false); setSaved(false); setError(''); };
  const load = async () => {
    try { const data = await request<Settings>('/bff/admin/access/'); setSettings(data); if (data.users[0]) select(data.users[0]); }
    catch (e) { setError(e instanceof Error ? e.message : 'Не удалось загрузить настройки.'); }
  };
  useEffect(() => { void load(); }, []);
  const save = async () => {
    setPending(true); setError(''); setSaved(false);
    try {
      const value = await request<UserAccess>('/bff/admin/access/' + selected, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': session.csrfToken }, body: JSON.stringify({ version, permissions: draft }) });
      setSettings(current => current ? { ...current, users: current.users.map(u => u.user.id === selected ? value : u) } : null);
      setVersion(value.version); setDraft(value.permissions); setDirty(false); setSaved(true);
    } catch(e) { setError(e instanceof Error && 'status' in e && e.status === 409 ? 'Настройки изменены другим администратором. Обновите страницу перед повторным сохранением.' : e instanceof Error ? e.message : 'Не удалось сохранить настройки.'); }
    finally { setPending(false); }
  };
  const change = (resource: string, action: keyof Permission, checked: boolean) => {
    setDraft(current => { const value = { ...current[resource], [action]: checked }; if (value.edit || value.delete) value.view = true; return { ...current, [resource]: value }; });
    setDirty(true); setSaved(false);
  };
  if (!settings) return <section className="card access-settings-loading">{error ? <><p role="alert">{error}</p><button className="secondary" onClick={() => void load()}>Повторить</button></> : <><LoaderCircle className="spin" size={24}/><p>Загрузка настроек прав…</p></>}</section>;
  const user = settings.users.find(u => u.user.id === selected);
  return <section className="card access-settings">
    <div className="access-settings-heading"><span className="menu-icon"><ShieldCheck size={23}/></span><div><h2>Права пользователей</h2><p>Разрешения на просмотр, редактирование и удаление назначаются отдельно для каждого раздела.</p></div><span className="memory-label">Хранение в памяти</span></div>
    <div className="access-memory-note">Настройки действуют до перезапуска AsuVPApi или его пула IIS. В базу данных они не записываются.</div>
    <div className="access-settings-layout"><aside className="access-user-list"><h3>Пользователи</h3>{settings.users.map(value => <button disabled={pending} className={selected === value.user.id ? 'selected' : ''} key={value.user.id} onClick={() => { if (!dirty || window.confirm('Несохранённые изменения будут потеряны. Переключить пользователя?')) select(value); }}><span className="avatar"><Users size={18}/></span><span><strong>{value.user.name}</strong><small>{value.user.username}</small></span></button>)}{!settings.users.length && <p>Пользователи пока не настроены.</p>}</aside>
    <div className="access-matrix"><div className="access-selected-user"><h3>{user?.user.name ?? 'Выберите пользователя'}</h3><p>{user?.user.username}</p></div>
      {user && <><div className="table-scroll"><table aria-label="Матрица прав доступа"><thead><tr><th>Раздел / тип договора</th><th>Просмотр</th><th>Редактирование</th><th>Удаление</th></tr></thead><tbody>{settings.resources.map(resource => {
        const value = draft[resource.id] ?? { view: false, edit: false, delete: false };
        return <tr key={resource.id}><td><strong>{resource.name}</strong><small>{resource.group}</small></td>{(['view', 'edit', 'delete'] as const).map(action => <td key={action}><input type="checkbox" aria-label={resource.name + ': ' + ({view:'Просмотр', edit:'Редактирование', delete:'Удаление'}[action])} checked={value[action]} disabled={pending || (action === 'view' && (value.edit || value.delete))} onChange={e => change(resource.id, action, e.target.checked)}/></td>)}</tr>;
      })}</tbody></table></div><div className="access-rules"><p><Check size={15}/>Редактирование включает просмотр, но не удаление.</p><p><Check size={15}/>Удаление включает просмотр, но не редактирование.</p></div>{error && <div className="notice error" role="alert">{error}</div>}{saved && <p className="access-saved" role="status"><Check size={17}/>Права сохранены в памяти API.</p>}<div className="access-save-actions"><span>{dirty ? 'Есть несохранённые изменения' : 'Изменений нет'}</span><button className="primary" disabled={!dirty || pending} onClick={() => void save()}>{pending ? <LoaderCircle size={16} className="spin"/> : <Save size={16}/>}Сохранить права</button></div></>}
    </div></div>
  </section>;
}
