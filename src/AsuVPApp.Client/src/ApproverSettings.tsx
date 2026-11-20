import { useEffect, useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ApiError, request, type Session } from './api';
import './access-settings.css';

type User = { id: string; name: string; username: string };
const roleLabels = { reviewer: 'Согласующий', approver: 'Утверждающий' };
type Role = keyof typeof roleLabels;
type Assignment = { user: User; role: Role };
type Settings = { users: User[]; approvers: Assignment[]; version: number };
const endpoint = '/bff/admin/access/approvers';

export default function ApproverSettings({ session }: { session: Session }) {
  const navigate = useNavigate();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [draft, setDraft] = useState<Assignment[]>([]);
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState<Role>('reviewer');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    setError('');
    try {
      const value = await request<Settings>(endpoint);
      setSettings(value);
      setDraft(value.approvers);
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Не удалось загрузить список.'); }
  };
  useEffect(() => { void load(); }, []);

  const close = () => {
    if (window.history.state?.idx > 0) void navigate(-1);
    else void navigate('/', { replace: true });
  };

  const save = async () => {
    if (!settings || pending) return;
    setPending(true);
    setError('');
    try {
      await request<Settings>(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': session.csrfToken },
        body: JSON.stringify({ version: settings.version, assignments: draft.map(({ user, role }) => ({ userId: user.id, role })) }),
      });
      close();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setError('Список изменён другим администратором. Обновите список перед сохранением.');
      } else {
        setError(e instanceof Error ? e.message : 'Не удалось изменить список.');
      }
    } finally {
      setPending(false);
    }
  };

  const originalRoles = new Map(settings?.approvers.map(item => [item.user.id, item.role]));
  const dirty = originalRoles.size !== draft.length || draft.some(item => originalRoles.get(item.user.id) !== item.role);
  const available = settings?.users.filter(user => !draft.some(item => item.user.id === user.id)) ?? [];
  const hasApprover = draft.some(item => item.role === 'approver');
  const selectedRole = hasApprover ? 'reviewer' : role;
  const canAdd = !pending && available.some(user => user.id === userId);
  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const user = available.find(item => item.id === userId);
    if (!user || pending) return;
    setDraft(current => [...current, { user, role: selectedRole }]);
    setUserId('');
    setRole('reviewer');
  };

  return <section className="card access-settings form-card approver-settings">
    <h2>Согласующие расчётов</h2>
    {error && <div className="notice error" role="alert">{error}{settings && <button className="secondary" disabled={pending} onClick={() => void load()}>Обновить список</button>}</div>}
    {!settings ? (error ? <button className="secondary" onClick={() => void load()}>Повторить</button> : <p role="status">Загрузка пользователей…</p>) : <>
      <form onSubmit={add}>
        <div className="approver-fields">
          <label>Пользователь<select required value={canAdd || pending ? userId : ''} disabled={pending || !available.length} onChange={event => setUserId(event.target.value)}>
            <option value="">Выберите пользователя</option>
            {available.map(user => <option key={user.id} value={user.id}>{user.name} ({user.username})</option>)}
          </select></label>
          <label>Роль<select value={selectedRole} disabled={pending} onChange={event => setRole(event.target.value as Role)}>
            <option value="reviewer">{roleLabels.reviewer}</option>
            <option value="approver" disabled={hasApprover}>{roleLabels.approver}</option>
          </select></label>
          <button className="primary" disabled={!canAdd}>Добавить</button>
        </div>
      </form>
      {draft.length ? <div className="table-scroll">
        <table aria-label="Согласующие расчётов">
          <thead><tr><th>Пользователь</th><th>Роль</th><th>Действие</th></tr></thead>
          <tbody>{draft.map(({ user, role }) => <tr key={user.id}>
            <td>{user.name} ({user.username})</td>
            <td>{roleLabels[role]}</td>
            <td><button type="button" className="icon-button" disabled={pending} aria-label={'Удалить ' + user.username}
              title="Удалить" onClick={() => setDraft(current => current.filter(item => item.user.id !== user.id))}><Trash2 size={17}/></button></td>
          </tr>)}</tbody>
        </table>
      </div> : <p>Согласующие пока не назначены.</p>}
    </>}
    <div className="form-actions">
      <button type="button" className="primary" disabled={!dirty || pending} onClick={() => void save()}>Сохранить</button>
      <button type="button" className="secondary" disabled={pending} onClick={close}>Закрыть</button>
    </div>
  </section>;
}
