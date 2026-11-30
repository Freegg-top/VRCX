import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, KeepAlive, nextTick, ref } from 'vue';

const state = vi.hoisted(() => ({
  licenseKey: null,
  licenseStatus: null,
  createSearch: vi.fn(),
  getSearchStatus: vi.fn(),
  getUserHistory: vi.fn(),
  triggerLookup: vi.fn(),
  getLookupStatus: vi.fn(),
  showUserDialog: vi.fn(),
  routerPush: vi.fn()
}));

vi.mock('pinia', () => ({ storeToRefs: (store) => store }));
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key, params) => {
      if (params?.start !== undefined) {
        return `${key}:${params.start}:${params.end}`;
      }
      return params?.count === undefined ? key : `${key}:${params.count}`;
    }
  })
}));
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: (...args) => state.routerPush(...args) })
}));

vi.mock('../../../services/dlcxApi', () => ({
  createSearch: (...args) => state.createSearch(...args),
  getSearchStatus: (...args) => state.getSearchStatus(...args),
  getUserHistory: (...args) => state.getUserHistory(...args),
  triggerLookup: (...args) => state.triggerLookup(...args),
  getLookupStatus: (...args) => state.getLookupStatus(...args)
}));
vi.mock('../../../services/dlcxUserCardData', () => ({
  isDLCXLicenseAvailable: ({ licenseKey, licenseStatus }) =>
    Boolean(String(licenseKey || '').trim()) &&
    ['ok', 'unknown', 'checking'].includes(licenseStatus)
}));
vi.mock('../../../coordinators/userCoordinator', () => ({
  showUserDialog: (...args) => state.showUserDialog(...args)
}));
vi.mock('../../../stores', () => ({
  useDLCXSettingsStore: () => ({ licenseKey: state.licenseKey, licenseStatus: state.licenseStatus })
}));
vi.mock('../../../components/Location.vue', () => ({
  default: {
    props: ['location', 'hint', 'link'],
    template: '<span class="location">{{ hint || location }}</span>'
  }
}));
vi.mock('../../../components/ui/avatar', () => ({
  Avatar: { template: '<span><slot /></span>' },
  AvatarImage: { props: ['src'], template: '<img :src="src" />' },
  AvatarFallback: { template: '<span><slot /></span>' }
}));
vi.mock('../../../components/ui/button', () => ({
  Button: {
    emits: ['click'],
    template: '<button v-bind="$attrs" @click="$emit(\'click\', $event)"><slot /></button>'
  }
}));
vi.mock('../../../components/ui/label', () => ({ Label: { template: '<label><slot /></label>' } }));
vi.mock('../../Settings/components/PlayerInput.vue', () => ({
  default: {
    name: 'PlayerInputStub',
    props: ['modelValue', 'disabled'],
    emits: ['update:modelValue', 'select'],
    template: '<input :value="modelValue" :disabled="disabled" readonly />'
  }
}));

import CloudLookupPage from '../CloudLookupPage.vue';

enableAutoUnmount(afterEach);

const candidate = (userId = 'usr_a', displayName = 'Player A') => ({
  usrId: userId,
  displayName,
  avatar: '',
  source: 'local'
});

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function historyRow(index) {
  return {
    at: `2026-01-01T00:${String(index % 60).padStart(2, '0')}:00Z`,
    location: `wrld_${index}:${index}`,
    instance_id: `${index}~region(eu)`,
    raw: { sequence: index }
  };
}

async function selectCandidate(wrapper, userId = 'usr_a', displayName = 'Player A') {
  const input = wrapper.getComponent({ name: 'PlayerInputStub' });
  const value = candidate(userId, displayName);
  input.vm.$emit('update:modelValue', value.usrId);
  input.vm.$emit('select', value);
  await nextTick();
}

async function submit(wrapper) {
  await wrapper.get('[data-testid="cloud-lookup-submit"]').trigger('click');
  await flushPromises();
}

describe('CloudLookupPage.vue', () => {
  beforeEach(() => {
    state.licenseKey = ref('license');
    state.licenseStatus = ref('ok');
    state.routerPush.mockReset();
    state.showUserDialog.mockReset();
    state.createSearch.mockReset().mockResolvedValue({ search_id: 'search_a', status: 'pending' });
    state.getSearchStatus.mockReset().mockResolvedValue({
      id: 'search_a',
      user_id: 'usr_a',
      status: 'done',
      result: { history: [] }
    });
    state.getUserHistory.mockReset().mockResolvedValue({
      user: null,
      history: [],
      archive: 'off',
      count: 0,
      has_more: false
    });
    state.triggerLookup.mockReset();
    state.getLookupStatus.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('selecting a candidate and searching never uses the old lookup ticket APIs', async () => {
    vi.useFakeTimers();
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);

    expect(
      wrapper.get('[data-testid="cloud-lookup-submit"]').attributes('disabled')
    ).toBeUndefined();
    expect(state.createSearch).not.toHaveBeenCalled();
    expect(state.getUserHistory).not.toHaveBeenCalled();

    await submit(wrapper);
    expect(state.getUserHistory).toHaveBeenCalledWith('usr_a', 200, 0);
    expect(state.createSearch).toHaveBeenCalledWith('usr_a');
    expect(state.getUserHistory.mock.invocationCallOrder[0]).toBeLessThan(
      state.createSearch.mock.invocationCallOrder[0]
    );
    expect(state.getSearchStatus).not.toHaveBeenCalled();
    expect(state.triggerLookup).not.toHaveBeenCalled();
    expect(state.getLookupStatus).not.toHaveBeenCalled();
    expect(wrapper.text()).not.toContain('view.feed.cloud_lookup.names_title');
    expect(wrapper.text()).not.toContain('view.feed.cloud_lookup.likely_title');
    expect(wrapper.text()).not.toContain('view.feed.cloud_lookup.totals_title');
  });

  test('requires authorization and clearly shows the license empty state', async () => {
    state.licenseKey.value = '';
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);

    expect(wrapper.get('[data-testid="cloud-lookup-license"]').exists()).toBe(true);
    expect(state.createSearch).not.toHaveBeenCalled();
    expect(state.getSearchStatus).not.toHaveBeenCalled();
    expect(state.getUserHistory).not.toHaveBeenCalled();
  });

  test('shows 12 has_more=false records immediately and still creates a search', async () => {
    vi.useFakeTimers();
    state.getUserHistory.mockResolvedValue({
      user: { display_name: 'Fast Profile' },
      history: Array.from({ length: 12 }, (_, index) => historyRow(index)),
      archive: 'merged',
      count: 12,
      has_more: false
    });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);

    expect(state.getUserHistory).toHaveBeenCalledWith('usr_a', 200, 0);
    expect(wrapper.findAll('[data-testid="cloud-lookup-history-entry"]')).toHaveLength(12);
    expect(wrapper.get('[data-testid="cloud-lookup-profile-name"]').text()).toBe('Fast Profile');
    expect(wrapper.find('[data-testid="cloud-lookup-previous-names"]').exists()).toBe(false);
    expect(state.createSearch).toHaveBeenCalledTimes(1);
    expect(state.createSearch).toHaveBeenCalledWith('usr_a');
    expect(state.getSearchStatus).not.toHaveBeenCalled();
    expect(wrapper.get('[data-testid="cloud-lookup-progress"]').text()).toContain(
      'view.feed.cloud_lookup.background_completion'
    );
    expect(vi.getTimerCount()).toBe(1);
  });

  test('reloads canonical history on done without replacing a non-empty first page with result rows', async () => {
    vi.useFakeTimers();
    state.getUserHistory
      .mockResolvedValueOnce({
        user: { display_name: 'Local Profile' },
        history: [historyRow(1)],
        count: 1,
        has_more: false
      })
      .mockResolvedValueOnce({
        user: { display_name: 'Canonical Profile' },
        history: [{ at: '2026-02-01T12:00:00Z', location: 'wrld_canonical:1' }],
        count: 1,
        has_more: false
      });
    state.getSearchStatus.mockResolvedValueOnce({
      id: 'search_a',
      status: 'done',
      result: { history: [{ at: '2026-02-02T12:00:00Z', location: 'wrld_result:1' }] }
    });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);
    expect(wrapper.get('.location').text()).toBe('wrld_1:1');

    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();

    expect(state.getUserHistory).toHaveBeenCalledTimes(2);
    expect(state.getUserHistory).toHaveBeenLastCalledWith('usr_a', 200, 0);
    expect(wrapper.get('.location').text()).toBe('wrld_canonical:1');
    expect(wrapper.text()).not.toContain('wrld_result:1');
    expect(wrapper.get('[data-testid="cloud-lookup-profile-name"]').text()).toBe(
      'Canonical Profile'
    );
  });

  test('keeps old rows on malformed canonical payloads and retries the first page with metadata intact', async () => {
    vi.useFakeTimers();
    const nextCursor = { at: '2026-01-01T00:01:00Z', location: 'wrld_1:1' };
    state.getUserHistory
      .mockResolvedValueOnce({
        user: { display_name: 'Preserved Profile' },
        history: [historyRow(1)],
        archive: 'offline',
        count: 2,
        has_more: true,
        next_cursor: nextCursor
      })
      .mockResolvedValueOnce({ user: null, archive: 'offline' })
      .mockResolvedValueOnce({
        user: null,
        history: [historyRow(2)],
        count: 1,
        has_more: false
      });
    state.getSearchStatus.mockResolvedValueOnce({ id: 'search_a', status: 'done', result: {} });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);

    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();

    expect(wrapper.get('.location').text()).toBe('wrld_1:1');
    expect(wrapper.get('[data-testid="cloud-lookup-history-error"]').text()).toContain(
      'view.feed.cloud_lookup.query_error'
    );
    expect(state.getUserHistory).toHaveBeenCalledTimes(2);

    await wrapper.get('[data-testid="cloud-lookup-history-error"] button').trigger('click');
    await flushPromises();

    expect(state.getUserHistory).toHaveBeenLastCalledWith('usr_a', 200, 0);
    expect(wrapper.get('.location').text()).toBe('wrld_2:2');
    expect(wrapper.get('[data-testid="cloud-lookup-profile-name"]').text()).toBe(
      'Preserved Profile'
    );
    expect(wrapper.text()).toContain('view.feed.cloud_lookup.archive_offline');
    expect(wrapper.find('[data-testid="cloud-lookup-history-error"]').exists()).toBe(false);
  });

  test('polls after two seconds, renders partial immediately, and loads canonical history on done', async () => {
    vi.useFakeTimers();
    state.getSearchStatus
      .mockReset()
      .mockResolvedValueOnce({
        id: 'search_a',
        user_id: 'usr_a',
        status: 'running',
        progress: { current_page: 2, oldest_seen: '2026-01-01T00:00:00Z', new_rows: 20 }
      })
      .mockResolvedValueOnce({
        id: 'search_a',
        user_id: 'usr_a',
        status: 'partial',
        result: {
          user: { display_name: 'Partial Profile' },
          history: [
            { at: '2026-01-02T00:00:00Z', location: 'wrld_partial:1', raw: { platform: 'pc' } }
          ]
        }
      })
      .mockResolvedValueOnce({
        id: 'search_a',
        user_id: 'usr_a',
        status: 'done',
        result: { history: [{ at: '2026-01-02T00:00:00Z', location: 'wrld_partial:1' }] }
      });
    state.getUserHistory
      .mockResolvedValueOnce({ user: null, history: [], archive: 'off', count: 0, has_more: false })
      .mockResolvedValueOnce({
        user: { display_name: 'Canonical Profile' },
        history: [{ detected_at: '2026-01-03T00:00:00Z', location: 'wrld_done:2' }],
        archive: 'off',
        count: 1,
        has_more: false
      });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);

    await vi.advanceTimersByTimeAsync(1999);
    expect(state.getSearchStatus).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await flushPromises();
    expect(state.getSearchStatus).toHaveBeenCalledWith('search_a');
    expect(wrapper.get('[data-testid="cloud-lookup-current-page"]').text()).toBe('2');
    expect(wrapper.get('[data-testid="cloud-lookup-new-rows"]').text()).toBe('20');

    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();
    expect(wrapper.findAll('[data-testid="cloud-lookup-history-entry"]')).toHaveLength(1);
    expect(wrapper.get('.location').text()).toBe('wrld_partial:1');
    expect(wrapper.get('[data-testid="cloud-lookup-profile-name"]').text()).toBe('Partial Profile');
    expect(wrapper.get('[data-testid="cloud-lookup-history-platform"]').text()).toBe('pc');
    expect(state.getUserHistory).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();
    expect(state.getUserHistory).toHaveBeenCalledTimes(2);
    expect(state.getUserHistory).toHaveBeenLastCalledWith('usr_a', 200, 0);
    expect(wrapper.get('.location').text()).toBe('wrld_done:2');
    expect(wrapper.get('[data-testid="cloud-lookup-profile-name"]').text()).toBe(
      'Canonical Profile'
    );

    await vi.advanceTimersByTimeAsync(6000);
    expect(state.getSearchStatus).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('shows partial result rows when the first poll returns error with a result', async () => {
    vi.useFakeTimers();
    state.getSearchStatus.mockReset().mockResolvedValue({
      id: 'search_a',
      user_id: 'usr_a',
      status: 'error',
      error: 'source failed',
      result: {
        user: { display_name: 'Recovered Partial Profile' },
        history: [
          {
            detected_at: '2026-01-02T10:00:00Z',
            location: 'wrld_error_partial:1',
            raw: { platform: 'pc' }
          }
        ]
      }
    });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);
    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();

    expect(wrapper.get('[data-testid="cloud-lookup-error"]').exists()).toBe(true);
    expect(wrapper.findAll('[data-testid="cloud-lookup-history-entry"]')).toHaveLength(1);
    expect(wrapper.get('.location').text()).toBe('wrld_error_partial:1');
    expect(wrapper.get('[data-testid="cloud-lookup-profile-name"]').text()).toBe(
      'Recovered Partial Profile'
    );
    expect(wrapper.find('[data-testid="cloud-lookup-empty"]').exists()).toBe(false);
    expect(state.getUserHistory).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('keeps rows and offers retry when polling status returns notFound', async () => {
    vi.useFakeTimers();
    state.getUserHistory.mockResolvedValue({
      user: { display_name: 'Preserved Profile' },
      history: [historyRow(4)],
      count: 1,
      has_more: false
    });
    state.getSearchStatus.mockRejectedValueOnce({ kind: 'notFound', message: 'missing search' });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);

    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();

    expect(wrapper.get('[data-testid="cloud-lookup-error"]').text()).toContain(
      'view.feed.cloud_lookup.query_error'
    );
    expect(wrapper.find('[data-testid="cloud-lookup-empty"]').exists()).toBe(false);
    expect(wrapper.get('.location').text()).toBe('wrld_4:4');
    expect(wrapper.get('[data-testid="cloud-lookup-profile-name"]').text()).toBe(
      'Preserved Profile'
    );
    expect(wrapper.text()).not.toContain('missing search');
    expect(vi.getTimerCount()).toBe(0);

    await wrapper.get('[data-testid="cloud-lookup-error"] button').trigger('click');
    await flushPromises();
    expect(state.getUserHistory).toHaveBeenCalledTimes(2);
    expect(state.createSearch).toHaveBeenCalledTimes(2);
  });

  test('merges a same-world period and preserves every expandable raw observation and detail', async () => {
    vi.useFakeTimers();
    const rows = [
      {
        detected_at: '2026-01-02T10:00:00Z',
        location: 'wrld_same:1',
        instance_id: '1~region(eu)',
        world_name: 'Same World',
        raw: {
          access_region: 'eu',
          platform: 'standalonewindows',
          client: '2026.1.1',
          source_row: 1
        }
      },
      {
        at: '2026-01-02T11:00:00Z',
        location: 'wrld_same:2',
        instance_id: '2~region(us)',
        raw: { region: 'us', source_row: 2 }
      }
    ];
    state.getUserHistory.mockResolvedValue({
      user: null,
      history: rows,
      archive: 'merged',
      count: 2,
      has_more: false
    });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);

    expect(state.createSearch).toHaveBeenCalledTimes(1);
    const entries = wrapper.findAll('[data-testid="cloud-lookup-history-entry"]');
    expect(entries).toHaveLength(1);
    expect(entries[0].get('[data-testid="cloud-lookup-segment-details"]').text()).toContain(
      'view.feed.cloud_lookup.segment_observations:2'
    );
    expect(entries[0].get('.location').text()).toBe('Same World');
    const observations = entries[0].findAll('[data-testid="cloud-lookup-history-observation"]');
    expect(observations).toHaveLength(2);
    expect(
      observations[0].get('[data-testid="cloud-lookup-history-recorded"]').attributes('datetime')
    ).toBe('2026-01-02T11:00:00Z');
    expect(
      observations[1].get('[data-testid="cloud-lookup-history-recorded"]').attributes('datetime')
    ).toBe('2026-01-02T10:00:00Z');
    expect(observations[1].get('[data-testid="cloud-lookup-history-instance"]').text()).toBe(
      '1~region(eu)'
    );
    expect(observations[1].get('[data-testid="cloud-lookup-history-region"]').text()).toBe('eu');
    expect(observations[1].get('[data-testid="cloud-lookup-history-platform"]').text()).toBe(
      'standalonewindows'
    );
    expect(observations[1].get('[data-testid="cloud-lookup-history-client"]').text()).toBe(
      '2026.1.1'
    );
    const details = entries[0].findAll('[data-testid="cloud-lookup-history-details"]');
    expect(details[0].text()).toContain('"source_row": 2');
    expect(details[1].text()).toContain('"source_row": 1');
    expect(wrapper.find('[data-testid="cloud-lookup-load-more"]').exists()).toBe(false);
  });

  test('recomputes segment boundaries across pages and keeps a later return as another period', async () => {
    vi.useFakeTimers();
    const nextCursor = { at: '2026-01-02T11:00:00Z', location: 'wrld_a:2' };
    state.getUserHistory
      .mockResolvedValueOnce({
        user: null,
        history: [
          { at: '2026-01-02T12:00:00Z', location: 'wrld_a:3', world_id: 'wrld_a' },
          { at: '2026-01-02T11:00:00Z', location: 'wrld_a:2', world_id: 'wrld_a' }
        ],
        count: 5,
        has_more: true,
        next_cursor: nextCursor
      })
      .mockResolvedValueOnce({
        user: null,
        history: [
          { at: '2026-01-02T10:00:00Z', location: 'wrld_a:1', world_id: 'wrld_a' },
          { at: '2026-01-02T09:00:00Z', location: 'wrld_b:1', world_id: 'wrld_b' },
          { at: '2026-01-02T08:00:00Z', location: 'wrld_a:0', world_id: 'wrld_a' }
        ],
        count: 5,
        has_more: false
      });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);
    expect(wrapper.findAll('[data-testid="cloud-lookup-history-entry"]')).toHaveLength(1);

    await wrapper.get('[data-testid="cloud-lookup-load-more"]').trigger('click');
    await flushPromises();

    expect(state.getUserHistory).toHaveBeenLastCalledWith('usr_a', 200, nextCursor);
    const entries = wrapper.findAll('[data-testid="cloud-lookup-history-entry"]');
    expect(entries).toHaveLength(3);
    expect(entries.map((entry) => entry.get('.location').text())).toEqual([
      'wrld_a:3',
      'wrld_b:1',
      'wrld_a:0'
    ]);
    expect(entries[0].findAll('[data-testid="cloud-lookup-history-observation"]')).toHaveLength(3);
    expect(entries[1].findAll('[data-testid="cloud-lookup-history-observation"]')).toHaveLength(1);
    expect(entries[2].findAll('[data-testid="cloud-lookup-history-observation"]')).toHaveLength(1);
  });

  test('queues canonical refresh behind load-more, merges pages, deduplicates, and preserves progress', async () => {
    vi.useFakeTimers();
    const firstRow = { at: '2026-01-02T12:00:00Z', location: 'wrld_a:3', world_id: 'wrld_a' };
    const secondRow = { at: '2026-01-02T11:00:00Z', location: 'wrld_a:2', world_id: 'wrld_a' };
    const latestRow = { at: '2026-01-02T13:00:00Z', location: 'wrld_a:4', world_id: 'wrld_a' };
    const firstCursor = { at: firstRow.at, location: firstRow.location };
    const loadedCursor = { at: secondRow.at, location: secondRow.location };
    const canonicalCursor = { at: latestRow.at, location: latestRow.location };
    const secondResponse = deferred();
    state.getUserHistory
      .mockResolvedValueOnce({
        user: { display_name: 'Multi-page Profile' },
        history: [firstRow],
        archive: 'offline',
        has_more: true,
        next_cursor: firstCursor
      })
      .mockImplementationOnce(() => secondResponse.promise)
      .mockResolvedValueOnce({
        user: null,
        history: [latestRow, firstRow],
        has_more: true,
        next_cursor: canonicalCursor
      })
      .mockResolvedValueOnce({ history: [], has_more: false });
    state.getSearchStatus.mockResolvedValueOnce({ id: 'search_a', status: 'done', result: {} });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);

    await wrapper.get('[data-testid="cloud-lookup-load-more"]').trigger('click');
    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();
    expect(state.getUserHistory).toHaveBeenCalledTimes(2);

    secondResponse.resolve({
      user: null,
      history: [firstRow, secondRow],
      has_more: true,
      next_cursor: loadedCursor
    });
    await flushPromises();

    expect(state.getUserHistory).toHaveBeenCalledTimes(3);
    expect(state.getUserHistory).toHaveBeenLastCalledWith('usr_a', 200, 0);
    expect(wrapper.get('[data-testid="cloud-lookup-history-count"]').text()).toBe(
      'view.feed.cloud_lookup.history_loaded:3'
    );
    expect(wrapper.findAll('[data-testid="cloud-lookup-history-entry"]')).toHaveLength(1);
    expect(wrapper.findAll('[data-testid="cloud-lookup-history-observation"]')).toHaveLength(3);
    expect(wrapper.get('[data-testid="cloud-lookup-profile-name"]').text()).toBe(
      'Multi-page Profile'
    );
    expect(wrapper.text()).toContain('view.feed.cloud_lookup.archive_offline');

    await wrapper.get('[data-testid="cloud-lookup-load-more"]').trigger('click');
    await flushPromises();
    expect(state.getUserHistory).toHaveBeenLastCalledWith('usr_a', 200, loadedCursor);
    expect(wrapper.find('[data-testid="cloud-lookup-load-more"]').exists()).toBe(false);
  });

  test('supports history disclosure, profile buttons, and approximate previous-name periods', async () => {
    vi.useFakeTimers();
    state.getUserHistory.mockResolvedValue({
      user: { display_name: 'Current Name' },
      history: [historyRow(1)],
      previous_names: [
        { display_name: ' current name ', observations: 8 },
        {
          display_name: 'Former Name',
          first_seen: '2025-12-01T12:00:00Z',
          last_seen: '2026-01-01T12:00:00Z',
          observations: 3
        },
        { display_name: ' former name ', observations: 9 },
        { display_name: 'Name Without Times', observations: 1 }
      ],
      count: 1,
      has_more: false
    });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);

    await wrapper.get('[data-testid="cloud-lookup-profile-avatar"]').trigger('click');
    await wrapper.get('[data-testid="cloud-lookup-profile-name"]').trigger('click');
    expect(state.showUserDialog).toHaveBeenNthCalledWith(1, 'usr_a');
    expect(state.showUserDialog).toHaveBeenNthCalledWith(2, 'usr_a');

    const names = wrapper.get('[data-testid="cloud-lookup-previous-names"]');
    const nameItems = names.findAll('[data-testid="cloud-lookup-previous-name"]');
    expect(nameItems).toHaveLength(2);
    expect(nameItems[0].text()).toContain('Former Name');
    expect(nameItems[0].text()).not.toContain('former name ');
    expect(names.text()).not.toContain(' current name ');
    expect(names.text()).toContain('view.feed.cloud_lookup.previous_names_description');
    expect(names.get('[data-testid="cloud-lookup-previous-name-period"]').text()).toContain(
      '2025-12-01'
    );
    expect(names.get('[data-testid="cloud-lookup-previous-name-period"]').text()).toContain(
      '2026-01-01'
    );
    expect(names.text()).toContain('view.feed.cloud_lookup.previous_name_observations:3');
    expect(names.findAll('[data-testid="cloud-lookup-previous-name-period"]')[1].text()).toBe('—');

    const toggle = wrapper.get('[data-testid="cloud-lookup-history-toggle"]');
    expect(toggle.attributes('aria-controls')).toBe('cloud-lookup-history-content');
    expect(toggle.attributes('aria-expanded')).toBe('true');
    expect(toggle.classes()).toContain('min-h-6');
    expect(wrapper.get('section[aria-labelledby="cloud-lookup-history-title"] h2').attributes('id')).toBe(
      'cloud-lookup-history-title'
    );
    expect(wrapper.find('#cloud-lookup-history-content').exists()).toBe(true);
    await toggle.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(wrapper.find('#cloud-lookup-history-content').exists()).toBe(true);
    expect(wrapper.get('#cloud-lookup-history-content').isVisible()).toBe(false);
    expect(wrapper.find('[data-testid="cloud-lookup-history-count"]').exists()).toBe(true);
    await toggle.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('true');
    expect(wrapper.findAll('[data-testid="cloud-lookup-history-entry"]')).toHaveLength(1);
  });

  test('keeps first-page records and cursor loading usable during background completion', async () => {
    vi.useFakeTimers();
    const firstPage = Array.from({ length: 200 }, (_, index) => historyRow(index));
    const nextCursor = { at: '2026-01-01T00:00:00Z', location: 'wrld_199:199' };
    const searchRequest = deferred();
    state.createSearch.mockImplementationOnce(() => searchRequest.promise);
    state.getUserHistory
      .mockResolvedValueOnce({
        user: null,
        history: firstPage,
        count: 200,
        has_more: true,
        next_cursor: nextCursor
      })
      .mockResolvedValueOnce({
        user: null,
        history: [historyRow(200)],
        count: 200,
        has_more: false
      });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);

    expect(wrapper.findAll('[data-testid="cloud-lookup-history-entry"]')).toHaveLength(200);
    expect(state.createSearch).toHaveBeenCalledTimes(1);
    searchRequest.resolve({ search_id: 'search_a', status: 'pending' });
    await flushPromises();
    expect(wrapper.get('[data-testid="cloud-lookup-progress"]').text()).toContain(
      'view.feed.cloud_lookup.background_completion'
    );
    await wrapper.get('[data-testid="cloud-lookup-load-more"]').trigger('click');
    await flushPromises();
    expect(state.getUserHistory).toHaveBeenLastCalledWith('usr_a', 200, nextCursor);
    expect(wrapper.findAll('[data-testid="cloud-lookup-history-entry"]')).toHaveLength(201);

    state.getSearchStatus.mockResolvedValueOnce({
      id: 'search_a',
      user_id: 'usr_a',
      status: 'partial',
      result: { history: [historyRow(999)] }
    });
    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();
    expect(wrapper.findAll('[data-testid="cloud-lookup-history-entry"]')).toHaveLength(201);
    expect(wrapper.text()).not.toContain('wrld_999:999');
    expect(state.getUserHistory).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });

  test('loads more with the current row count, prevents concurrent requests, and stops on a short page', async () => {
    vi.useFakeTimers();
    const firstPage = Array.from({ length: 200 }, (_, index) => historyRow(index));
    const secondPage = Array.from({ length: 200 }, (_, index) => historyRow(index + 200));
    const secondResponse = deferred();
    state.getUserHistory
      .mockResolvedValueOnce({ user: null, history: firstPage, count: 401, has_more: true })
      .mockImplementationOnce(() => secondResponse.promise)
      .mockResolvedValueOnce({
        user: null,
        history: [historyRow(400)],
        count: 401,
        has_more: true
      });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);

    expect(wrapper.findAll('[data-testid="cloud-lookup-history-entry"]')).toHaveLength(200);
    const loadMore = wrapper.get('[data-testid="cloud-lookup-load-more"]');
    await loadMore.trigger('click');
    await loadMore.trigger('click');
    await flushPromises();
    expect(state.getUserHistory).toHaveBeenCalledTimes(2);
    expect(state.getUserHistory).toHaveBeenLastCalledWith('usr_a', 200, 200);

    secondResponse.resolve({ user: null, history: secondPage, count: 401, has_more: true });
    await flushPromises();
    expect(wrapper.findAll('[data-testid="cloud-lookup-history-entry"]')).toHaveLength(400);
    expect(wrapper.get('[data-testid="cloud-lookup-history-count"]').text()).toBe(
      'view.feed.cloud_lookup.history_loaded:400'
    );
    expect(wrapper.get('[data-testid="cloud-lookup-history-count"]').text()).not.toContain('401');

    await wrapper.get('[data-testid="cloud-lookup-load-more"]').trigger('click');
    await flushPromises();
    expect(state.getUserHistory).toHaveBeenLastCalledWith('usr_a', 200, 400);
    expect(wrapper.findAll('[data-testid="cloud-lookup-history-entry"]')).toHaveLength(401);
    expect(wrapper.find('[data-testid="cloud-lookup-load-more"]').exists()).toBe(false);
    expect(
      wrapper
        .findAll('[data-testid="cloud-lookup-history-details"]')
        .some((details) => details.text().includes('"sequence": 0'))
    ).toBe(true);
  });

  test('retains rows after cursor load-more failure and retries the same cursor without duplicates', async () => {
    vi.useFakeTimers();
    const firstPage = Array.from({ length: 200 }, (_, index) => historyRow(index));
    const nextCursor = { at: '2026-01-01T00:00:00Z', location: 'wrld_199:199' };
    state.getUserHistory
      .mockResolvedValueOnce({
        user: null,
        history: firstPage,
        count: 201,
        has_more: true,
        next_cursor: nextCursor
      })
      .mockRejectedValueOnce({ kind: 'network' })
      .mockResolvedValueOnce({
        user: null,
        history: [historyRow(200)],
        count: 201,
        has_more: false
      });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);

    await wrapper.get('[data-testid="cloud-lookup-load-more"]').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('[data-testid="cloud-lookup-history-entry"]')).toHaveLength(200);
    expect(wrapper.get('[data-testid="cloud-lookup-history-error"]').text()).toContain(
      'view.feed.cloud_lookup.network_error'
    );
    expect(wrapper.find('[data-testid="cloud-lookup-load-more"]').exists()).toBe(false);

    await wrapper.get('[data-testid="cloud-lookup-history-error"] button').trigger('click');
    await flushPromises();
    expect(state.getUserHistory).toHaveBeenLastCalledWith('usr_a', 200, nextCursor);
    expect(wrapper.findAll('[data-testid="cloud-lookup-history-entry"]')).toHaveLength(201);
    expect(wrapper.find('[data-testid="cloud-lookup-history-error"]').exists()).toBe(false);
  });

  test('cancel clears history loading state and ignores late load-more rows', async () => {
    vi.useFakeTimers();
    const nextCursor = { at: '2026-01-01T00:01:00Z', location: 'wrld_1:1' };
    const secondResponse = deferred();
    state.getUserHistory
      .mockResolvedValueOnce({
        history: [historyRow(1)],
        has_more: true,
        next_cursor: nextCursor
      })
      .mockImplementationOnce(() => secondResponse.promise);
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);
    await wrapper.get('[data-testid="cloud-lookup-load-more"]').trigger('click');
    expect(wrapper.get('[data-testid="cloud-lookup-load-more"]').text()).toContain(
      'view.feed.cloud_lookup.history_loading_more'
    );

    await wrapper.get('[data-testid="cloud-lookup-cancel"]').trigger('click');
    expect(wrapper.get('[data-testid="cloud-lookup-load-more"]').attributes('disabled')).toBeUndefined();
    expect(wrapper.get('[data-testid="cloud-lookup-load-more"]').text()).not.toContain(
      'view.feed.cloud_lookup.history_loading_more'
    );

    secondResponse.resolve({ history: [historyRow(2)], has_more: false });
    await flushPromises();
    expect(wrapper.findAll('[data-testid="cloud-lookup-history-observation"]')).toHaveLength(1);
  });

  test('retries failed initial history before creating the explicit search', async () => {
    state.getUserHistory
      .mockRejectedValueOnce({ kind: 'network' })
      .mockResolvedValueOnce({ user: null, history: [historyRow(9)], count: 1, has_more: false });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);

    expect(wrapper.get('[data-testid="cloud-lookup-error"]').exists()).toBe(true);
    expect(state.createSearch).not.toHaveBeenCalled();

    await wrapper.get('[data-testid="cloud-lookup-error"] button').trigger('click');
    await flushPromises();
    expect(state.createSearch).toHaveBeenCalledTimes(1);
    expect(state.getUserHistory).toHaveBeenCalledTimes(2);
    expect(wrapper.get('.location').text()).toBe('wrld_9:9');
  });

  test('uses a non-sensitive empty state for isolated users and no-data search errors', async () => {
    vi.useFakeTimers();
    state.getUserHistory.mockRejectedValueOnce({
      kind: 'notFound',
      message: 'isolated private user'
    });
    const isolated = mount(CloudLookupPage);
    await selectCandidate(isolated);
    await submit(isolated);
    expect(isolated.get('[data-testid="cloud-lookup-empty"]').exists()).toBe(true);
    expect(isolated.text()).not.toContain('isolated private user');
    isolated.unmount();

    state.createSearch.mockResolvedValueOnce({ search_id: 'search_empty', status: 'pending' });
    state.getSearchStatus.mockResolvedValueOnce({
      id: 'search_empty',
      status: 'error',
      error: 'no data'
    });
    const empty = mount(CloudLookupPage);
    await selectCandidate(empty);
    await submit(empty);
    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();
    expect(empty.get('[data-testid="cloud-lookup-empty"]').exists()).toBe(true);
    expect(state.getUserHistory).toHaveBeenCalledTimes(2);
  });

  test('allows createSearch notFound to use the non-sensitive empty state', async () => {
    state.createSearch.mockRejectedValueOnce({ kind: 'notFound', message: 'private user details' });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);

    expect(wrapper.get('[data-testid="cloud-lookup-empty"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="cloud-lookup-error"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('private user details');
  });

  test.each([
    ['network', 'view.feed.cloud_lookup.network_error'],
    ['unauthorized', 'view.feed.cloud_lookup.authorization_error'],
    ['forbidden', 'view.feed.cloud_lookup.authorization_error']
  ])('retains a clear %s search failure and allows explicit retry', async (kind, messageKey) => {
    state.getUserHistory.mockResolvedValue({
      user: null,
      history: [historyRow(7)],
      count: 1,
      has_more: false
    });
    state.createSearch.mockRejectedValueOnce({ kind });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);

    expect(wrapper.get('[data-testid="cloud-lookup-error"]').text()).toContain(messageKey);
    expect(wrapper.get('.location').text()).toBe('wrld_7:7');
    await wrapper.get('[data-testid="cloud-lookup-error"] button').trigger('click');
    await flushPromises();
    expect(state.createSearch).toHaveBeenCalledTimes(2);
    expect(state.triggerLookup).not.toHaveBeenCalled();
  });

  test('resets pagination and ignores late A responses after switching to B', async () => {
    vi.useFakeTimers();
    const searchA = deferred();
    const searchB = deferred();
    state.createSearch.mockImplementation((userId) =>
      userId === 'usr_a' ? searchA.promise : searchB.promise
    );
    state.getUserHistory.mockImplementation(async (userId) => ({
      user: { user_id: userId, display_name: `${userId} profile` },
      history: [],
      count: 0,
      has_more: false
    }));
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper, 'usr_a', 'Player A');
    await submit(wrapper);
    await wrapper.get('[data-testid="cloud-lookup-cancel"]').trigger('click');
    await selectCandidate(wrapper, 'usr_b', 'Player B');
    await submit(wrapper);

    searchB.resolve({ search_id: 'search_b', status: 'pending' });
    await flushPromises();
    state.getSearchStatus.mockResolvedValueOnce({
      id: 'search_b',
      user_id: 'usr_b',
      status: 'done',
      result: {}
    });
    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();
    expect(state.getSearchStatus).toHaveBeenCalledWith('search_b');
    expect(state.getUserHistory).toHaveBeenCalledWith('usr_b', 200, 0);
    expect(wrapper.get('[data-testid="cloud-lookup-profile-name"]').text()).toBe('usr_b profile');

    searchA.resolve({ search_id: 'search_a', status: 'pending' });
    await vi.advanceTimersByTimeAsync(10000);
    await flushPromises();
    expect(state.getSearchStatus).toHaveBeenCalledTimes(1);
    expect(state.getSearchStatus).not.toHaveBeenCalledWith('search_a');
    expect(state.getUserHistory.mock.calls.filter(([userId]) => userId === 'usr_a')).toHaveLength(
      1
    );
    expect(wrapper.get('[data-testid="cloud-lookup-profile-name"]').text()).toBe('usr_b profile');
  });

  test('cancel, deactivation, unmount, and lost authorization clear polling and invalidate responses', async () => {
    vi.useFakeTimers();
    const visible = ref(true);
    const Host = defineComponent({
      setup: () => () => h(KeepAlive, () => (visible.value ? h(CloudLookupPage) : null))
    });
    const host = mount(Host);
    const wrapper = host.getComponent(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);
    expect(vi.getTimerCount()).toBe(1);

    visible.value = false;
    await nextTick();
    await vi.advanceTimersByTimeAsync(10000);
    expect(state.getSearchStatus).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    host.unmount();

    const cancelled = mount(CloudLookupPage);
    await selectCandidate(cancelled);
    await submit(cancelled);
    await cancelled.get('[data-testid="cloud-lookup-cancel"]').trigger('click');
    await vi.advanceTimersByTimeAsync(10000);
    expect(cancelled.text()).toContain('view.feed.cloud_lookup.cancelled');
    expect(state.getSearchStatus).not.toHaveBeenCalled();
    cancelled.unmount();
    expect(vi.getTimerCount()).toBe(0);

    const unauthorized = mount(CloudLookupPage);
    await selectCandidate(unauthorized);
    await submit(unauthorized);
    state.licenseStatus.value = 'invalid';
    await nextTick();
    await vi.advanceTimersByTimeAsync(10000);
    expect(state.getSearchStatus).not.toHaveBeenCalled();
    expect(unauthorized.get('[data-testid="cloud-lookup-license"]').exists()).toBe(true);
  });
});
