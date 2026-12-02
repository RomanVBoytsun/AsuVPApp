export const operationalCreditLimit = 3_000_000;
export const financeAmount = (value: unknown): number => typeof value === 'number' && Number.isFinite(value) && value !== 0 ? value : 0;
export const money = (value: number | null | undefined, signed = false) =>
  new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2,
      signDisplay: signed ? 'always' : 'auto' }).format(financeAmount(value)) + ' ₽';
