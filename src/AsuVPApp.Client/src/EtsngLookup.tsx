import { request } from './api';
import ReferenceLookup, { type LookupChange } from './ReferenceLookup';

export type EtsngSelection = {
  id: string;
  code6: string;
  name: string;
};

const etsng = {
  title: 'Выбор груза ЕТСНГ',
  placeholder: 'Выбрать груз ЕТСНГ',
  loading: 'Загружаем грузы ЕТСНГ…',
  empty: 'Грузы ЕТСНГ не найдены.',
  error: 'Не удалось загрузить грузы ЕТСНГ.',
  columns: ['Код 6', 'Наименование'],
  load: (signal: AbortSignal) => request<EtsngSelection[]>('/bff/etsng', { signal }),
  key: (cargo: EtsngSelection) => cargo.id,
  cells: ({ code6, name }: EtsngSelection) => [code6, name],
  display: ({ code6, name }: EtsngSelection) => [code6, name].filter(Boolean).join(' · '),
  pageSize: 50,
};

export default function EtsngLookup({ value, onChange }: {
  value: EtsngSelection | null;
  onChange: LookupChange<EtsngSelection | null>;
}) {
  return <ReferenceLookup label="ЕТСНГ" value={value} onChange={onChange} config={etsng}/>;
}
