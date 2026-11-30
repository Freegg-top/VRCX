import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  setLicenseStatus: vi.fn()
}));

vi.mock('../webapi', () => ({
  default: { execute: mocks.execute }
}));

vi.mock('../../stores/settings/dlcx', () => ({
  useDLCXSettingsStore: () => ({
    apiBase: 'https://dlcx.example.com/',
    licenseKey: 'license-key',
    setLicenseStatus: mocks.setLicenseStatus
  })
}));

import { DLCXApiError, getLookupStatus, getUserHistory, triggerLookup } from '../dlcxApi';

describe('dlcxApi lookup requests', () => {
  beforeEach(() => {
    mocks.execute.mockReset().mockResolvedValue({ status: 200, data: '{}' });
    mocks.setLicenseStatus.mockReset();
  });

  test('submits lookup with POST and the existing bearer authentication', async () => {
    await triggerLookup('usr_a/b?');

    expect(mocks.execute).toHaveBeenCalledWith({
      url: 'https://dlcx.example.com/v1/user/usr_a%2Fb%3F/lookup',
      method: 'POST',
      headers: { Authorization: 'Bearer license-key' }
    });
    expect(mocks.setLicenseStatus).toHaveBeenCalledWith('ok');
  });

  test('reads lookup status with GET and encodes the user id', async () => {
    await getLookupStatus('usr_a/b?');

    expect(mocks.execute).toHaveBeenCalledWith({
      url: 'https://dlcx.example.com/v1/user/usr_a%2Fb%3F/lookup-status',
      method: 'GET',
      headers: { Authorization: 'Bearer license-key' }
    });
  });

  test('keeps synchronous history requests and the existing 404 error mapping', async () => {
    mocks.execute.mockResolvedValueOnce({ status: 200, data: '{"history":[]}' });
    await getUserHistory('usr_abc', 50);
    expect(mocks.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://dlcx.example.com/v1/user/usr_abc/history?limit=50',
        method: 'GET'
      })
    );

    mocks.execute.mockResolvedValueOnce({ status: 404, data: '{}' });
    await expect(triggerLookup('usr_isolated')).rejects.toMatchObject({
      name: 'DLCXApiError',
      status: 404,
      kind: 'notFound'
    });
    expect(DLCXApiError).toBeDefined();
  });
});
