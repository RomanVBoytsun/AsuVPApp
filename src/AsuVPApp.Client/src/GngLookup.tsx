import { useMemo } from 'react';
import { request } from './api';
import ReferenceLookup, { type LookupChange } from './ReferenceLookup';

export type GngSelection = {
  id: string;
  code: string;
  name: string;
};

const gng = {
  title: 'Выбор груза ГНГ',
  placeholder: 'Выбрать груз ГНГ',
  loading: 'Загружаем грузы ГНГ…',
  empty: 'Грузы ГНГ не найдены.',
  error: 'Не удалось загрузить грузы ГНГ.',
  columns: ['Код', 'Наименование'],
  key: (cargo: GngSelection) => cargo.id,
  cells: ({ code, name }: GngSelection) => [code, name],
  display: ({ code, name }: GngSelection) => [code, name].join(' · '),
  pageSize: 50,
};

export default function GngLookup({ value, onChange, etsngCode }: {
  value: GngSelection | null;
  onChange: LookupChange<GngSelection | null>;
  etsngCode?: string;
}) {
  const prefix = etsngCode?.slice(0, 3) ?? '';
  const config = useMemo(() => ({
    ...gng,
    load: (signal: AbortSignal) => request<GngSelection[]>('/bff/gng?' + new URLSearchParams({ etsngPrefix: prefix }), { signal }),
  }), [prefix]);
  return <ReferenceLookup label="ГНГ" value={value} onChange={onChange} config={config} disabled={!/^[0-9]{3}$/.test(prefix)}/>;
}
