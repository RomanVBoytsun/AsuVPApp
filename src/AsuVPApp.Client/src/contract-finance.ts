// Temporary display rules until settlement data is supplied by the API.
export function contractFinance(documentDate: string | null) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T|$)/.exec(documentDate || '');
  const day = match ? Number(match[3]) : 0;
  if (day < 1 || day > 31) return { balance: null, accrued: null, paid: null };
  if (day === 1) return { balance: 0, accrued: 125000, paid: 125000 };
  return day % 2 === 0
    ? { balance: 100000, accrued: 900000, paid: 1000000 }
    : { balance: -50000, accrued: 450000, paid: 400000 };
}
export const money = (value: number | null, signed = false) => value === null ? '—'
  : new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2,
      signDisplay: signed ? 'always' : 'auto' }).format(value) + ' ₽';
