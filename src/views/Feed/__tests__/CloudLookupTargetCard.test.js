import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { defineComponent, nextTick, ref } from 'vue';

const state = vi.hoisted(() => ({
  createSearch: vi.fn(),
  getLicenseInfo: vi.fn(),
  getSearchStatus: vi.fn(),
  getUserHistory: vi.fn(),
  confirm: vi.fn(),
  showUserDialog: vi.fn(),
  toastInfo: vi.fn(),
  randomUserColours: null
}));

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key, params) => {
      if (params?.start !== undefined) return `${key}:${params.start}:${params.end}`;
      return params?.count === undefined ? key : `${key}:${params.count}`;
    }
  })
}));
vi.mock('pinia', () => ({ storeToRefs: () => ({ randomUserColours: state.randomUserColours }) }));
vi.mock('../../../services/dlcxApi', () => ({
  createSearch: (...args) => state.createSearch(...args),
  getLicenseInfo: (...args) => state.getLicenseInfo(...args),
  getSearchStatus: (...args) => state.getSearchStatus(...args),
  getUserHistory: (...args) => state.getUserHistory(...args)
}));
vi.mock('../../../coordinators/userCoordinator', () => ({
  showUserDialog: (...args) => state.showUserDialog(...args)
}));
vi.mock('vue-sonner', () => ({
  toast: { info: (...args) => state.toastInfo(...args) }
}));
vi.mock('../../../composables/useUserDisplay', () => ({
  useUserDisplay: () => ({ userImage: (user) => user.iconUrl || '' })
}));
vi.mock('../../../shared/utils', () => ({ languageClass: (key) => `language-${key}` }));
vi.mock('../../../stores', () => ({
  useModalStore: () => ({ confirm: state.confirm }),
  useUserStore: () => ({
    cachedUsers: new Map([
      [
        'usr_a',
        {
          displayName: 'Cached Player',
          iconUrl: 'https://example.test/avatar.png',
          $trustLevel: 'Trusted',
          $trustClass: 'trust-trusted',
          $languages: [{ key: 'eng', value: 'English' }]
        }
      ]
    ])
  }),
  useAppearanceSettingsStore: () => ({})
}));
vi.mock('../../../components/Location.vue', () => ({
  default: {
    props: ['location', 'hint'],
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
vi.mock('../../../components/ui/item', () => {
  const component = { template: '<div v-bind="$attrs"><slot /></div>' };
  return {
    Item: component,
    ItemActions: component,
    ItemContent: component,
    ItemDescription: component,
    ItemMedia: component,
    ItemTitle: component
  };
});

import CloudLookupTargetCard from '../CloudLookupTargetCard.vue';

enableAutoUnmount(afterEach);

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function row(at, location, raw = {}) {
  return { at, location, world_id: location.split(':')[0], instance_id: location, raw };
}

function mountCard(userId = 'usr_a') {
  return mount(CloudLookupTargetCard, { props: { userId, available: true } });
}

async function expand(wrapper, userId = 'usr_a') {
  await wrapper.get(`[data-testid="cloud-lookup-target-toggle-${userId}"]`).trigger('click');
  await flushPromises();
}

async function backfill(wrapper, userId = 'usr_a') {
  await wrapper.get(`[data-testid="cloud-lookup-backfill-${userId}"]`).trigger('click');
  await flushPromises();
}

describe('CloudLookupTargetCard.vue', () => {
  beforeEach(() => {
    state.randomUserColours = ref(true);
    state.createSearch.mockReset().mockResolvedValue({ search_id: 'search_a', status: 'pending' });
    state.getLicenseInfo.mockReset().mockResolvedValue({ search_remaining: 5 });
    state.getSearchStatus
      .mockReset()
      .mockResolvedValue({ status: 'done', result: { history: [] } });
    state.getUserHistory.mockReset().mockResolvedValue({
      user: null,
      history: [],
      previous_names: [],
      has_more: false
    });
    state.confirm.mockReset().mockResolvedValue({ ok: true });
    state.showUserDialog.mockReset();
    state.toastInfo.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('does nothing until expansion, which only reads history', async () => {
    const wrapper = mountCard();
    expect(state.getUserHistory).not.toHaveBeenCalled();
    expect(state.getLicenseInfo).not.toHaveBeenCalled();
    expect(state.createSearch).not.toHaveBeenCalled();

    await expand(wrapper);

    expect(state.getUserHistory).toHaveBeenCalledWith('usr_a', 200, 0);
    expect(state.getLicenseInfo).not.toHaveBeenCalled();
    expect(state.createSearch).not.toHaveBeenCalled();
    expect(wrapper.get('[data-testid="cloud-lookup-history-empty-usr_a"]').exists()).toBe(true);
  });

  test('null and zero quotas block confirmation and search with distinct messages', async () => {
    state.getLicenseInfo.mockResolvedValueOnce({ search_remaining: null });
    const noQuota = mountCard();
    await backfill(noQuota);
    expect(state.confirm).not.toHaveBeenCalled();
    expect(state.createSearch).not.toHaveBeenCalled();
    expect(noQuota.get('[data-testid="cloud-lookup-search-error-usr_a"]').text()).toContain(
      'view.feed.cloud_lookup.quota_unavailable'
    );
    expect(noQuota.text()).not.toContain('view.feed.cloud_lookup.backfill_confirm_description:2');

    state.getLicenseInfo.mockResolvedValueOnce({ search_remaining: 0 });
    await backfill(noQuota);
    expect(state.confirm).not.toHaveBeenCalled();
    expect(state.createSearch).not.toHaveBeenCalled();
    expect(noQuota.get('[data-testid="cloud-lookup-search-error-usr_a"]').text()).toContain(
      'view.feed.cloud_lookup.no_quota'
    );
    noQuota.unmount();
    state.getLicenseInfo.mockClear();
    state.confirm.mockClear();

    const cancelled = mountCard();
    state.confirm.mockResolvedValueOnce({ ok: false });
    await backfill(cancelled);
    expect(state.getLicenseInfo).toHaveBeenCalledTimes(1);
    expect(state.confirm).toHaveBeenCalledTimes(1);
    expect(state.createSearch).not.toHaveBeenCalled();
  });

  test('confirmed backfill creates and polls only its own search', async () => {
    vi.useFakeTimers();
    const wrapper = mountCard();
    await backfill(wrapper);

    expect(state.getLicenseInfo).toHaveBeenCalledTimes(1);
    expect(state.confirm).toHaveBeenCalledWith({
      title: 'view.feed.cloud_lookup.backfill_confirm_title',
      description: 'view.feed.cloud_lookup.backfill_confirm_description:5'
    });
    expect(state.createSearch).toHaveBeenCalledWith('usr_a');
    expect(state.getSearchStatus).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();
    expect(state.getSearchStatus).toHaveBeenCalledWith('search_a');
    expect(vi.getTimerCount()).toBe(0);
  });

  test('maps search creation quota, busy, and generic failures without history errors', async () => {
    state.createSearch.mockRejectedValueOnce({
      status: 409,
      kind: 'server',
      data: { code: 'search_busy' }
    });
    const busy = mountCard();
    await backfill(busy);
    expect(busy.get('[data-testid="cloud-lookup-search-error-usr_a"]').text()).toContain(
      'view.feed.cloud_lookup.backfill_busy'
    );
    busy.unmount();

    state.createSearch.mockRejectedValueOnce({
      status: 429,
      kind: 'server',
      data: { error: 'quota exhausted' }
    });
    const quota = mountCard();
    await backfill(quota);
    expect(quota.get('[data-testid="cloud-lookup-search-error-usr_a"]').text()).toContain(
      'view.feed.cloud_lookup.backfill_quota'
    );
    quota.unmount();

    state.createSearch.mockRejectedValueOnce({ status: 500, kind: 'server' });
    const failed = mountCard();
    await backfill(failed);
    expect(failed.get('[data-testid="cloud-lookup-search-error-usr_a"]').text()).toContain(
      'view.feed.cloud_lookup.backfill_failed'
    );
    expect(failed.text()).not.toContain('view.feed.cloud_lookup.query_error');
    expect(state.getUserHistory).not.toHaveBeenCalled();
    expect(state.createSearch).toHaveBeenCalledTimes(3);
  });

  test('limits polling retries with backoff and continues the same search only explicitly', async () => {
    vi.useFakeTimers();
    state.getSearchStatus
      .mockRejectedValueOnce({ kind: 'network' })
      .mockRejectedValueOnce({ kind: 'network' })
      .mockRejectedValueOnce({ kind: 'network' })
      .mockRejectedValueOnce({ status: 500, kind: 'server' })
      .mockResolvedValueOnce({ status: 'running' });
    const wrapper = mountCard();
    await backfill(wrapper);

    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();
    await vi.advanceTimersByTimeAsync(1000);
    await flushPromises();
    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();
    await vi.advanceTimersByTimeAsync(4000);
    await flushPromises();

    expect(state.getSearchStatus).toHaveBeenCalledTimes(4);
    expect(state.createSearch).toHaveBeenCalledTimes(1);
    expect(wrapper.get('[data-testid="cloud-lookup-search-error-usr_a"]').text()).toContain(
      'view.feed.cloud_lookup.poll_failed'
    );
    expect(wrapper.get('[data-testid="cloud-lookup-continue-usr_a"]').exists()).toBe(true);

    await wrapper.get('[data-testid="cloud-lookup-continue-usr_a"]').trigger('click');
    await flushPromises();
    expect(state.getSearchStatus).toHaveBeenCalledTimes(5);
    expect(state.getSearchStatus).toHaveBeenLastCalledWith('search_a');
    expect(state.createSearch).toHaveBeenCalledTimes(1);
    expect(wrapper.find('[data-testid="cloud-lookup-search-error-usr_a"]').exists()).toBe(false);
    expect(vi.getTimerCount()).toBe(1);
  });

  test('stops polling on an unknown final state and hides continue', async () => {
    vi.useFakeTimers();
    state.getSearchStatus.mockResolvedValueOnce({ status: 'unexpected-final' });
    const wrapper = mountCard();
    await backfill(wrapper);
    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();

    expect(wrapper.get('[data-testid="cloud-lookup-search-error-usr_a"]').text()).toContain(
      'view.feed.cloud_lookup.search_unknown_status'
    );
    expect(wrapper.find('[data-testid="cloud-lookup-continue-usr_a"]').exists()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('preserves an in-flight createSearch across deactivate and resumes it on activate', async () => {
    vi.useFakeTimers();
    state.getSearchStatus.mockResolvedValue({ status: 'running' });
    const visible = ref(true);
    const Host = defineComponent({
      components: { CloudLookupTargetCard },
      setup() {
        return { visible };
      },
      template:
        '<KeepAlive><CloudLookupTargetCard v-if="visible" user-id="usr_a" :available="true" /></KeepAlive>'
    });
    const host = mount(Host, { attachTo: document.body });
    const card = host.getComponent(CloudLookupTargetCard);
    const created = deferred();
    state.createSearch.mockImplementationOnce(() => created.promise);
    await backfill(card);

    visible.value = false;
    await nextTick();
    created.resolve({ search_id: 'search_saved', status: 'pending' });
    await flushPromises();

    expect(state.createSearch).toHaveBeenCalledTimes(1);
    expect(card.get('[data-testid="cloud-lookup-search-progress-usr_a"]').exists()).toBe(true);
    expect(card.find('[data-testid="cloud-lookup-search-cancelled-usr_a"]').exists()).toBe(false);
    expect(state.getSearchStatus).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);

    visible.value = true;
    await nextTick();
    await flushPromises();

    expect(state.getSearchStatus).toHaveBeenCalledTimes(1);
    expect(state.getSearchStatus).toHaveBeenCalledWith('search_saved');
    expect(state.createSearch).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
    host.unmount();
  });

  test('uses the dedicated search failure message for server terminal errors', async () => {
    vi.useFakeTimers();
    state.getSearchStatus.mockResolvedValueOnce({ status: 'error', result: { history: [] } });
    const wrapper = mountCard();
    await backfill(wrapper);
    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();

    expect(wrapper.get('[data-testid="cloud-lookup-search-error-usr_a"]').text()).toContain(
      'view.feed.cloud_lookup.search_failed'
    );
    expect(wrapper.text()).not.toContain('view.feed.cloud_lookup.backfill_failed');
    expect(wrapper.find('[data-testid="cloud-lookup-continue-usr_a"]').exists()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('shows a local cancellation notice and does not show cancelled on deactivate', async () => {
    vi.useFakeTimers();
    state.getSearchStatus.mockResolvedValue({ status: 'running' });
    const visible = ref(true);
    const available = ref(true);
    const Host = defineComponent({
      components: { CloudLookupTargetCard },
      setup() {
        return { visible, available };
      },
      template:
        '<KeepAlive><CloudLookupTargetCard v-if="visible" user-id="usr_a" :available="available" /></KeepAlive>'
    });
    const host = mount(Host, { attachTo: document.body });
    const card = host.getComponent(CloudLookupTargetCard);
    await expand(card);
    await backfill(card);
    expect(state.getUserHistory).toHaveBeenCalledTimes(1);

    available.value = false;
    visible.value = false;
    await nextTick();
    await flushPromises();
    expect(card.get('[data-testid="cloud-lookup-search-progress-usr_a"]').exists()).toBe(true);
    expect(card.find('[data-testid="cloud-lookup-search-cancelled-usr_a"]').exists()).toBe(false);
    expect(state.getSearchStatus).not.toHaveBeenCalled();

    available.value = true;
    visible.value = true;
    await nextTick();
    await flushPromises();

    // One activation refresh; resumed polling is still running, so no canonical refresh follows.
    expect(state.getUserHistory).toHaveBeenCalledTimes(2);
    expect(state.getSearchStatus).toHaveBeenCalledTimes(1);
    expect(state.createSearch).toHaveBeenCalledTimes(1);
    expect(card.find('[data-testid="cloud-lookup-search-cancelled-usr_a"]').exists()).toBe(false);
    expect(vi.getTimerCount()).toBe(1);

    await card.get('[data-testid="cloud-lookup-search-progress-usr_a"] button').trigger('click');
    await nextTick();
    expect(card.get('[data-testid="cloud-lookup-search-cancelled-usr_a"]').exists()).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    host.unmount();
  });

  test('expanded unavailable target shows authorization hint and loads when available again', async () => {
    const wrapper = mount(CloudLookupTargetCard, {
      props: { userId: 'usr_a', available: false }
    });
    await expand(wrapper);

    expect(state.getUserHistory).not.toHaveBeenCalled();
    expect(wrapper.get('[data-testid="cloud-lookup-history-unauthorized-usr_a"]').exists()).toBe(
      true
    );

    wrapper.setProps({ available: true });
    await nextTick();
    await flushPromises();

    expect(state.getUserHistory).toHaveBeenCalledTimes(1);
    expect(wrapper.find('[data-testid="cloud-lookup-history-unauthorized-usr_a"]').exists()).toBe(
      false
    );
  });

  test('replaced confirmation gives a light notice and never creates a search', async () => {
    state.confirm.mockResolvedValueOnce({ ok: false, reason: 'replaced' });
    const wrapper = mountCard();
    await backfill(wrapper);

    expect(state.toastInfo).toHaveBeenCalledWith('view.feed.cloud_lookup.confirm_replaced');
    expect(state.createSearch).not.toHaveBeenCalled();
  });

  test('keeps independent target history and errors isolated', async () => {
    state.getUserHistory.mockImplementation((userId) =>
      userId === 'usr_a'
        ? Promise.resolve({ history: [row('2026-01-01T10:00:00Z', 'wrld_a:1')], has_more: false })
        : Promise.reject({ kind: 'network' })
    );
    const Host = defineComponent({
      components: { CloudLookupTargetCard },
      template:
        '<div><CloudLookupTargetCard user-id="usr_a" :available="true" /><CloudLookupTargetCard user-id="usr_b" :available="true" /></div>'
    });
    const host = mount(Host);

    await expand(host, 'usr_a');
    await expand(host, 'usr_b');

    expect(host.findAll('[data-testid="cloud-lookup-history-entry"]')).toHaveLength(1);
    expect(host.find('[data-testid="cloud-lookup-history-error-usr_a"]').exists()).toBe(false);
    expect(host.get('[data-testid="cloud-lookup-history-error-usr_b"]').text()).toContain(
      'view.feed.cloud_lookup.network_error'
    );
    expect(state.createSearch).not.toHaveBeenCalled();
  });

  test('shows only latest actual group time and structured details without raw JSON', async () => {
    state.getUserHistory.mockResolvedValue({
      user: { display_name: 'Observed Player' },
      history: [
        row('2026-01-01T10:00:00Z', 'wrld_a:1', { sequence: 'older' }),
        row('2026-01-01T11:00:00Z', 'wrld_a:2', {
          display_name: 'Observed Player',
          statusDescription: 'Busy',
          inVR: true,
          platform: 'standalonewindows',
          avatarId: 'avtr_123',
          iconUrl: 'https://example.test/icon.png',
          tags: { keys: ['tag_one', 'tag_two'] },
          userId: 'usr_a',
          secret: 'must-not-be-dumped'
        })
      ],
      has_more: false
    });
    const wrapper = mountCard();
    await expand(wrapper);

    expect(wrapper.findAll('[data-testid="cloud-lookup-history-entry"]')).toHaveLength(1);
    expect(
      wrapper.get('[data-testid="cloud-lookup-history-latest-recorded"]').attributes('datetime')
    ).toBe('2026-01-01T11:00:00Z');
    expect(wrapper.text()).not.toContain('observed_period');
    expect(wrapper.get('[data-testid="cloud-lookup-detail-nickname"]').text()).toBe(
      'Observed Player'
    );
    expect(wrapper.get('[data-testid="cloud-lookup-detail-statusDescription"]').text()).toBe(
      'Busy'
    );
    expect(wrapper.get('[data-testid="cloud-lookup-detail-inVR"]').text()).toBe(
      'view.feed.cloud_lookup.yes'
    );
    expect(wrapper.get('[data-testid="cloud-lookup-detail-avatarId"]').text()).toBe('avtr_123');
    expect(wrapper.get('[data-testid="cloud-lookup-detail-tags"]').text()).toBe(
      '{"keys":["tag_one","tag_two"]}'
    );
    expect(wrapper.get('[data-testid="cloud-lookup-detail-userId"]').text()).toBe('usr_a');
    expect(wrapper.find('[data-testid="cloud-lookup-detail-platform"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="cloud-lookup-detail-sequence"]').exists()).toBe(false);
    const recordedTimes = wrapper.findAll('[data-testid="cloud-lookup-history-recorded"]');
    expect(recordedTimes.map((time) => time.attributes('datetime'))).toEqual([
      '2026-01-01T11:00:00Z',
      '2026-01-01T10:00:00Z'
    ]);
    expect(wrapper.text()).not.toContain('must-not-be-dumped');
    expect(wrapper.find('pre').exists()).toBe(false);
  });

  test('opens profiles and renders deduplicated previous names', async () => {
    state.getUserHistory.mockResolvedValue({
      user: { display_name: 'Current Name' },
      history: [row('2026-01-01T10:00:00Z', 'wrld_a:1')],
      previous_names: [
        { display_name: ' current name ' },
        {
          display_name: ' Former ',
          first_seen: '2025-01-01T12:00:00Z',
          last_seen: null,
          observations: 2
        },
        { display_name: 'former' }
      ],
      has_more: false
    });
    const wrapper = mountCard();
    await expand(wrapper);

    await wrapper.get('[data-testid="cloud-lookup-target-avatar-usr_a"]').trigger('click');
    await wrapper.get('[data-testid="cloud-lookup-target-name-usr_a"]').trigger('click');
    expect(state.showUserDialog).toHaveBeenNthCalledWith(1, 'usr_a');
    expect(state.showUserDialog).toHaveBeenNthCalledWith(2, 'usr_a');
    const names = wrapper.get('[data-testid="cloud-lookup-previous-names-usr_a"]');
    expect(names.findAll('li')).toHaveLength(1);
    expect(names.text()).toContain('Former');
    expect(names.text()).not.toContain('current name');
  });

  test('queues canonical refresh behind pagination and preserves loaded rows and cursor', async () => {
    vi.useFakeTimers();
    const first = row('2026-01-01T10:00:00Z', 'wrld_a:1');
    const second = row('2026-01-01T09:00:00Z', 'wrld_a:0');
    const latest = row('2026-01-01T11:00:00Z', 'wrld_a:2');
    const firstCursor = { at: first.at, location: first.location };
    const loadedCursor = { at: second.at, location: second.location };
    const page = deferred();
    state.getUserHistory
      .mockResolvedValueOnce({
        user: { display_name: 'Profile' },
        history: [first],
        archive: 'offline',
        has_more: true,
        next_cursor: firstCursor
      })
      .mockImplementationOnce(() => page.promise)
      .mockResolvedValueOnce({ user: null, history: [latest, first], has_more: false })
      .mockResolvedValueOnce({ history: [], has_more: false });
    const wrapper = mountCard();
    await expand(wrapper);
    await wrapper.get('[data-testid="cloud-lookup-load-more-usr_a"]').trigger('click');
    await backfill(wrapper);
    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();
    expect(state.getUserHistory).toHaveBeenCalledTimes(2);

    page.resolve({
      user: null,
      history: [first, second],
      has_more: true,
      next_cursor: loadedCursor
    });
    await flushPromises();

    expect(state.getUserHistory).toHaveBeenCalledTimes(3);
    expect(wrapper.get('[data-testid="cloud-lookup-history-count-usr_a"]').text()).toBe(
      'view.feed.cloud_lookup.history_loaded:3'
    );
    expect(wrapper.findAll('[data-testid="cloud-lookup-history-observation"]')).toHaveLength(3);
    expect(wrapper.get('[data-testid="cloud-lookup-target-name-usr_a"]').text()).toBe('Profile');
    expect(wrapper.text()).toContain('view.feed.cloud_lookup.archive_offline');
    await wrapper.get('[data-testid="cloud-lookup-load-more-usr_a"]').trigger('click');
    await flushPromises();
    expect(state.getUserHistory).toHaveBeenLastCalledWith('usr_a', 200, loadedCursor);
    expect(wrapper.find('[data-testid="cloud-lookup-load-more-usr_a"]').exists()).toBe(false);
  });
});
