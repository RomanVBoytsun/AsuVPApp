import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';
import { request } from './api';
import type { LookupChange } from './ReferenceLookup';
import { agreementTypes, requestAgreements, type AgreementType } from './agreements-api';
import type { Contract } from './Contracts';
import './agreement-lookup.css';

export type AgreementSelection = {
  id: string;
  type: AgreementType;
  number: string | null;
  name: string | null;
};

type Props = {
  value: AgreementSelection | null;
  onChange: LookupChange<AgreementSelection | null>;
  label?: string;
  types?: readonly AgreementType[];
  companyId?: string;
};

const allowedTypes = agreementTypes.map(({ id }) => id);
const agreementNumberOrder = new Intl.Collator('ru-RU', { numeric: true, sensitivity: 'base' });
const formatDate = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow' });
const agreementLabel = ({ number, name, id }: AgreementSelection) =>
  [number, name].filter(Boolean).join(' · ') || id;

export default function AgreementLookup({ value, onChange, label = 'Договор', types = allowedTypes, companyId }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  return <div className="agreement-lookup">
    <span id={id}>{label}</span>
    <div className="agreement-lookup-control">
      <button type="button" ref={trigger} aria-labelledby={id + ' ' + id + '-value'} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span id={id + '-value'}>{value ? agreementLabel(value) : 'Выбрать договор'}</span><Search size={16} aria-hidden="true"/>
      </button>
      {value && <button type="button" aria-label="Очистить договор" onClick={() => { onChange(null); trigger.current?.focus(); }}><X size={16}/></button>}
    </div>
    {open && <AgreementPicker value={value} types={types} companyId={companyId} onClose={close}
      onSelect={async selected => { if (await onChange(selected) !== false) close(); }}/>}
  </div>;
}

function AgreementPicker({ value, types, companyId, onSelect, onClose }: {
  value: AgreementSelection | null;
  types: readonly AgreementType[];
  companyId?: string;
  onSelect: (value: AgreementSelection | null) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [permitted, setPermitted] = useState<AgreementType[] | null>(null);
  const [type, setType] = useState<AgreementType | ''>('');
  const [query, setQuery] = useState('');
  const [activeOnly, setActiveOnly] = useState(true);
  const [selection, setSelection] = useState(value);
  const [result, setResult] = useState<{ type: AgreementType; rows: Contract[]; error?: string } | null>(null);
  const [accessError, setAccessError] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    searchInput.current?.focus();
    return () => element.close();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void request<{ permissions: Record<string, { view: boolean }> }>('/bff/access/me', { signal: controller.signal })
      .then(({ permissions }) => {
        if (controller.signal.aborted) return;
        const available = agreementTypes.filter(item => types.includes(item.id) && permissions[item.resource]?.view).map(item => item.id);
        setPermitted(available);
        setType(current => current && available.includes(current) ? current
          : value && available.includes(value.type) ? value.type : available[0] ?? '');
      })
      .catch(() => { if (!controller.signal.aborted) setAccessError('Не удалось проверить доступ к договорам.'); });
    return () => controller.abort();
  }, [value, types, attempt]);
  useEffect(() => {
    if (!type) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ type });
    if (companyId) params.set('companyId', companyId);
    void requestAgreements('/bff/agreements?' + params, { signal: controller.signal })
      .then(rows => {
        if (!controller.signal.aborted) setResult({ type, rows });
      })
      .catch(() => { if (!controller.signal.aborted) setResult({ type, rows: [], error: 'Не удалось загрузить договоры.' }); });
    return () => controller.abort();
  }, [type, companyId, attempt]);

  const current = result?.type === type ? result : null;
  const search = query.trim().toLocaleLowerCase('ru-RU');
  const matches = current?.rows.filter(row => (!activeOnly || row.isActive) &&
    (!search || [row.number, row.name, row.customer, row.performer, row.customerOkpo, row.performerOkpo]
      .some(text => text?.toLocaleLowerCase('ru-RU').includes(search))))
    .sort((a, b) => Number(!a.number) - Number(!b.number) || agreementNumberOrder.compare(a.number ?? '', b.number ?? '')) ?? [];
  const error = accessError || current?.error;
  return createPortal(<dialog ref={dialog} className="agreement-picker" aria-labelledby={titleId} onCancel={event => {
    event.preventDefault();
    event.stopPropagation();
    onClose();
  }}>
    <header><h2 id={titleId}>Выбор договора</h2><button type="button" aria-label="Закрыть выбор договора" onClick={onClose}><X size={20}/></button></header>
    <div className="agreement-picker-body">
      <div className={'agreement-picker-filters' + (types.length === 1 ? ' single-type' : '')}>
        {types.length !== 1 && <label>Тип договора<select value={type} disabled={!permitted?.length} onChange={event => {
          setResult(null); setSelection(null); setType(event.target.value as AgreementType);
        }}>
          {!permitted?.length && <option value="">—</option>}
          {agreementTypes.filter(item => permitted?.includes(item.id)).map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select></label>}
        <label>Поиск<input ref={searchInput} value={query} placeholder="Номер, наименование, сторона или ОКПО"
          onChange={event => setQuery(event.target.value)} type="search" maxLength={200}/></label>
        <label className="agreement-picker-active"><input type="checkbox" checked={activeOnly}
          onChange={event => { setActiveOnly(event.target.checked); if (event.target.checked && !current?.rows.some(row => row.id === selection?.id && row.isActive)) setSelection(null); }}/>Только действующие</label>
      </div>
      {error ? <p role="alert">{error} <button type="button" onClick={() => { setAccessError(''); setResult(null); retry(n => n + 1); }}>Повторить</button></p>
        : !permitted || (type && !current) ? <p role="status">Загружаем договоры…</p>
        : !permitted.length ? <p role="status">Нет доступных типов договоров.</p>
        : !matches.length ? <p role="status">Договоры не найдены.</p>
        : <><div className="agreement-picker-table" tabIndex={0} aria-label="Таблица договоров"><table>
          <thead><tr>{['Номер', 'Дата', 'Наименование', 'Заказчик', 'ОКПО заказчика', 'Исполнитель', 'ОКПО исполнителя'].map(title => <th scope="col" key={title}>{title}</th>)}</tr></thead>
          <tbody>{matches.map(row => {
            if (!type) return null;
            const option = { id: row.id, type, number: row.number, name: row.name };
            const selected = selection?.id === row.id && selection.type === type;
            const date = row.date ? new Date(row.date) : null;
            return <tr key={row.id} className={selected ? 'selected' : undefined} onClick={() => setSelection(option)} onDoubleClick={() => onSelect(option)}>
              <td><button type="button" className="agreement-picker-number" aria-label={agreementLabel(option)} aria-pressed={selected}
                onClick={event => { event.stopPropagation(); setSelection(option); }}>{row.number || '—'}</button></td>
              <td>{date && Number.isFinite(date.getTime()) ? formatDate.format(date) : '—'}</td>
              <td>{row.name || '—'}</td><td>{row.customer || '—'}</td><td>{row.customerOkpo || '—'}</td>
              <td>{row.performer || '—'}</td><td>{row.performerOkpo || '—'}</td>
            </tr>;
          })}</tbody>
        </table></div>
        <p>Найдено: {matches.length.toLocaleString('ru-RU')}</p></>}
    </div>
    <div className="agreement-picker-actions">
      <button type="button" className="contracts-tool-button" onClick={() => onSelect(null)} disabled={!value}>Очистить</button>
      <button type="button" className="contracts-tool-button" onClick={onClose}>Отмена</button>
      <button type="button" className="primary" disabled={!selection || !current?.rows.some(row => row.id === selection.id && (!activeOnly || row.isActive))} onClick={() => onSelect(selection)}>Выбрать</button>
    </div>
  </dialog>, document.body);
}
