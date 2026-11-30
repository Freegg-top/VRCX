import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, KeepAlive, nextTick, ref } from 'vue';

const state = vi.hoisted(() => ({
    licenseKey: null,
    licenseStatus: null,
    triggerLookup: vi.fn(),
    getLookupStatus: vi.fn(),
    getUserHistory: vi.fn(),
    routerPush: vi.fn()
}));

vi.mock('pinia', () => ({ storeToRefs: (store) => store }));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key) => key }) }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: (...args) => state.routerPush(...args) }) }));

vi.mock('../../../services/dlcxApi', () => ({
    triggerLookup: (...args) => state.triggerLookup(...args),
    getLookupStatus: (...args) => state.getLookupStatus(...args),
    getUserHistory: (...args) => state.getUserHistory(...args)
}));
vi.mock('../../../services/dlcxUserCardData', () => ({
    isDLCXLicenseAvailable: ({ licenseKey, licenseStatus }) =>
        Boolean(String(licenseKey || '').trim()) && ['ok', 'unknown', 'checking'].includes(licenseStatus)
}));
vi.mock('../../../stores', () => ({
    useDLCXSettingsStore: () => ({ licenseKey: state.licenseKey, licenseStatus: state.licenseStatus })
}));
vi.mock('../../../shared/utils', () => ({ timeToText: (duration) => `duration-${duration}` }));
vi.mock('../../../components/Location.vue', () => ({
    default: { props: ['location', 'hint'], template: '<span class="location">{{ hint || location }}</span>' }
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
        state.triggerLookup.mockReset().mockResolvedValue({
            cached: true,
            result: { names: [], likely: [], totals: {}, pages: 1, total_new: 2 }
        });
        state.getLookupStatus.mockReset().mockResolvedValue({ status: 'pending', progress: null });
        state.getUserHistory.mockReset().mockResolvedValue({ user: null, history: [] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    test('does not query or follow a player when a candidate is selected', async () => {
        const wrapper = mount(CloudLookupPage);
        await selectCandidate(wrapper);

        expect(wrapper.get('[data-testid="cloud-lookup-submit"]').attributes('disabled')).toBeUndefined();
        expect(state.triggerLookup).not.toHaveBeenCalled();
        expect(state.getLookupStatus).not.toHaveBeenCalled();
        expect(state.getUserHistory).not.toHaveBeenCalled();
    });

    test('requires authorization and never sends requests while it is missing', async () => {
        state.licenseKey.value = '';
        const wrapper = mount(CloudLookupPage);
        await selectCandidate(wrapper);
        await submit(wrapper);

        expect(wrapper.get('[data-testid="cloud-lookup-license"]').exists()).toBe(true);
        expect(state.triggerLookup).not.toHaveBeenCalled();
        expect(state.getLookupStatus).not.toHaveBeenCalled();
        expect(state.getUserHistory).not.toHaveBeenCalled();
    });

    test('handles cached results directly, preserves summary fields, and loads full history', async () => {
        state.triggerLookup.mockResolvedValue({
            cached: true,
            result: {
                names: [{ display_name: 'Old Name', first_seen: '2026-01-01', last_seen: '2026-01-02' }],
                likely: [{ user_id: 'usr_related', display_name: 'Related Player' }],
                totals: { observations: 42, custom_metric: 9 },
                pages: 3,
                total_new: 7
            }
        });
        state.getUserHistory.mockResolvedValue({
            user: null,
            history: [
                {
                    detected_at: '2026-11-20T10:00:00Z',
                    location: 'wrld_real:1',
                    world_id: 'wrld_real',
                    world_name: 'Real Worker World'
                }
            ]
        });
        const wrapper = mount(CloudLookupPage);
        await selectCandidate(wrapper);
        await submit(wrapper);

        expect(state.triggerLookup).toHaveBeenCalledWith('usr_a');
        expect(state.getLookupStatus).not.toHaveBeenCalled();
        expect(state.getUserHistory).toHaveBeenCalledWith('usr_a', 200);
        expect(wrapper.get('[data-testid="cloud-lookup-pages"]').text()).toBe('3');
        expect(wrapper.get('[data-testid="cloud-lookup-total-new"]').text()).toBe('7');
        expect(wrapper.get('[data-testid="cloud-lookup-profile-name"]').text()).toBe('Player A');
        expect(wrapper.get('[data-testid="cloud-lookup-name"]').text()).toContain('Old Name');
        expect(wrapper.get('[data-testid="cloud-lookup-likely"]').text()).toContain('Related Player');
        expect(wrapper.text()).toContain('view.feed.cloud_lookup.total_observations');
        expect(wrapper.text()).toContain('custom_metric');
        expect(wrapper.get('[aria-label="view.feed.cloud_lookup.totals_aria"]').exists()).toBe(true);
        expect(wrapper.get('.location').text()).toBe('Real Worker World');
    });

    test('retries only getUserHistory after a completed lookup fails to load history', async () => {
        state.getUserHistory
            .mockRejectedValueOnce({ kind: 'network' })
            .mockRejectedValueOnce({ kind: 'network' })
            .mockResolvedValue({ user: { display_name: 'Recovered Profile' }, history: [] });
        const wrapper = mount(CloudLookupPage);
        await selectCandidate(wrapper);
        await submit(wrapper);

        expect(state.triggerLookup).toHaveBeenCalledTimes(1);
        expect(state.getUserHistory).toHaveBeenCalledTimes(1);
        expect(wrapper.get('[data-testid="cloud-lookup-error"]').exists()).toBe(true);

        await wrapper.get('[data-testid="cloud-lookup-error"] button').trigger('click');
        await flushPromises();
        expect(state.triggerLookup).toHaveBeenCalledTimes(1);
        expect(state.getUserHistory).toHaveBeenCalledTimes(2);
        expect(state.getLookupStatus).not.toHaveBeenCalled();

        await wrapper.get('[data-testid="cloud-lookup-submit"]').trigger('click');
        await flushPromises();
        expect(state.triggerLookup).toHaveBeenCalledTimes(1);
        expect(state.getUserHistory).toHaveBeenCalledTimes(3);
        expect(state.getLookupStatus).not.toHaveBeenCalled();
        expect(wrapper.get('[data-testid="cloud-lookup-profile-name"]').text()).toBe('Recovered Profile');
    });

    test('checks a new job immediately, polls every four seconds, then loads history when done', async () => {
        vi.useFakeTimers();
        state.triggerLookup.mockResolvedValue({ cached: false, status: 'pending' });
        state.getLookupStatus
            .mockResolvedValueOnce({
                status: 'running',
                progress: { current_page: 2, oldest_seen: '2026-01-01T00:00:00Z', new_rows: 20 }
            })
            .mockResolvedValueOnce({
                status: 'done',
                result: { names: [], likely: [], totals: {}, pages: 2, total_new: 20 }
            });
        const wrapper = mount(CloudLookupPage);
        await selectCandidate(wrapper);
        await submit(wrapper);

        expect(state.getLookupStatus).toHaveBeenCalledTimes(1);
        expect(wrapper.get('[data-testid="cloud-lookup-current-page"]').text()).toBe('2');
        expect(wrapper.get('[data-testid="cloud-lookup-new-rows"]').text()).toBe('20');
        expect(wrapper.text()).toContain('view.feed.cloud_lookup.current_page_hint');
        expect(state.getUserHistory).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(4000);
        await flushPromises();

        expect(state.getLookupStatus).toHaveBeenCalledTimes(2);
        expect(state.getUserHistory).toHaveBeenCalledWith('usr_a', 200);
        expect(wrapper.get('[data-testid="cloud-lookup-pages"]').text()).toBe('2');
        await vi.advanceTimersByTimeAsync(8000);
        expect(state.getLookupStatus).toHaveBeenCalledTimes(2);
    });

    test('uses the same non-sensitive empty state for none, no data, and 404', async () => {
        const scenarios = [
            {
                setup: () => {
                    state.triggerLookup.mockResolvedValue({ cached: false });
                    state.getLookupStatus.mockResolvedValue({ status: 'none' });
                }
            },
            {
                setup: () => {
                    state.triggerLookup.mockResolvedValue({ cached: false });
                    state.getLookupStatus.mockResolvedValue({ status: 'error', error: 'no data' });
                }
            },
            {
                setup: () =>
                    state.triggerLookup.mockRejectedValue({ kind: 'notFound', message: 'isolated private user' })
            }
        ];

        for (const scenario of scenarios) {
            scenario.setup();
            const wrapper = mount(CloudLookupPage);
            await selectCandidate(wrapper);
            await submit(wrapper);

            expect(wrapper.get('[data-testid="cloud-lookup-empty"]').exists()).toBe(true);
            expect(wrapper.text()).not.toContain('isolated private user');
            expect(state.getUserHistory).not.toHaveBeenCalled();
            wrapper.unmount();
            state.triggerLookup.mockClear();
            state.getLookupStatus.mockClear();
        }
    });

    test.each([
        ['network', 'view.feed.cloud_lookup.network_error'],
        ['unauthorized', 'view.feed.cloud_lookup.authorization_error'],
        ['forbidden', 'view.feed.cloud_lookup.authorization_error']
    ])('allows %s failures to retry explicitly', async (kind, messageKey) => {
        state.triggerLookup.mockRejectedValueOnce({ kind });
        const wrapper = mount(CloudLookupPage);
        await selectCandidate(wrapper);
        await submit(wrapper);

        expect(wrapper.get('[data-testid="cloud-lookup-error"]').text()).toContain(messageKey);
        await wrapper.get('[data-testid="cloud-lookup-error"] button').trigger('click');
        await flushPromises();

        expect(state.triggerLookup).toHaveBeenCalledTimes(2);
        expect(state.getUserHistory).toHaveBeenCalledWith('usr_a', 200);
    });

    test('ignores late A responses after switching to B', async () => {
        const deferred = new Map();
        state.triggerLookup.mockImplementation(
            (userId) =>
                new Promise((resolve) => {
                    deferred.set(userId, resolve);
                })
        );
        state.getUserHistory.mockImplementation(async (userId) => ({
            user: { user_id: userId, display_name: `${userId} profile` },
            history: []
        }));
        const wrapper = mount(CloudLookupPage);
        await selectCandidate(wrapper, 'usr_a', 'Player A');
        await submit(wrapper);
        await wrapper.get('[data-testid="cloud-lookup-cancel"]').trigger('click');
        await selectCandidate(wrapper, 'usr_b', 'Player B');
        await submit(wrapper);

        deferred.get('usr_b')({ cached: true, result: { pages: 2, total_new: 2 } });
        await flushPromises();
        expect(wrapper.get('[data-testid="cloud-lookup-profile-name"]').text()).toBe('usr_b profile');

        deferred.get('usr_a')({
            cached: true,
            result: { names: [{ display_name: 'Wrong A result' }], pages: 99, total_new: 99 }
        });
        await flushPromises();

        expect(wrapper.get('[data-testid="cloud-lookup-profile-name"]').text()).toBe('usr_b profile');
        expect(wrapper.text()).not.toContain('Wrong A result');
        expect(wrapper.get('[data-testid="cloud-lookup-pages"]').text()).toBe('2');
    });

    test('cancel is client-only and prevents all later polling', async () => {
        vi.useFakeTimers();
        state.triggerLookup.mockResolvedValue({ cached: false });
        const wrapper = mount(CloudLookupPage);
        await selectCandidate(wrapper);
        await submit(wrapper);
        expect(state.getLookupStatus).toHaveBeenCalledTimes(1);

        await wrapper.get('[data-testid="cloud-lookup-cancel"]').trigger('click');
        await vi.advanceTimersByTimeAsync(12000);

        expect(wrapper.text()).toContain('view.feed.cloud_lookup.cancelled');
        expect(state.getLookupStatus).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount()).toBe(0);
    });

    test('deactivation clears timers and ignores in-flight status responses', async () => {
        vi.useFakeTimers();
        state.triggerLookup.mockResolvedValue({ cached: false });
        const visible = ref(true);
        const Host = defineComponent({
            setup: () => () => h(KeepAlive, () => (visible.value ? h(CloudLookupPage) : null))
        });
        const host = mount(Host);
        const wrapper = host.getComponent(CloudLookupPage);
        await selectCandidate(wrapper);
        await submit(wrapper);
        expect(state.getLookupStatus).toHaveBeenCalledTimes(1);

        visible.value = false;
        await nextTick();
        await vi.advanceTimersByTimeAsync(12000);

        expect(state.getLookupStatus).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount()).toBe(0);
    });

    test('losing authorization clears an active polling timer', async () => {
        vi.useFakeTimers();
        state.triggerLookup.mockResolvedValue({ cached: false });
        const wrapper = mount(CloudLookupPage);
        await selectCandidate(wrapper);
        await submit(wrapper);

        state.licenseStatus.value = 'invalid';
        await nextTick();
        await vi.advanceTimersByTimeAsync(12000);

        expect(state.getLookupStatus).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount()).toBe(0);
        expect(wrapper.get('[data-testid="cloud-lookup-license"]').exists()).toBe(true);
    });
});
