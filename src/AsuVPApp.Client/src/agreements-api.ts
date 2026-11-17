import { request } from './api';
import type { Contract } from './Contracts';

export async function requestCompanyAgreementGroups(companyId: string, init?: RequestInit): Promise<Contract[][]> {
  const access = await request<{ permissions: Record<string, { view: boolean }> }>('/bff/access/me', init);
  const types = ['client', 'partner'].filter(type => access.permissions['contracts.' + type]?.view === true);
  return Promise.all(types.map(type => requestAgreements(
    '/bff/agreements?type=' + type + '&companyId=' + encodeURIComponent(companyId), init)));
}

// Public API names are mapped once to the existing card/filter view model.
type AgreementResponse = Omit<Contract, 'number' | 'date' | 'name' | 'customer' | 'performer'> & {
  agreementNumber?: string | null;
  agreementDate?: string | null;
  agreementName?: string | null;
  customerName?: string | null;
  performerName?: string | null;
};

export async function requestAgreements(path: string, init?: RequestInit, onResponse?: (response: Response) => void): Promise<Contract[]> {
  const rows = await request<AgreementResponse[]>(path, init, onResponse);
  return rows.map(({ agreementNumber, agreementDate, agreementName, customerName, performerName, ...rest }) => ({
    ...rest, number: agreementNumber ?? null, date: agreementDate ?? null, name: agreementName ?? null,
    customer: customerName ?? null, performer: performerName ?? null,
  }));
}
