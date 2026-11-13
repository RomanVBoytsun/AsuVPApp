import { describe, expect, it } from 'vitest';
import { emptyFilters, matchesFilters, sameFilters } from './contract-filters';
import type { Contract } from './Contracts';
const row: Contract = { id:'1',number:'РАТ-123',date:'2026-10-10T00:00:00',name:'Договор перевозок', customer:'ООО Заказчик',customerInn:'1234567890',customerOkpo:'12345678',performer:'Исполнитель',performerInn:'9876543210',performerOkpo:'87654321',isActive:true,template:'ТЭО',type:'client',dateBeg:'2026-01-01T00:00:00',dateEnd:'2026-12-31T00:00:00',dateStop:'2026-11-15T00:00:00' };
describe('Contract filters',()=>{
 it('combines conditions and searches party names or identifiers',()=>{
  const f={...emptyFilters(),number:'рат',customer:'1234567890',performer:'испол',okpo:'87654321',template:'тэо'};
  expect(matchesFilters(row,f)).toBe(true);
  expect(matchesFilters(row,{...f,customer:'unknown'})).toBe(false);
 });
 it('includes date boundaries and excludes missing dates when constrained',()=>{
  const f={...emptyFilters(),from:'2026-10-10',to:'2026-10-10'};
  expect(matchesFilters(row,f)).toBe(true);
  expect(matchesFilters({...row,date:null},f)).toBe(false);
 });
 it('uses inclusive start/end and exclusive stop dates',()=>{
  const f={...emptyFilters(),onDate:true,asof:'2026-01-01'};
  expect(matchesFilters(row,f)).toBe(true);
  expect(matchesFilters(row,{...f,asof:'2026-11-15'})).toBe(false);
  expect(matchesFilters({...row,dateStop:null},{...f,asof:'2026-12-31'})).toBe(true);
  expect(matchesFilters({...row,dateBeg:null,dateEnd:null,dateStop:null},f)).toBe(true);
 });
 it('filters contracts without end date',()=>{
  const f={...emptyFilters(),unlimited:true};
  expect(matchesFilters(row,f)).toBe(false);
  expect(matchesFilters({...row,dateEnd:null},f)).toBe(true);
 });
});

it('recognizes equivalent filters and ignores inactive date values',()=>{
 const a={...emptyFilters(),customer:' ООО Заказчик '};
 expect(sameFilters(a,{...a,customer:'ооо заказчик',asof:'2000-01-01'})).toBe(true);
 expect(sameFilters(a,{...a,status:'active'})).toBe(false);
 expect(sameFilters({...a,onDate:true},{...a,onDate:true,asof:'2000-01-01'})).toBe(false);
});
