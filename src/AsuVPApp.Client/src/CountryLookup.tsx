import { request } from './api';
import ReferenceLookup, { type LookupChange } from './ReferenceLookup';

const countries = {
  title: 'Выбор страны',
  placeholder: 'Выбрать страну',
  loading: 'Загружаем страны…',
  empty: 'Страны не найдены.',
  error: 'Не удалось загрузить страны.',
  columns: ['Сокращённое наименование страны'],
  load: (signal: AbortSignal) => request<string[]>('/bff/countries', { signal }),
  key: (name: string) => name,
  cells: (name: string) => [name],
  display: (name: string) => name,
  compact: true,
};

export default function CountryLookup({ label, value, onChange, disabled }: {
  label: string;
  value: string;
  onChange: LookupChange<string>;
  disabled?: boolean;
}) {
  return <ReferenceLookup label={label} value={value || null} onChange={name => onChange(name ?? '')} config={countries} disabled={disabled}/>;
}
