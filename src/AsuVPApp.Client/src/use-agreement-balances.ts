import { useEffect, useState } from 'react';
import { request } from './api';
import { financeAmount } from './contract-finance';

export type AgreementFinance = { agreementId: string; asOf: string; balance: number | null; debtSince: string | null; accrued: number | null; paid: number | null };
export const unavailableFinance = { balance: 0, debtSince: null, accrued: 0, paid: 0 };
const emptyBalances: Record<string, AgreementFinance> = {};
// Keep encoded GUIDs within the IIS query string limit.
const batchSize = 40;

export function useAgreementBalances(rows: {id:string;type:string}[], revision = 0) {
  return useAgreementBalanceResult(rows, revision).values;
}

export function useAgreementBalanceResult(rows: { id: string; type: string }[], revision = 0) {
  const key = JSON.stringify([revision, rows.map(row => [row.id, row.type]).sort()]);
  const [result, setResult] = useState<{ key: string; values: Record<string, AgreementFinance>; failed: boolean }>({ key: '', values: emptyBalances, failed: false });
  useEffect(() => {
    const [, entries] = JSON.parse(key) as [number, [string, string][]];
    if (!entries.length) return;
    const controller = new AbortController();
    const batches = ['client', 'partner'].flatMap(type => {
      const ids = entries.filter(row => row[1] === type).map(row => row[0]);
      return Array.from({ length: Math.ceil(ids.length / batchSize) }, (_, index) =>
        new URLSearchParams({ type, ids: ids.slice(index * batchSize, (index + 1) * batchSize).join(',') }));
    });
    void (async () => {
      const values: Record<string, AgreementFinance> = {};
      let failed = false;
      for (const batch of batches) {
        if (controller.signal.aborted) return;
        try {
          const records = await request<AgreementFinance[]>('/bff/agreements/operational-balances?' + batch, { signal: controller.signal });
          for (const record of records) {
            const balance = financeAmount(record.balance);
            values[record.agreementId] = { ...record, balance, accrued: financeAmount(record.accrued), paid: financeAmount(record.paid), debtSince: balance < 0 ? record.debtSince ?? null : null };
          }
        } catch {
          failed = true;
        }
      }
      if (!controller.signal.aborted) setResult({ key, values, failed });
    })();
    return () => controller.abort();
  }, [key]);
  return result.key === key
    ? { values: result.values, failed: result.failed, loading: false }
    : { values: emptyBalances, failed: false, loading: rows.length > 0 };
}
