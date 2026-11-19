import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';
import './agreement-lookup.css';

export type LookupChange<T> = (value: T) => void | boolean | Promise<boolean>;

type LookupConfig<T> = {
  title: string;
  placeholder: string;
  loading: string;
  empty: string;
  error: string;
  columns: readonly string[];
  load: (signal: AbortSignal) => Promise<T[]>;
  key: (row: T) => string;
  cells: (row: T) => readonly (string | null)[];
  display: (row: T) => string;
  compact?: boolean;
  pageSize?: number;
};

export default function ReferenceLookup<T>({ label, value, onChange, config, disabled = false, allowClear = true }: {
  label: string;
  value: T | null;
  onChange: LookupChange<T | null>;
  config: LookupConfig<T>;
  disabled?: boolean;
  allowClear?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return <div className="agreement-lookup">
    <span id={id}>{label}</span>
    <div className="agreement-lookup-control">
      <button type="button" ref={trigger} aria-labelledby={id + ' ' + id + '-value'}
        aria-haspopup="dialog" disabled={disabled} onClick={() => setOpen(true)}>
        <span id={id + '-value'}>{value === null ? config.placeholder : config.display(value)}</span><Search size={16} aria-hidden="true"/>
      </button>
      {allowClear && value !== null && <button type="button" disabled={disabled} aria-label={`Очистить поле «${label}»`}
        onClick={() => { onChange(null); trigger.current?.focus(); }}><X size={16}/></button>}
    </div>
    {open && !disabled && <ReferencePicker config={config} value={value} allowClear={allowClear} onClose={() => setOpen(false)}
      onSelect={async row => { if (await onChange(row) !== false) setOpen(false); }}/>}
  </div>;
}

function ReferencePicker<T>({ value, onClose, onSelect, config, allowClear }: {
  value: T | null;
  onClose: () => void;
  onSelect: (row: T | null) => void;
  config: LookupConfig<T>;
  allowClear: boolean;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState(value);
  const [rows, setRows] = useState<T[] | null>(null);
  const [page, setPage] = useState(0);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    searchInput.current?.focus();
    return () => element.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void config.load(controller.signal)
      .then(rows => { if (!controller.signal.aborted) setRows(rows); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [attempt, config]);

  const search = query.trim().toLocaleLowerCase('ru-RU');
  const matches = rows?.filter(row => config.cells(row).some(cell =>
    cell?.toLocaleLowerCase('ru-RU').includes(search))) ?? [];
  const pageSize = config.pageSize ?? Math.max(matches.length, 1);
  const pageCount = Math.ceil(matches.length / pageSize);
  const visibleRows = matches.slice(page * pageSize, (page + 1) * pageSize);

  return createPortal(<dialog ref={dialog} className={'agreement-picker ' + (config.compact ? 'country-picker' : 'station-picker')} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }}>
    <header>
      <h2 id={titleId}>{config.title}</h2>
      <button type="button" aria-label="Закрыть" onClick={onClose}><X size={20}/></button>
    </header>
    <div className="agreement-picker-body">
      <div className="agreement-picker-filters">
        <label>Поиск<input ref={searchInput} type="search" value={query} maxLength={200}
          onChange={event => { setQuery(event.target.value); setPage(0); }}/></label>
      </div>
      {error ? <p role="alert">{config.error}{' '}
        <button type="button" onClick={() => { setError(false); setAttempt(n => n + 1); }}>Повторить</button></p>
        : !rows ? <p role="status">{config.loading}</p>
        : !matches.length ? <p role="status">{config.empty}</p>
        : <><div className="agreement-picker-table"><table>
          <thead><tr>{config.columns.map(title => <th scope="col" key={title}>{title}</th>)}</tr></thead>
          <tbody>{visibleRows.map(row => {
            const key = config.key(row);
            const selected = selection !== null && config.key(selection) === key;
            const [first, ...rest] = config.cells(row);
            return <tr key={key} className={selected ? 'selected' : undefined}
              onClick={() => setSelection(row)} onDoubleClick={() => onSelect(row)}>
              <td><button type="button" className="agreement-picker-number" aria-label={config.display(row)}
                aria-pressed={selected} onClick={() => setSelection(row)}>{first || '—'}</button></td>
              {rest.map((cell, index) => <td key={config.columns[index + 1]}>{cell || '—'}</td>)}
            </tr>;
          })}</tbody>
        </table></div>
        {pageCount > 1 && <div className="reference-picker-pagination">
          <button type="button" className="contracts-tool-button" disabled={page === 0} onClick={() => setPage(page - 1)}>Назад</button>
          <span aria-live="polite">{page + 1} / {pageCount}</span>
          <button type="button" className="contracts-tool-button" disabled={page + 1 === pageCount} onClick={() => setPage(page + 1)}>Далее</button>
        </div>}</>}
    </div>
    <div className="agreement-picker-actions">
      {allowClear && <button type="button" className="contracts-tool-button" onClick={() => onSelect(null)} disabled={value === null}>Очистить</button>}
      <button type="button" className="contracts-tool-button" onClick={onClose}>Отмена</button>
      <button type="button" className="primary" disabled={selection === null || !matches.some(row => config.key(row) === config.key(selection))} onClick={() => onSelect(selection)}>Выбрать</button>
    </div>
  </dialog>, document.body);
}
