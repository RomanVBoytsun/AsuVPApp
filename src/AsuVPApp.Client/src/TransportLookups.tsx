import { request } from './api';
import ReferenceLookup, { type LookupChange } from './ReferenceLookup';

export type CarKindSelection = { id: string; code: string; name: string };

const carKinds = {
  title: 'Выбор рода подвижного состава',
  placeholder: 'Выбрать род подвижного состава',
  loading: 'Загружаем род подвижного состава…',
  empty: 'Род подвижного состава не найден.',
  error: 'Не удалось загрузить род подвижного состава.',
  columns: ['Код', 'Наименование'],
  load: (signal: AbortSignal) => request<CarKindSelection[]>('/bff/car-kinds', { signal }),
  key: (row: CarKindSelection) => row.id,
  cells: ({ code, name }: CarKindSelection) => [code, name],
  display: ({ code, name }: CarKindSelection) => `${name} · ${code}`,
};

const shipmentTypes = {
  title: 'Выбор вида отправки',
  placeholder: 'Выбрать вид отправки',
  loading: 'Загружаем виды отправки…',
  empty: 'Виды отправки не найдены.',
  error: 'Не удалось загрузить виды отправки.',
  columns: ['Наименование'],
  load: (signal: AbortSignal) => request<string[]>('/bff/shipment-types', { signal }),
  key: (name: string) => name,
  cells: (name: string) => [name],
  display: (name: string) => name,
  compact: true,
};

export function loadDefaultCarKind(signal: AbortSignal) {
  return carKinds.load(signal).then(rows => rows[0] ?? null);
}

export function CarKindLookup({ value, onChange }: {
  value: CarKindSelection | null;
  onChange: LookupChange<CarKindSelection | null>;
}) {
  return <ReferenceLookup label="Род подвижного состава" value={value} onChange={onChange} config={carKinds} allowClear={false}/>;
}

export function ShipmentTypeLookup({ value, onChange }: {
  value: string;
  onChange: LookupChange<string>;
}) {
  return <ReferenceLookup label="Вид отправки" value={value || null} onChange={name => onChange(name ?? '')} config={shipmentTypes} allowClear={false}/>;
}
