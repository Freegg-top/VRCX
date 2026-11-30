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
  routerPush: vi.fn()
}));

vi.mock('pinia', () => ({ storeToRefs: (store) => store }));
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key, params) => (params?.count === undefined ? key : `${key}:${params.count}`)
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

async function finishSearch(wrapper, result = { history: [] }) {
  state.getSearchStatus.mockResolvedValueOnce({
    id: 'search_a',
    user_id: 'usr_a',
    status: 'done',
    result
  });
  await vi.advanceTimersByTimeAsync(2000);
  await flushPromises();
}

describe('CloudLookupPage.vue', () => {
  beforeEach(() => {
    state.licenseKey = ref('license');
    state.licenseStatus = ref('ok');
    state.routerPush.mockReset();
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

  test('shows a short non-empty history immediately without creating a search', async () => {
    vi.useFakeTimers();
    state.getUserHistory.mockResolvedValue({
      user: { display_name: 'Fast Profile' },
      history: [historyRow(1)],
      archive: 'merged',
      count: 1,
      has_more: false
    });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);

    expect(state.getUserHistory).toHaveBeenCalledWith('usr_a', 200, 0);
    expect(wrapper.findAll('[data-testid="cloud-lookup-history-entry"]')).toHaveLength(1);
    expect(wrapper.get('[data-testid="cloud-lookup-profile-name"]').text()).toBe('Fast Profile');
    expect(state.createSearch).not.toHaveBeenCalled();
    expect(state.getSearchStatus).not.toHaveBeenCalled();
    expect(wrapper.find('[data-testid="cloud-lookup-progress"]').exists()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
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

  test('renders every raw source row without merging ranges and keeps instance, region, recorded time, and details', async () => {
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

    expect(state.createSearch).not.toHaveBeenCalled();
    const entries = wrapper.findAll('[data-testid="cloud-lookup-history-entry"]');
    expect(entries).toHaveLength(2);
    expect(
      entries[0].get('[data-testid="cloud-lookup-history-recorded"]').attributes('datetime')
    ).toBe('2026-01-02T10:00:00Z');
    expect(
      entries[1].get('[data-testid="cloud-lookup-history-recorded"]').attributes('datetime')
    ).toBe('2026-01-02T11:00:00Z');
    expect(entries[0].get('[data-testid="cloud-lookup-history-instance"]').text()).toBe(
      '1~region(eu)'
    );
    expect(entries[0].get('[data-testid="cloud-lookup-history-region"]').text()).toBe('eu');
    expect(entries[0].get('[data-testid="cloud-lookup-history-platform"]').text()).toBe(
      'standalonewindows'
    );
    expect(entries[0].get('[data-testid="cloud-lookup-history-client"]').text()).toBe('2026.1.1');
    expect(entries[0].get('[data-testid="cloud-lookup-history-details"]').text()).toContain(
      '"source_row": 1'
    );
    expect(entries[1].get('[data-testid="cloud-lookup-history-details"]').text()).toContain(
      '"source_row": 2'
    );
    expect(wrapper.text()).not.toContain('duration-');
    expect(wrapper.find('[data-testid="cloud-lookup-load-more"]').exists()).toBe(false);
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
    await finishSearch(wrapper);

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
    expect(wrapper.get('[data-testid="cloud-lookup-history-details"]').text()).toContain(
      '"sequence": 0'
    );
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
    await finishSearch(wrapper);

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

  test('does not create a search when initial history fails and retries history first', async () => {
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
    expect(state.createSearch).not.toHaveBeenCalled();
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

  test.each([
    ['network', 'view.feed.cloud_lookup.network_error'],
    ['unauthorized', 'view.feed.cloud_lookup.authorization_error'],
    ['forbidden', 'view.feed.cloud_lookup.authorization_error']
  ])('retains a clear %s search failure and allows explicit retry', async (kind, messageKey) => {
    state.createSearch.mockRejectedValueOnce({ kind });
    const wrapper = mount(CloudLookupPage);
    await selectCandidate(wrapper);
    await submit(wrapper);

    expect(wrapper.get('[data-testid="cloud-lookup-error"]').text()).toContain(messageKey);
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
