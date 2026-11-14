import { describe, expect, it } from 'vitest';
import { emptyCounterpartyFilters, filterCounterparties, sameCounterpartyFilters, type Counterparty } from './counterparties-data';
const a:Counterparty={id:'a',shortName:'Альфа',fullName:'ООО Альфа',inn:'123',kpp:'456',okpo:'789',ogrn:'111',isDeleted:false,contractCount:3,customerContractCount:2,performerContractCount:2};
const b:Counterparty={...a,id:'b',shortName:'Бета',inn:'987',isDeleted:true,contractCount:1,customerContractCount:0,performerContractCount:1};
describe('counterparties',()=>{
 it('includes both sides and archived references by default',()=>expect(filterCounterparties([a,b],'',emptyCounterpartyFilters(),'name')).toHaveLength(2));
 it('searches identifiers and filters role and archive independently',()=>{
  expect(filterCounterparties([a,b],'987',emptyCounterpartyFilters(),'name')).toEqual([b]);
  expect(filterCounterparties([a,b],'',{...emptyCounterpartyFilters(),role:'both'},'name')).toEqual([a]);
  expect(filterCounterparties([a,b],'',{...emptyCounterpartyFilters(),archive:'archived'},'name')).toEqual([b]);
  expect(filterCounterparties([a,b],'',{...emptyCounterpartyFilters(),inn:'123',okpo:'789'},'name')).toEqual([a]);
 });
 it('sorts without changing the original list',()=>{
  const rows=[a,b];expect(filterCounterparties(rows,'',emptyCounterpartyFilters(),'name-desc')).toEqual([b,a]);expect(rows).toEqual([a,b]);
 });
 it('compares equivalent filters without a new query',()=>expect(sameCounterpartyFilters({...emptyCounterpartyFilters(),name:' Альфа '},{...emptyCounterpartyFilters(),name:'альфа'})).toBe(true));
});
