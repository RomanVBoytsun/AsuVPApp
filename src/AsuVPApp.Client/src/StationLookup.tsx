import { request } from './api';
import ReferenceLookup, { type LookupChange } from './ReferenceLookup';

export type StationSelection = {
  id: string;
  code6: string | null;
  name: string;
  railwayShortName: string | null;
  countryName: string | null;
};

const stations = {
  title: 'Выбор станции',
  placeholder: 'Выбрать станцию',
  loading: 'Загружаем станции…',
  empty: 'Станции не найдены.',
  error: 'Не удалось загрузить станции.',
  columns: ['Код 6', 'Наименование', 'Сокращённое наименование дороги'],
  load: (signal: AbortSignal) => request<StationSelection[]>('/bff/stations', { signal }),
  key: (station: StationSelection) => station.id,
  cells: ({ code6, name, railwayShortName }: StationSelection) => [code6, name, railwayShortName],
  display: ({ code6, name, railwayShortName }: StationSelection) => [code6, name, railwayShortName].filter(Boolean).join(' · '),
  pageSize: 50,
};

export default function StationLookup({ label, value, onChange }: {
  label: string;
  value: StationSelection | null;
  onChange: LookupChange<StationSelection | null>;
}) {
  return <ReferenceLookup label={label} value={value} onChange={onChange} config={stations}/>;
}
