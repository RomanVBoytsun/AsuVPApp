import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Search, SlidersHorizontal, X } from 'lucide-react';
import { emptyFilters, filterCount, type ContractFilters } from './contract-filters';
import './contract-filter.css';

type Props = { value: ContractFilters; type: string; types: {id: string; title: string}[]; onApply: (filters: ContractFilters, type: string) => void; onClose: () => void };
export default function ContractFilter({ value, type, types, onApply, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(() => ({ ...value }));
  const [draftType, setDraftType] = useState(type);
  const [error, setError] = useState('');
  useEffect(() => {
    const el = dialog.current!;
    const previous = document.activeElement as HTMLElement | null;
    el.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { el.close(); document.body.style.overflow = overflow; previous?.focus(); };
  }, []);
  const set = <K extends keyof ContractFilters>(key: K, value: ContractFilters[K]) => { setDraft(old => ({ ...old, [key]: value })); setError(''); };
  return <dialog ref={dialog} className="contract-filter-dialog" aria-labelledby="contract-filter-title" onCancel={onClose} onClick={e => { if (e.target === dialog.current) { const r = dialog.current.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose(); } }}>
    <header><div><span className="cf-eyebrow">ВЗАИМОРАСЧЁТЫ / ДОГОВОРЫ</span><h2 id="contract-filter-title">Фильтр договоров</h2></div><button type="button" className="cf-close" aria-label="Закрыть фильтр" onClick={onClose}><X size={20}/></button></header>
    <form onSubmit={e => { e.preventDefault(); if (draft.from && draft.to && draft.from > draft.to) { setError('Дата «По» должна быть не раньше даты «С».'); return; } onApply(draft, draftType); }}>
      <div className="cf-block"><h3>Основное</h3><div className="cf-grid">
        <label className="cf-selected">Тип договора<select value={draftType} onChange={e => setDraftType(e.target.value)}>{types.map(t => <option value={t.id} key={t.id}>{t.title}</option>)}</select></label>
        <label className={draft.status !== 'all' ? 'cf-selected' : ''}>Статус<select value={draft.status} onChange={e => set('status', e.target.value)}><option value="all">Все договоры</option><option value="active">Действует</option><option value="inactive">Не действует</option></select></label>
        <label className={draft.number.trim() ? 'cf-selected' : ''}>Номер договора<input value={draft.number} onChange={e => set('number', e.target.value)} placeholder="Например, РАТ/ЦО/17-138"/></label>
        <label className={draft.name.trim() ? 'cf-selected' : ''}>Наименование<input value={draft.name} onChange={e => set('name', e.target.value)} placeholder="Содержит текст…"/></label>
      </div></div>
      <div className="cf-block"><h3>Стороны договора</h3><div className="cf-grid">
        <label className={draft.customer.trim() ? 'cf-selected' : ''}>Заказчик<span className="cf-search"><Search size={15}/><input value={draft.customer} onChange={e => set('customer', e.target.value)} placeholder="Название или ИНН"/></span></label>
        <label className={draft.performer.trim() ? 'cf-selected' : ''}>Исполнитель<span className="cf-search"><Search size={15}/><input value={draft.performer} onChange={e => set('performer', e.target.value)} placeholder="Название или ИНН"/></span></label>
      </div></div>
      <div className="cf-block"><h3>Даты</h3><div className="cf-date-title">Дата договора</div><div className="cf-grid cf-dates"><label className={draft.from ? 'cf-selected' : ''}>С<input type="date" aria-label="Дата договора с" value={draft.from} onChange={e => set('from', e.target.value)}/></label><label className={draft.to ? 'cf-selected' : ''}>По<input type="date" aria-label="Дата договора по" value={draft.to} onChange={e => set('to', e.target.value)}/></label></div>
        <label className={'cf-check' + (draft.onDate ? ' cf-selected' : '')}><input type="checkbox" checked={draft.onDate} onChange={e => set('onDate', e.target.checked)}/>Действует на указанную дату</label>
        {draft.onDate && <input className="cf-asof cf-selected-date" type="date" required aria-label="Дата проверки действия" value={draft.asof} onChange={e => set('asof', e.target.value)}/>}
      </div>
      <details className={'cf-more' + (draft.template.trim() || draft.okpo.trim() || draft.unlimited ? ' cf-has-selection' : '')} open={value.template.trim() || value.okpo.trim() || value.unlimited ? true : undefined}><summary>Дополнительные условия<ChevronDown size={16}/></summary><div className="cf-grid cf-extra">
        <label className={draft.template.trim() ? 'cf-selected' : ''}>Шаблон договора<input value={draft.template} onChange={e => set('template', e.target.value)} placeholder="Название шаблона"/></label>
        <label className={draft.okpo.trim() ? 'cf-selected' : ''}>ОКПО стороны<input value={draft.okpo} onChange={e => set('okpo', e.target.value)} placeholder="Код заказчика или исполнителя"/></label>
        <label className={'cf-check' + (draft.unlimited ? ' cf-selected' : '')}><input type="checkbox" checked={draft.unlimited} onChange={e => set('unlimited', e.target.checked)}/>Без даты окончания</label>
      </div></details>
      {error && <p className="cf-error" role="alert">{error}</p>}
      <footer><button type="button" className="cf-reset" onClick={() => { setDraft(emptyFilters()); setDraftType(type); setError(''); }}>Сбросить всё</button><div><button type="button" className="cf-cancel" onClick={onClose}>Отмена</button><button type="submit" className="cf-apply"><SlidersHorizontal size={15}/>Применить{filterCount(draft) > 0 && <span>{filterCount(draft)}</span>}</button></div></footer>
    </form>
  </dialog>;
}
