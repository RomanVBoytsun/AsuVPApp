import { request } from './api';
import type { Contract } from './Contracts';

export const agreementTypes = [
  { id: 'client', title: 'Организации перевозок', resource: 'contracts.client' },
  { id: 'partner', title: 'С экспедиторами', resource: 'contracts.partner' },
] as const;
export type AgreementType = typeof agreementTypes[number]['id'];

export async function requestCompanyAgreementGroups(companyId: string, init?: RequestInit): Promise<Contract[][]> {
  const access = await request<{ permissions: Record<string, { view: boolean }> }>('/bff/access/me', init);
  const types = agreementTypes.filter(({ resource }) => access.permissions[resource]?.view === true);
  return Promise.all(types.map(({ id: type }) => requestAgreements(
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
