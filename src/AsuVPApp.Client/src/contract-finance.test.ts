import { expect, it } from 'vitest';
import { contractFinance, money } from './contract-finance';
it('uses zero balance on the first day before applying odd-day rule',()=> {
 expect(contractFinance('2026-11-01T00:00:00')).toEqual({balance:0,accrued:125000,paid:125000});
});
it('uses positive balance for even days and negative balance for other odd days',()=> {
 expect(contractFinance('2026-11-02')).toEqual({balance:100000,accrued:900000,paid:1000000});
 expect(contractFinance('2026-11-03')).toEqual({balance:-50000,accrued:450000,paid:400000});
 expect(contractFinance('2026-10-31')).toEqual({balance:-50000,accrued:450000,paid:400000});
});
it('does not invent an amount for a missing document date',()=> {
 expect(contractFinance(null).balance).toBeNull();
 expect(contractFinance('').balance).toBeNull();
});
it('shows an explicit sign for positive, zero and negative balances',()=> {
 expect(money(100000,true)).toMatch(/^\+100\s000,00 ₽$/);
 expect(money(0,true)).toBe('+0,00 ₽');
 expect(money(-50000,true)).toMatch(/^-50\s000,00 ₽$/);
});
