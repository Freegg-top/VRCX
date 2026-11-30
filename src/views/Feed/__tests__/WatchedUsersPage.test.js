import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { isReactive, reactive, ref, shallowReactive } from 'vue';
import dayjs from 'dayjs';

const state = vi.hoisted(() => ({
  watchlist: null,
  localWatchedUsers: null,
  licenseKey: null,
  licenseStatus: null,
  cachedUsers: null,
  showUserDialog: vi.fn(),
  getUser: vi.fn(),
  getWatchedUserCache: vi.fn(),
  setWatchedUserCache: vi.fn(),
  clearWatchedUserBasicTrust: vi.fn(),
  setCachedUser: vi.fn(),
  applyUserTrustLevel: vi.fn(),
  applyUserLanguage: vi.fn(),
  addWatch: vi.fn(),
  removeWatch: vi.fn(),
  routerPush: vi.fn(),
  rateWait: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  getCloudObservationSummary: vi.fn(),
  getIsolatedUserIds: vi.fn(),
  addWatchedUser: vi.fn(),
  removeWatchedUser: vi.fn(),
  getUserHistory: vi.fn(),
  triggerLookup: vi.fn(),
  getLookupStatus: vi.fn(),
  resolvePlayerInput: vi.fn(),
  resolveLocalCandidates: vi.fn()
}));

vi.mock('pinia', () => ({
  storeToRefs: (store) => store
}));

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: (...args) => state.routerPush(...args) })
}));

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key) => key })
}));

vi.mock('vue-sonner', () => ({
  toast: {
    error: (...args) => state.toastError(...args),
    success: (...args) => state.toastSuccess(...args)
  }
}));

vi.mock('@/components/ui/avatar', () => ({
  Avatar: { template: '<span><slot /></span>' },
  AvatarImage: { props: ['src'], template: '<img :src="src" />' },
  AvatarFallback: { template: '<span><slot /></span>' }
}));

vi.mock('@/components/ui/badge', () => ({
  Badge: { template: '<span class="source-badge"><slot /></span>' }
}));

vi.mock('@/components/ui/button', () => ({
  buttonVariants: () => '',
  Button: {
    emits: ['click'],
    template: '<button v-bind="$attrs" @click="$emit(\'click\', $event)"><slot /></button>'
  }
}));

vi.mock('@/components/ui/input', () => ({
  Input: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template:
      '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" @keydown.enter="$emit(\'keydown\', $event)" />'
  }
}));

vi.mock('@/components/ui/label', () => ({
  Label: { template: '<label><slot /></label>' }
}));

vi.mock('../../../components/IconFrame.vue', () => ({
  default: { template: '<span class="icon-frame" />' }
}));

vi.mock('../../../components/Location.vue', () => ({
  default: {
    props: ['location', 'hint'],
    template: '<span class="location">{{ hint || location }}</span>'
  }
}));

vi.mock('@/components/ui/item', () => ({
  Item: { template: '<div class="item"><slot /></div>' },
  ItemActions: { template: '<div><slot /></div>' },
  ItemContent: { template: '<div><slot /></div>' },
  ItemDescription: { template: '<p><slot /></p>' },
  ItemMedia: { template: '<div><slot /></div>' },
  ItemTitle: { template: '<div><slot /></div>' }
}));

vi.mock('../../../composables/useUserDisplay', () => ({
  useUserDisplay: () => ({ userImage: (user) => user?.iconUrl || '' })
}));

vi.mock('../../../services/dlcxResolve', () => ({
  // 与真实 classifyPlayerInput 的 usr_/链接/名称分类保持一致的最小实现
  classifyPlayerInput: (text) => {
    const value = String(text ?? '').trim();
    const match = value.match(/usr_[a-z0-9-]+/i);
    if (match) {
      return { type: value === match[0] ? 'usrId' : 'urlWithUsr', value: match[0].toLowerCase() };
    }
    return { type: 'name', value };
  },
  resolvePlayerInput: (...args) => state.resolvePlayerInput(...args),
  resolveLocalCandidates: (...args) => state.resolveLocalCandidates(...args),
  mergePlayerCandidates: (candidates) => candidates
}));

vi.mock('../../../stores', () => ({
  useUserStore: () => ({
    cachedUsers: state.cachedUsers,
    setCachedUser: state.setCachedUser,
    applyUserLanguage: state.applyUserLanguage
  }),
  useWatchedStore: () => ({ watchedUsers: state.localWatchedUsers }),
  useAppearanceSettingsStore: () => ({
    randomUserColours: ref(false),
    applyUserTrustLevel: state.applyUserTrustLevel
  }),
  useDLCXSettingsStore: () => ({
    watchlist: state.watchlist,
    licenseKey: state.licenseKey,
    licenseStatus: state.licenseStatus,
    addWatch: state.addWatch,
    removeWatch: state.removeWatch
  })
}));

vi.mock('../../../coordinators/userCoordinator', () => ({
  showUserDialog: (...args) => state.showUserDialog(...args)
}));

vi.mock('../../../coordinators/watchedCoordinator', () => ({
  addWatchedUser: (...args) => state.addWatchedUser(...args),
  removeWatchedUser: (...args) => state.removeWatchedUser(...args)
}));

vi.mock('../../../api', () => ({
  userRequest: { getUser: (...args) => state.getUser(...args) }
}));

vi.mock('../../../services/database', () => ({
  database: {
    getWatchedUserCache: (...args) => state.getWatchedUserCache(...args),
    setWatchedUserCache: (...args) => state.setWatchedUserCache(...args),
    clearWatchedUserBasicTrust: (...args) => state.clearWatchedUserBasicTrust(...args)
  }
}));

vi.mock('../../../services/dlcxUserCardData', () => ({
  isDLCXLicenseAvailable: ({ licenseKey, licenseStatus }) =>
    Boolean(String(licenseKey || '').trim()) &&
    ['ok', 'unknown', 'checking'].includes(licenseStatus),
  getCloudObservationSummary: (...args) => state.getCloudObservationSummary(...args),
  getIsolatedUserIds: (...args) => state.getIsolatedUserIds(...args),
  isUserIsolated: (userId, isolatedIds) => Boolean(isolatedIds?.has(userId))
}));

vi.mock('../../../services/dlcxApi', () => ({
  getUserHistory: (...args) => state.getUserHistory(...args),
  triggerLookup: (...args) => state.triggerLookup(...args),
  getLookupStatus: (...args) => state.getLookupStatus(...args)
}));

vi.mock('../../../shared/utils', () => ({
  languageClass: (key) => `flag-${key}`,
  timeToText: (durationMs) => `duration-${durationMs}`
}));

vi.mock('../../../shared/utils/retry', () => ({
  executeWithBackoff: (fn) => fn()
}));

vi.mock('../../../shared/utils/throttle', () => ({
  createRateLimiter: () => ({ wait: (...args) => state.rateWait(...args) })
}));

import WatchedUsersPage from '../WatchedUsersPage.vue';

enableAutoUnmount(afterEach);

describe('WatchedUsersPage.vue', () => {
  beforeEach(() => {
    state.watchlist = ref([]);
    state.localWatchedUsers = shallowReactive(new Map());
    state.licenseKey = ref('license');
    state.licenseStatus = ref('ok');
    state.cachedUsers = shallowReactive(new Map());
    state.showUserDialog.mockReset();
    state.getUser.mockReset();
    state.getUser.mockResolvedValue({});
    state.getWatchedUserCache.mockReset().mockResolvedValue([]);
    state.setWatchedUserCache.mockReset().mockResolvedValue('');
    state.clearWatchedUserBasicTrust.mockReset().mockResolvedValue(undefined);
    state.setCachedUser.mockReset().mockImplementation((user) => {
      state.cachedUsers.set(user.id, user);
    });
    state.applyUserTrustLevel.mockReset().mockImplementation((user) => {
      const trustLevels = {
        system_trust_basic: 'New User',
        system_trust_known: 'User',
        system_trust_trusted: 'Known User',
        system_trust_veteran: 'Trusted User'
      };
      user.$trustLevel = trustLevels[user.tags[0]] || 'Visitor';
      user.$trustClass = user.tags[0] ? `trust-${user.tags[0]}` : 'trust-untrusted';
    });
    state.applyUserLanguage.mockReset().mockImplementation((user) => {
      const languages = {
        language_eng: { key: 'eng', value: 'English' },
        language_jpn: { key: 'jpn', value: 'Japanese' }
      };
      user.$languages = user.tags.map((tag) => languages[tag]).filter(Boolean);
    });
    state.rateWait.mockReset();
    state.rateWait.mockResolvedValue(undefined);
    state.routerPush.mockReset();
    state.toastError.mockReset();
    state.toastSuccess.mockReset();
    state.getCloudObservationSummary.mockReset().mockResolvedValue(null);
    state.resolvePlayerInput.mockReset().mockResolvedValue({ status: 'notFound', candidates: [] });
    state.resolveLocalCandidates.mockReset().mockResolvedValue([]);
    state.getIsolatedUserIds.mockReset().mockResolvedValue(new Set());
    state.addWatchedUser.mockReset().mockImplementation(async (userId, displayName) => {
      state.localWatchedUsers.set(userId, {
        userId,
        displayName,
        created_at: new Date().toISOString()
      });
    });
    state.removeWatchedUser.mockReset().mockImplementation(async (userId) => {
      state.localWatchedUsers.delete(userId);
    });
    state.getUserHistory.mockReset().mockResolvedValue({ user: null, history: [] });
    state.triggerLookup
      .mockReset()
      .mockResolvedValue({ cached: true, result: { user: null, history: [] } });
    state.getLookupStatus.mockReset().mockResolvedValue({ status: 'pending', progress: null });
    state.addWatch.mockReset();
    state.addWatch.mockImplementation((id) => {
      const userId = String(id).trim().toLowerCase();
      if (state.watchlist.value.includes(userId)) {
        return false;
      }
      state.watchlist.value = [...state.watchlist.value, userId];
      return true;
    });
    state.removeWatch.mockReset();
    state.removeWatch.mockImplementation((id) => {
      if (!state.watchlist.value.includes(id)) {
        return false;
      }
      state.watchlist.value = state.watchlist.value.filter((userId) => userId !== id);
      return true;
    });
  });

  test('shows a settings prompt and skips profile requests without a usable license', async () => {
    state.licenseKey.value = '';
    state.watchlist.value = ['usr_abc'];
    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    expect(wrapper.text()).toContain('view.feed.watched.license_required_title');
    // 未配置授权时本地关注仍可用, 添加框保留
    expect(wrapper.find('input').exists()).toBe(true);
    expect(state.getUser).not.toHaveBeenCalled();

    await wrapper.get('button').trigger('click');
    expect(state.routerPush).toHaveBeenCalledWith({ name: 'settings', query: { tab: 'dlcx' } });
  });

  test('shows the empty cloud watchlist guide', () => {
    const wrapper = mount(WatchedUsersPage);

    expect(wrapper.text()).toContain('view.feed.watched.empty_title');
    expect(wrapper.text()).toContain('view.feed.watched.guide_add');
    expect(wrapper.text()).toContain('view.feed.watched.guide_load');
    expect(wrapper.text()).toContain('view.feed.watched.guide_alerts');
    expect(wrapper.text()).not.toContain('view.feed.watched.count');
  });

  test('renders cloud watchlist entries with cached display names', async () => {
    state.watchlist.value = ['usr_abc'];
    state.cachedUsers.set('usr_abc', { id: 'usr_abc', displayName: 'Cached Name' });

    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    expect(wrapper.findAll('.item')).toHaveLength(1);
    expect(wrapper.text()).toContain('Cached Name');
    expect(wrapper.text()).toContain('usr_abc');
    expect(wrapper.text()).toContain('view.feed.watched.count');
    expect(state.getUser).not.toHaveBeenCalled();
  });

  test('hydrates fresh persistent users for instant display without API requests', async () => {
    state.watchlist.value = ['usr_cached'];
    state.getWatchedUserCache.mockResolvedValue([
      {
        userId: 'usr_cached',
        displayName: 'Persistent Name',
        avatarUrl: 'https://example.com/persistent.png',
        languageTags: [{ key: 'eng', value: 'English' }],
        trust: 'system_trust_trusted',
        updatedAt: new Date().toISOString()
      },
      {
        userId: 'usr_not_watched',
        displayName: 'Not Watched',
        avatarUrl: '',
        languageTags: [],
        trust: '',
        updatedAt: new Date().toISOString()
      }
    ]);

    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    expect(wrapper.text()).toContain('Persistent Name');
    expect(wrapper.get('.item img').attributes('src')).toBe('https://example.com/persistent.png');
    expect(wrapper.text()).toContain('Known User');
    expect(wrapper.get('.flags').attributes('title')).toBe('English');
    expect(state.cachedUsers.has('usr_not_watched')).toBe(false);
    expect(state.setCachedUser).toHaveBeenCalledTimes(1);
    expect(state.getUser).not.toHaveBeenCalled();
  });

  test('clears legacy basic trust and refreshes it instead of showing New User', async () => {
    const cachedRef = {
      id: 'usr_legacy',
      displayName: 'Legacy Name',
      tags: ['system_trust_basic'],
      $trustLevel: 'New User'
    };
    state.watchlist.value = ['usr_legacy'];
    state.cachedUsers.set('usr_legacy', cachedRef);
    state.getWatchedUserCache.mockResolvedValue([
      {
        userId: 'usr_legacy',
        displayName: 'Legacy Name',
        avatarUrl: '',
        languageTags: [],
        trust: 'system_trust_basic',
        updatedAt: new Date().toISOString()
      }
    ]);
    const fetchedRef = reactive({
      id: 'usr_legacy',
      displayName: 'Legacy Name',
      tags: ['system_trust_veteran', 'language_eng'],
      currentAvatarThumbnailImageUrl: 'https://example.com/legacy.png'
    });
    state.getUser.mockResolvedValue({ ref: fetchedRef });

    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    expect(state.clearWatchedUserBasicTrust).toHaveBeenCalledTimes(1);
    expect(state.getUser).toHaveBeenCalledWith({ userId: 'usr_legacy' });
    expect(wrapper.text()).toContain('Trusted User');
    expect(wrapper.text()).not.toContain('New User');
    expect(wrapper.get('.flags').attributes('title')).toBe('English');
    expect(state.cachedUsers.get('usr_legacy')).toBe(fetchedRef);
    expect(isReactive(state.cachedUsers.get('usr_legacy'))).toBe(true);
    expect(state.setWatchedUserCache).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'usr_legacy', trust: 'system_trust_veteran' })
    );
  });

  test('persists unknown trust as empty and does not render a default trust badge', async () => {
    state.watchlist.value = ['usr_unknown'];
    state.getUser.mockResolvedValue({
      ref: {
        id: 'usr_unknown',
        displayName: 'Unknown Trust',
        tags: []
      }
    });

    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    expect(wrapper.text()).toContain('Unknown Trust');
    expect(wrapper.text()).not.toContain('New User');
    expect(wrapper.text()).not.toContain('Visitor');
    expect(state.cachedUsers.get('usr_unknown').$trustLevel).toBe('');
    expect(state.setWatchedUserCache).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'usr_unknown', trust: '' })
    );
  });

  test('fetches missing users before stale users and persists successful API profiles', async () => {
    const freshDate = new Date().toISOString();
    const staleDate = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    state.watchlist.value = ['usr_stale', 'usr_fresh', 'usr_new'];
    state.getWatchedUserCache.mockResolvedValue([
      {
        userId: 'usr_stale',
        displayName: 'Stale Name',
        avatarUrl: 'https://example.com/stale.png',
        languageTags: [],
        trust: 'system_trust_known',
        updatedAt: staleDate
      },
      {
        userId: 'usr_fresh',
        displayName: 'Fresh Name',
        avatarUrl: 'https://example.com/fresh.png',
        languageTags: [],
        trust: 'system_trust_known',
        updatedAt: freshDate
      }
    ]);
    state.getUser.mockImplementation(async ({ userId }) => {
      const ref = {
        id: userId,
        displayName: `${userId} refreshed`,
        iconUrl: `https://example.com/${userId}.png`,
        tags: ['system_trust_veteran', 'language_jpn'],
        $languages: [{ key: 'jpn', value: 'Japanese' }]
      };
      state.cachedUsers.set(userId, ref);
      return { ref };
    });

    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    expect(state.getUser.mock.calls.map(([params]) => params.userId)).toEqual([
      'usr_new',
      'usr_stale'
    ]);
    expect(wrapper.text()).toContain('usr_stale refreshed');
    expect(wrapper.text()).toContain('Fresh Name');
    expect(state.setWatchedUserCache).toHaveBeenCalledTimes(2);
    expect(state.setWatchedUserCache).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'usr_stale',
        displayName: 'usr_stale refreshed',
        avatarUrl: 'https://example.com/usr_stale.png',
        languageTags: [{ key: 'jpn', value: 'Japanese' }],
        trust: 'system_trust_veteran'
      })
    );
  });

  test('paginates watched users in pages of 20 and clamps a removed last page', async () => {
    state.watchlist.value = Array.from({ length: 21 }, (_, index) => `usr_${index + 1}`);
    for (const userId of state.watchlist.value) {
      state.cachedUsers.set(userId, {
        id: userId,
        displayName: userId
      });
    }
    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    expect(wrapper.findAll('.item')).toHaveLength(20);
    expect(wrapper.text()).not.toContain('usr_21');

    const secondPage = wrapper.findAll('button').find((button) => button.text() === '2');
    await secondPage.trigger('click');

    expect(wrapper.findAll('.item')).toHaveLength(1);
    expect(wrapper.text()).toContain('usr_21');

    state.removeWatch('usr_21');
    await flushPromises();

    expect(wrapper.findAll('.item')).toHaveLength(20);
    expect(wrapper.text()).toContain('usr_1');
  });

  test('renders the shared user-card badges and cloud observation summary', async () => {
    state.watchlist.value = ['usr_abc'];
    state.cachedUsers.set('usr_abc', {
      id: 'usr_abc',
      displayName: 'Cached Name',
      $trustLevel: 'Trusted',
      $trustClass: 'trust-trusted',
      $languages: [{ key: 'eng', value: 'English' }]
    });
    state.getCloudObservationSummary.mockResolvedValue({
      firstSeen: '2026-01-01T00:00:00.000Z',
      lastSeen: '2026-11-20T12:30:00.000Z',
      lastLocation: 'wrld_test:12345'
    });

    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    expect(wrapper.text()).toContain('Trusted');
    expect(wrapper.get('.flags').attributes('title')).toBe('English');
    expect(wrapper.text()).toContain('view.feed.watched.last_seen');
    expect(wrapper.get('.location').text()).toBe('wrld_test:12345');
    expect(state.getCloudObservationSummary).toHaveBeenCalledWith('usr_abc');
  });

  test('lazy-loads existing cloud history without creating or polling a lookup job', async () => {
    state.watchlist.value = ['usr_abc'];
    state.getUserHistory.mockResolvedValue({
      user: {},
      history: [
        { at: '2026-11-19T10:00:00.000Z', location: 'wrld_old:1', world_id: 'wrld_old' },
        { at: '2026-11-20T10:00:00.000Z', location: 'wrld_new:2', world_id: 'wrld_new' }
      ]
    });
    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    expect(state.triggerLookup).not.toHaveBeenCalled();
    expect(wrapper.text()).not.toContain('view.feed.watched.history_title');

    const toggle = wrapper.get('[data-testid="watched-user-toggle-usr_abc"]');
    await toggle.trigger('click');
    await flushPromises();

    expect(state.getUserHistory).toHaveBeenCalledWith('usr_abc', 200);
    expect(state.triggerLookup).not.toHaveBeenCalled();
    expect(state.getLookupStatus).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('view.feed.watched.history_title');
    expect(wrapper.findAll('.location').map((node) => node.text())).toEqual([
      'wrld_new:2',
      'wrld_old:1'
    ]);

    await toggle.trigger('click');
    await toggle.trigger('click');
    expect(state.getUserHistory).toHaveBeenCalledTimes(1);
    expect(state.triggerLookup).not.toHaveBeenCalled();
    expect(state.getLookupStatus).not.toHaveBeenCalled();
  });

  test('merges adjacent observations by world with a time range and stay duration', async () => {
    state.watchlist.value = ['usr_abc'];
    state.getUserHistory.mockResolvedValue({
      user: {},
      history: [
        {
          detected_at: '2026-11-20T10:30:00.000Z',
          location: 'wrld_b:1',
          world_id: 'wrld_b',
          world_name: 'World B'
        },
        {
          detected_at: '2026-11-20T11:30:00.000Z',
          location: 'wrld_a:3',
          world_id: 'wrld_a',
          world_name: 'World A'
        },
        {
          detected_at: '2026-11-20T12:00:00.000Z',
          location: 'wrld_b:2',
          world_id: 'wrld_b',
          world_name: 'World B'
        },
        {
          detected_at: '2026-11-20T10:00:00.000Z',
          location: 'wrld_b:0',
          world_id: 'wrld_b',
          world_name: 'World B'
        },
        { detected_at: '2026-11-20T11:00:00.000Z', location: 'wrld_a:2', world_id: 'wrld_a' },
        { detected_at: 'not-a-time', location: 'wrld_bad:1', world_id: 'wrld_bad' }
      ]
    });
    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    await wrapper.get('[data-testid="watched-user-toggle-usr_abc"]').trigger('click');
    await flushPromises();

    expect(state.getUserHistory).toHaveBeenCalledWith('usr_abc', 200);
    expect(state.triggerLookup).not.toHaveBeenCalled();
    expect(state.getLookupStatus).not.toHaveBeenCalled();
    expect(wrapper.findAll('[data-testid="watched-history-entry"]')).toHaveLength(3);
    // 同世界的不同实例合并；离开后再次回到 World B 则保留为另一段。
    expect(wrapper.findAll('.location').map((node) => node.text())).toEqual([
      'World B',
      'World A',
      'World B'
    ]);
    expect(
      wrapper.findAll('[data-testid="watched-history-time"]').map((node) => node.text())
    ).toEqual([
      dayjs('2026-11-20T12:00:00.000Z').format('YYYY-MM-DD HH:mm'),
      `${dayjs('2026-11-20T11:00:00.000Z').format('YYYY-MM-DD HH:mm')}–${dayjs('2026-11-20T12:00:00.000Z').format('HH:mm')}`,
      `${dayjs('2026-11-20T10:00:00.000Z').format('YYYY-MM-DD HH:mm')}–${dayjs('2026-11-20T11:00:00.000Z').format('HH:mm')}`
    ]);
    expect(
      wrapper.findAll('[data-testid="watched-history-duration"]').map((node) => node.text())
    ).toEqual(['duration-0', 'duration-3600000', 'duration-3600000']);
  });

  test('shows an empty state without backfilling when no history exists', async () => {
    state.watchlist.value = ['usr_abc'];
    state.getUserHistory.mockResolvedValue({ user: null, history: [] });
    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    await wrapper.get('[data-testid="watched-user-toggle-usr_abc"]').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('view.feed.watched.history_empty');
    expect(state.getUserHistory).toHaveBeenCalledTimes(1);
    expect(state.triggerLookup).not.toHaveBeenCalled();
    expect(state.getLookupStatus).not.toHaveBeenCalled();
  });

  test('allows a failed read-only history request to be retried without a lookup job', async () => {
    state.watchlist.value = ['usr_abc'];
    state.getUserHistory.mockRejectedValueOnce(new Error('offline'));
    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    await wrapper.get('[data-testid="watched-user-toggle-usr_abc"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('view.feed.watched.history_error');

    const retry = wrapper
      .findAll('button')
      .find((button) => button.text() === 'view.feed.watched.retry');
    await retry.trigger('click');
    await flushPromises();

    expect(state.getUserHistory).toHaveBeenCalledTimes(2);
    expect(state.triggerLookup).not.toHaveBeenCalled();
    expect(state.getLookupStatus).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('view.feed.watched.history_empty');
  });

  test('uses the empty state for isolated history without retrying or leaking details', async () => {
    state.watchlist.value = ['usr_abc'];
    state.getUserHistory.mockRejectedValue({ kind: 'notFound', message: 'private details' });
    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    await wrapper.get('[data-testid="watched-user-toggle-usr_abc"]').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('view.feed.watched.history_empty');
    expect(wrapper.text()).not.toContain('private details');
    expect(wrapper.text()).not.toContain('view.feed.watched.history_error');
    expect(state.triggerLookup).not.toHaveBeenCalled();
    expect(state.getLookupStatus).not.toHaveBeenCalled();
  });

  test('fetches missing users once and automatically backfills names and avatars', async () => {
    state.watchlist.value = ['usr_abc', 'usr_cached'];
    state.cachedUsers.set('usr_cached', { id: 'usr_cached', displayName: 'Already Cached' });
    state.getUser.mockImplementation(async ({ userId }) => ({
      ref: {
        id: userId,
        displayName: 'Fetched Name',
        iconUrl: 'https://example.com/avatar.png',
        tags: []
      }
    }));

    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    expect(state.getUser).toHaveBeenCalledTimes(1);
    expect(state.getUser).toHaveBeenCalledWith({ userId: 'usr_abc' });
    expect(wrapper.text()).toContain('Fetched Name');
    expect(wrapper.get('.item img').attributes('src')).toBe('https://example.com/avatar.png');
  });

  test('loads the missing batch sequentially without concurrent requests', async () => {
    state.watchlist.value = ['usr_a', 'usr_b'];
    let resolveFirst;
    state.getUser.mockImplementation(
      ({ userId }) =>
        new Promise((resolve) => {
          if (userId === 'usr_a') {
            resolveFirst = () => {
              resolve({ ref: { id: userId, displayName: 'A', tags: [] } });
            };
          } else {
            resolve({ ref: { id: userId, displayName: 'B', tags: [] } });
          }
        })
    );

    mount(WatchedUsersPage);
    await flushPromises();
    expect(state.getUser).toHaveBeenCalledTimes(1);
    expect(state.getUser).toHaveBeenLastCalledWith({ userId: 'usr_a' });

    resolveFirst();
    await flushPromises();
    expect(state.getUser).toHaveBeenCalledTimes(2);
    expect(state.getUser).toHaveBeenLastCalledWith({ userId: 'usr_b' });
  });

  test('fetches users added to the cloud list after mount', async () => {
    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    state.watchlist.value = ['usr_new'];
    await flushPromises();

    expect(state.getUser).toHaveBeenCalledWith({ userId: 'usr_new' });
    expect(wrapper.text()).toContain('usr_new');
  });

  test('opens the user profile when the player name is clicked', async () => {
    state.watchlist.value = ['usr_abc'];
    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    await wrapper.get('.item button').trigger('click');
    expect(state.showUserDialog).toHaveBeenCalledWith('usr_abc');
  });

  test('removes a player directly from the cloud watchlist', async () => {
    state.watchlist.value = ['usr_abc'];
    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    const buttons = wrapper.findAll('.item button');
    await buttons[buttons.length - 1].trigger('click');

    expect(state.removeWatch).toHaveBeenCalledWith('usr_abc');
    expect(state.watchlist.value).toEqual([]);
    expect(state.toastSuccess).toHaveBeenCalledWith('view.feed.watched.removed');
  });

  test('reports unresolvable names instead of calling them malformed ids', async () => {
    const wrapper = mount(WatchedUsersPage);

    await wrapper.get('input').setValue('not-a-user');
    await wrapper.get('button').trigger('click');
    await flushPromises();

    expect(state.resolvePlayerInput).toHaveBeenCalledWith('not-a-user');
    expect(state.toastError).toHaveBeenCalledWith('view.feed.watched.resolve_not_found');
    expect(state.addWatch).not.toHaveBeenCalled();
  });

  test('adds a player by display name when the resolver returns a unique hit', async () => {
    state.resolvePlayerInput.mockResolvedValue({
      status: 'selected',
      candidate: {
        usrId: 'usr_resolved',
        displayName: 'Resolved Name',
        source: 'friend',
        avatar: ''
      }
    });
    const wrapper = mount(WatchedUsersPage);

    await wrapper.get('input').setValue('Resolved Name');
    await wrapper.get('button').trigger('click');
    await flushPromises();

    expect(state.resolvePlayerInput).toHaveBeenCalledWith('Resolved Name');
    expect(state.addWatch).toHaveBeenCalledWith('usr_resolved');
    expect(state.toastSuccess).toHaveBeenCalledWith('view.feed.watched.added');
    expect(wrapper.get('input').element.value).toBe('');
  });

  test('expands a candidate list for multiple name matches and adds on click', async () => {
    state.resolvePlayerInput.mockResolvedValue({
      status: 'multiple',
      candidates: [
        { usrId: 'usr_a', displayName: 'Alpha', source: 'friend', avatar: '' },
        { usrId: 'usr_b', displayName: 'Beta', source: 'friend', avatar: '' }
      ]
    });
    const wrapper = mount(WatchedUsersPage);

    await wrapper.get('input').setValue('Alpha');
    await wrapper.get('button').trigger('click');
    await flushPromises();

    // 多命中: 不弹错误, 候选列表展开在输入框下
    expect(state.toastError).not.toHaveBeenCalled();
    expect(state.addWatch).not.toHaveBeenCalled();
    expect(wrapper.find('[data-testid="watched-candidate-usr_a"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="watched-candidate-usr_b"]').exists()).toBe(true);

    await wrapper.get('[data-testid="watched-candidate-usr_b"]').trigger('click');
    await flushPromises();

    expect(state.addWatch).toHaveBeenCalledWith('usr_b');
    expect(state.toastSuccess).toHaveBeenCalledWith('view.feed.watched.added');
  });

  test('suggests local candidates while typing and adds on click', async () => {
    vi.useFakeTimers();
    state.resolveLocalCandidates.mockResolvedValue([
      { usrId: 'usr_local1', displayName: 'LocalOne', source: 'friend', avatar: '' }
    ]);
    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    await wrapper.get('input').setValue('Local');
    vi.advanceTimersByTime(400);
    await flushPromises();

    expect(state.resolveLocalCandidates).toHaveBeenCalledWith('Local');
    const suggestion = wrapper.find('[data-testid="watched-candidate-usr_local1"]');
    expect(suggestion.exists()).toBe(true);
    expect(suggestion.text()).toContain('LocalOne');

    await suggestion.trigger('click');
    await flushPromises();

    expect(state.addWatch).toHaveBeenCalledWith('usr_local1');
    expect(state.toastSuccess).toHaveBeenCalledWith('view.feed.watched.added');
    vi.useRealTimers();
  });

  test('ignores stale local candidates and Enter selects only the current input result', async () => {
    vi.useFakeTimers();
    let resolveOld;
    state.resolveLocalCandidates.mockImplementation((name) => {
      if (name === 'Alpha') {
        return new Promise((resolve) => {
          resolveOld = resolve;
        });
      }
      return Promise.resolve([
        { usrId: 'usr_new', displayName: 'New Result', source: 'friend', avatar: '' }
      ]);
    });
    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    await wrapper.get('input').setValue('Alpha');
    await vi.advanceTimersByTimeAsync(400);
    await flushPromises();
    await wrapper.get('input').setValue('Beta');
    await vi.advanceTimersByTimeAsync(400);
    await flushPromises();
    expect(wrapper.get('[data-testid="watched-candidate-usr_new"]').exists()).toBe(true);

    resolveOld([{ usrId: 'usr_old', displayName: 'Old Result', source: 'friend', avatar: '' }]);
    await flushPromises();

    expect(wrapper.find('[data-testid="watched-candidate-usr_old"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="watched-candidate-usr_new"]').exists()).toBe(true);
    await wrapper.get('input').trigger('keydown.enter');
    await flushPromises();
    expect(state.addWatch).toHaveBeenCalledWith('usr_new');
    expect(state.addWatch).not.toHaveBeenCalledWith('usr_old');
    vi.useRealTimers();
  });

  test('rejects duplicate user ids', async () => {
    state.watchlist.value = ['usr_abc'];
    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    await wrapper.get('input').setValue('usr_abc');
    await wrapper.findAll('button')[0].trigger('click');

    expect(state.toastError).toHaveBeenCalledWith('view.feed.watched.duplicate_id');
    expect(state.watchlist.value).toEqual(['usr_abc']);
  });

  test('adds a normalized user id directly to the cloud list and clears the input', async () => {
    const wrapper = mount(WatchedUsersPage);

    await wrapper.get('input').setValue('  USR_ABC-123  ');
    await wrapper.findAll('button')[0].trigger('click');
    await flushPromises();

    expect(state.addWatch).toHaveBeenCalledWith('usr_abc-123');
    expect(state.watchlist.value).toEqual(['usr_abc-123']);
    expect(state.toastSuccess).toHaveBeenCalledWith('view.feed.watched.added');
    expect(wrapper.get('input').element.value).toBe('');
  });

  test('merges local and cloud users with source badges and removes both sources', async () => {
    state.watchlist.value = ['usr_both', 'usr_cloud'];
    state.localWatchedUsers.set('usr_both', { userId: 'usr_both', displayName: 'Both' });
    state.localWatchedUsers.set('usr_local', { userId: 'usr_local', displayName: 'Local' });
    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    expect(wrapper.findAll('.item')).toHaveLength(3);
    expect(wrapper.text()).toContain('Both');
    expect(wrapper.text()).toContain('Local');
    expect(wrapper.findAll('.source-badge').map((node) => node.text())).toEqual([
      'view.feed.watched.source_cloud',
      'view.feed.watched.source_local',
      'view.feed.watched.source_cloud',
      'view.feed.watched.source_local'
    ]);

    const bothItem = wrapper.findAll('.item').find((item) => item.text().includes('Both'));
    const buttons = bothItem.findAll('button');
    await buttons[buttons.length - 1].trigger('click');
    await flushPromises();
    expect(state.removeWatch).toHaveBeenCalledWith('usr_both');
    expect(state.removeWatchedUser).toHaveBeenCalledWith('usr_both');
  });

  test('shows and manages local watches without a license', async () => {
    state.licenseKey.value = '';
    state.localWatchedUsers.set('usr_local', { userId: 'usr_local', displayName: 'Local User' });
    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    expect(wrapper.text()).toContain('Local User');
    expect(wrapper.find('.item').text()).toContain('view.feed.watched.source_local');
    // 未配置授权: 云端观测行常驻但显示「暂无观测记录」
    expect(wrapper.find('.item').text()).toContain('view.feed.watched.no_observation');
    expect(state.getCloudObservationSummary).not.toHaveBeenCalled();

    await wrapper.get('input').setValue('usr_new');
    const addButton = wrapper
      .findAll('button')
      .find((button) => button.text() === 'view.feed.watched.add');
    await addButton.trigger('click');
    await flushPromises();
    expect(state.addWatchedUser).toHaveBeenCalledWith('usr_new', 'usr_new');
    expect(state.addWatch).not.toHaveBeenCalled();
  });

  test('filters isolated entries for display without deleting cloud or local watches', async () => {
    state.watchlist.value = ['usr_visible', 'usr_isolated'];
    state.localWatchedUsers.set('usr_isolated', {
      userId: 'usr_isolated',
      displayName: 'Isolated'
    });
    state.getIsolatedUserIds.mockResolvedValue(new Set(['usr_isolated']));
    const wrapper = mount(WatchedUsersPage);
    await flushPromises();

    expect(wrapper.findAll('.item')).toHaveLength(1);
    expect(wrapper.text()).toContain('usr_visible');
    expect(wrapper.text()).not.toContain('usr_isolated');
    expect(state.removeWatch).not.toHaveBeenCalled();
    expect(state.removeWatchedUser).not.toHaveBeenCalled();
    expect(state.watchlist.value).toEqual(['usr_visible', 'usr_isolated']);
    expect(state.localWatchedUsers.has('usr_isolated')).toBe(true);
  });
});
