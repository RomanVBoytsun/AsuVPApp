import { beforeEach, expect, it, vi } from 'vitest';
import { request } from './api';
import { requestCompanyAgreementGroups } from './agreements-api';

vi.mock('./api', () => ({ request: vi.fn() }));
const mockRequest = vi.mocked(request);
beforeEach(() => mockRequest.mockReset());

it.each(['client', 'partner'])('loads only the allowed %s agreements for a counterparty', async type => {
  const init = { signal: new AbortController().signal };
  mockRequest.mockResolvedValueOnce({ permissions: { ['contracts.' + type]: { view: true } } });
  mockRequest.mockResolvedValueOnce([{ id: 'a', agreementName: 'Allowed agreement', type }]);
  const groups = await requestCompanyAgreementGroups('company & id', init);
  expect(mockRequest).toHaveBeenCalledTimes(2);
  expect(mockRequest).toHaveBeenLastCalledWith('/bff/agreements?type=' + type + '&companyId=company%20%26%20id', init, undefined);
  expect(groups[0][0].name).toBe('Allowed agreement');
});

it('does not request agreement data without permission to either type', async () => {
  mockRequest.mockResolvedValueOnce({ permissions: {} });
  expect(await requestCompanyAgreementGroups('company')).toEqual([]);
  expect(mockRequest).toHaveBeenCalledTimes(1);
});

it('does not hide a failure while checking permissions', async () => {
  mockRequest.mockRejectedValueOnce(new Error('Service unavailable'));
  await expect(requestCompanyAgreementGroups('company')).rejects.toThrow('Service unavailable');
  expect(mockRequest).toHaveBeenCalledTimes(1);
});
