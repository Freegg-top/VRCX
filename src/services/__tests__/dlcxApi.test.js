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

import {
  createSearch,
  DLCXApiError,
  getLicenseInfo,
  getSearchStatus,
  getUserHistory
} from '../dlcxApi';

describe('dlcxApi search requests', () => {
  beforeEach(() => {
    mocks.execute.mockReset().mockResolvedValue({ status: 200, data: '{}' });
    mocks.setLicenseStatus.mockReset();
  });

  test('reads license search quota with GET before an explicit backfill', async () => {
    mocks.execute.mockResolvedValueOnce({ status: 200, data: '{"search_remaining":3}' });

    await expect(getLicenseInfo()).resolves.toEqual({ search_remaining: 3 });
    expect(mocks.execute).toHaveBeenCalledWith({
      url: 'https://dlcx.example.com/v1/license/info',
      method: 'GET',
      headers: { Authorization: 'Bearer license-key' }
    });
  });

  test('creates a lightweight search with POST and the existing bearer authentication', async () => {
    await createSearch('usr_a/b?');

    expect(mocks.execute).toHaveBeenCalledWith({
      url: 'https://dlcx.example.com/v1/user/usr_a%2Fb%3F/search',
      method: 'POST',
      headers: { Authorization: 'Bearer license-key' }
    });
    expect(mocks.setLicenseStatus).toHaveBeenCalledWith('ok');
  });

  test('reads search status by search id with GET and path encoding', async () => {
    await getSearchStatus('search/a?');

    expect(mocks.execute).toHaveBeenCalledWith({
      url: 'https://dlcx.example.com/v1/search/search%2Fa%3F',
      method: 'GET',
      headers: { Authorization: 'Bearer license-key' }
    });
  });

  test('requests history with the default offset and an explicit load-more offset', async () => {
    mocks.execute.mockResolvedValueOnce({ status: 200, data: '{"history":[]}' });
    await getUserHistory('usr_abc', 50);
    expect(mocks.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://dlcx.example.com/v1/user/usr_abc/history?limit=50&offset=0',
        method: 'GET'
      })
    );

    await getUserHistory('usr_abc', 200, 400);
    expect(mocks.execute).toHaveBeenLastCalledWith(
      expect.objectContaining({
        url: 'https://dlcx.example.com/v1/user/usr_abc/history?limit=200&offset=400',
        method: 'GET'
      })
    );
  });

  test('uses before_at and before_location instead of offset when a cursor is provided', async () => {
    await getUserHistory('usr_abc', 200, {
      at: '2026-01-01T00:00:00+00:00',
      location: 'wrld_a:123~region(eu)'
    });

    expect(mocks.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://dlcx.example.com/v1/user/usr_abc/history?limit=200&before_at=2026-01-01T00%3A00%3A00%2B00%3A00&before_location=wrld_a%3A123%7Eregion%28eu%29',
        method: 'GET'
      })
    );
    const url = mocks.execute.mock.calls[0][0].url;
    expect(url).not.toContain('offset=');
  });

  test('keeps the existing 404 isolation mapping for search', async () => {
    mocks.execute.mockResolvedValueOnce({ status: 404, data: '{}' });
    await expect(createSearch('usr_isolated')).rejects.toMatchObject({
      name: 'DLCXApiError',
      status: 404,
      kind: 'notFound'
    });
    expect(DLCXApiError).toBeDefined();
  });
});
