export type Counterparty = {
  id: string; shortName: string | null; fullName: string | null; inn: string | null; kpp: string | null;
  okpo: string | null; ogrn: string | null; isDeleted: boolean;
  contractCount: number; customerContractCount: number; performerContractCount: number;
  activeContractCount?: number; activeClientContractCount?: number; activePartnerContractCount?: number; entityType?: string | null; countryName?: string | null; countryCode?: string | null; address?: string | null;
};
export type CounterpartyFilters = { name: string; inn: string; kpp: string; okpo: string; ogrn: string; role: string; archive: string; activeOnly: boolean };
export const emptyCounterpartyFilters = (): CounterpartyFilters => ({ name:'',inn:'',kpp:'',okpo:'',ogrn:'',role:'all',archive:'all',activeOnly:false });
export const defaultCounterpartyFilters = (): CounterpartyFilters => ({...emptyCounterpartyFilters(),activeOnly:true});
export const counterpartyName = (row: Counterparty) => row.shortName || row.fullName || 'Организация без наименования';
const normalize = (value: string | null) => (value || '').trim().toLocaleLowerCase('ru-RU');
const contains = (value: string | null, query: string) => normalize(value).includes(normalize(query));
export const sameCounterpartyFilters = (a: CounterpartyFilters, b: CounterpartyFilters) =>
  (Object.keys(a) as (keyof CounterpartyFilters)[]).every(key => typeof a[key] === 'boolean' ? a[key] === b[key] : normalize(a[key] as string) === normalize(b[key] as string));
export const counterpartyFilterCount = (value: CounterpartyFilters) => Object.entries(value).filter(([key,v]) => typeof v === 'boolean' ? v : key === 'role' || key === 'archive' ? v !== 'all' : !!v.trim()).length;
const collator = new Intl.Collator('ru', { numeric:true, sensitivity:'base' });
export function filterCounterparties(rows: Counterparty[], query: string, f: CounterpartyFilters, sort: string) {
  return rows.filter(row => (!f.activeOnly || (row.activeContractCount ?? 0) > 0) && [row.shortName,row.fullName,row.inn,row.kpp,row.okpo,row.ogrn].some(value => contains(value,query))
    && (contains(row.shortName,f.name) || contains(row.fullName,f.name))
    && contains(row.inn,f.inn) && contains(row.kpp,f.kpp) && contains(row.okpo,f.okpo) && contains(row.ogrn,f.ogrn)
    && (f.role === 'all' || f.role === 'customer' && row.customerContractCount > 0 || f.role === 'performer' && row.performerContractCount > 0 || f.role === 'both' && row.customerContractCount > 0 && row.performerContractCount > 0)
    && (f.archive === 'all' || row.isDeleted === (f.archive === 'archived')))
    .sort((a,b) => (sort === 'contracts' ? (b.activeContractCount ?? 0) - (a.activeContractCount ?? 0) : sort === 'inn' ? collator.compare(a.inn || '',b.inn || '')
      : sort === 'name-desc' ? collator.compare(counterpartyName(b),counterpartyName(a)) : collator.compare(counterpartyName(a),counterpartyName(b))) || collator.compare(a.id,b.id));
}
