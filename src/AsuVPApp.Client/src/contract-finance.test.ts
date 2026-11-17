import { expect, it } from 'vitest';
import { financeAmount, money } from './contract-finance';
it('uses zero for absent or non-finite financial values',()=>{
 for(const value of [null,undefined,NaN,Infinity,-Infinity,-0]){
   expect(financeAmount(value)).toBe(0);
   expect(money(value,true)).toBe('+0,00 ₽');
   expect(money(value)).toBe('0,00 ₽');
 }
 expect(financeAmount(-123.45)).toBe(-123.45);
});
it('shows an explicit sign for positive, zero and negative balances',()=> {
 expect(money(100000,true)).toMatch(/^\+100\s000,00 ₽$/);
 expect(money(0,true)).toBe('+0,00 ₽');
 expect(money(-50000,true)).toMatch(/^-50\s000,00 ₽$/);
});
