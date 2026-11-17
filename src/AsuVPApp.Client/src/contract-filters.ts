import type { Contract } from './Contracts';
export type ContractFilters = {
  status: string; negativeBalanceOnly: boolean; number: string; name: string; customer: string; performer: string;
  from: string; to: string; onDate: boolean; asof: string; template: string; okpo: string; unlimited: boolean;
};
export const emptyFilters = (): ContractFilters => ({ status: 'all', negativeBalanceOnly: false, number: '', name: '', customer: '', performer: '', from: '', to: '', onDate: false,
  asof: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(new Date()), template: '', okpo: '', unlimited: false });
// isActive is calculated by the API using the current SQL Server date.
export const defaultFilters = (): ContractFilters => ({ ...emptyFilters(), status: 'active' });
const includes = (value: string | null, search: string) => (value || '').toLocaleLowerCase('ru-RU').includes(search.trim().toLocaleLowerCase('ru-RU'));
const day = (value: string | null) => value?.slice(0, 10) || '';
export function matchesFilters(row: Contract, f: ContractFilters) {
  const date = day(row.date);
  return (f.status === 'all' || row.isActive === (f.status === 'active'))
    && includes(row.number, f.number) && includes(row.name, f.name)
    && (!f.customer.trim() || includes(row.customer, f.customer) || includes(row.customerInn, f.customer))
    && (!f.performer.trim() || includes(row.performer, f.performer) || includes(row.performerInn, f.performer))
    && (!f.from || !!date && date >= f.from) && (!f.to || !!date && date <= f.to)
    && (!f.onDate || !!f.asof && (!row.dateBeg || day(row.dateBeg) <= f.asof)
      && (!row.dateEnd || day(row.dateEnd) >= f.asof) && (!row.dateStop || day(row.dateStop) > f.asof))
    && includes(row.template, f.template)
    && (!f.okpo.trim() || includes(row.customerOkpo, f.okpo) || includes(row.performerOkpo, f.okpo))
    && (!f.unlimited || !row.dateEnd);
}
export function filterCount(f: ContractFilters) {
  return [f.status !== 'all', f.negativeBalanceOnly, f.number.trim(), f.name.trim(), f.customer.trim(), f.performer.trim(), f.from, f.to, f.onDate, f.template.trim(), f.okpo.trim(), f.unlimited].filter(Boolean).length;
}


export function sameFilters(a: ContractFilters, b: ContractFilters) {
  const normalize = (f: ContractFilters) => ({ ...f,
    number: f.number.trim().toLocaleLowerCase('ru-RU'), name: f.name.trim().toLocaleLowerCase('ru-RU'),
    customer: f.customer.trim().toLocaleLowerCase('ru-RU'), performer: f.performer.trim().toLocaleLowerCase('ru-RU'),
    template: f.template.trim().toLocaleLowerCase('ru-RU'), okpo: f.okpo.trim().toLocaleLowerCase('ru-RU'),
    asof: f.onDate ? f.asof : '' });
  const left = normalize(a), right = normalize(b);
  return (Object.keys(left) as (keyof ContractFilters)[]).every(key => left[key] === right[key]);
}
