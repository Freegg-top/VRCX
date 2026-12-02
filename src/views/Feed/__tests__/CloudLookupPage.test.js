import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { defineComponent, nextTick, ref } from 'vue';

const state = vi.hoisted(() => ({
  licenseKey: null,
  licenseStatus: null,
  cloudLookupTargets: null,
  addCloudLookupTarget: vi.fn(),
  removeCloudLookupTarget: vi.fn(),
  createSearch: vi.fn(),
  getUserHistory: vi.fn(),
  routerPush: vi.fn()
}));

vi.mock('pinia', () => ({ storeToRefs: (store) => store }));
vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key) => key })
}));
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: (...args) => state.routerPush(...args) })
}));
vi.mock('../../../services/dlcxApi', () => ({
  createSearch: (...args) => state.createSearch(...args),
  getUserHistory: (...args) => state.getUserHistory(...args)
}));
vi.mock('../../../services/dlcxUserCardData', () => ({
  isDLCXLicenseAvailable: ({ licenseKey, licenseStatus }) =>
    Boolean(String(licenseKey || '').trim()) && licenseStatus === 'ok'
}));
vi.mock('../../../stores', () => ({
  useDLCXSettingsStore: () => ({
    licenseKey: state.licenseKey,
    licenseStatus: state.licenseStatus,
    cloudLookupTargets: state.cloudLookupTargets,
    addCloudLookupTarget: state.addCloudLookupTarget,
    removeCloudLookupTarget: state.removeCloudLookupTarget
  }),
  useUserStore: () => ({
    cachedUsers: new Map()
  })
}));
vi.mock('../../../components/ui/button', () => ({
  Button: {
    emits: ['click'],
    template: '<button v-bind="$attrs" @click="$emit(\'click\', $event)"><slot /></button>'
  }
}));
vi.mock('../../../components/ui/label', () => ({ Label: { template: '<label><slot /></label>' } }));
vi.mock('../../Settings/components/PlayerInput.vue', () => ({
  default: defineComponent({
    name: 'PlayerInputStub',
    props: ['modelValue'],
    emits: ['update:modelValue', 'select'],
    setup(props, { emit, expose }) {
      const candidate = { usrId: 'usr_new', displayName: 'New Player', source: 'local' };
      expose({
        submit: () => {
          emit('update:modelValue', candidate.usrId);
          emit('select', candidate);
        }
      });
      return { candidate };
    },
    template: '<input :value="modelValue" />'
  })
}));
vi.mock('../CloudLookupTargetCard.vue', () => ({
  default: defineComponent({
    name: 'CloudLookupTargetCardStub',
    props: ['userId', 'available'],
    emits: ['remove'],
    template:
      '<article :data-user-id="userId" :data-available="available"><button class="remove-target" @click="$emit(\'remove\', userId)">remove</button></article>'
  })
}));

import CloudLookupPage from '../CloudLookupPage.vue';

enableAutoUnmount(afterEach);

async function emitCandidate(wrapper, userId = 'usr_new') {
  wrapper.getComponent({ name: 'PlayerInputStub' }).vm.$emit('select', {
    usrId: userId,
    displayName: 'New Player',
    source: 'local'
  });
  await nextTick();
}

describe('CloudLookupPage.vue', () => {
  beforeEach(() => {
    state.licenseKey = ref('license');
    state.licenseStatus = ref('ok');
    state.cloudLookupTargets = ref([]);
    state.addCloudLookupTarget.mockReset().mockReturnValue(true);
    state.removeCloudLookupTarget.mockReset().mockReturnValue(true);
    state.createSearch.mockReset();
    state.getUserHistory.mockReset();
    state.routerPush.mockReset();
  });

  test('candidate selection only adds a target and clears input', async () => {
    const wrapper = mount(CloudLookupPage);
    const input = wrapper.getComponent({ name: 'PlayerInputStub' });
    input.vm.$emit('update:modelValue', 'usr_new');

    await emitCandidate(wrapper);

    expect(state.addCloudLookupTarget).toHaveBeenCalledWith('usr_new');
    expect(input.props('modelValue')).toBe('');
    expect(state.createSearch).not.toHaveBeenCalled();
    expect(state.getUserHistory).not.toHaveBeenCalled();
    expect(wrapper.text()).not.toContain('active_query_notice');
    expect(wrapper.text()).not.toContain('watched_readonly_notice');
  });

  test('the add button follows PlayerInput submit without creating a search or reading history', async () => {
    const wrapper = mount(CloudLookupPage);
    const input = wrapper.getComponent({ name: 'PlayerInputStub' });
    input.vm.$emit('update:modelValue', 'Player Name');
    await nextTick();

    await wrapper.get('[data-testid="cloud-lookup-add-target"]').trigger('click');

    expect(state.addCloudLookupTarget).toHaveBeenCalledWith('usr_new');
    expect(state.createSearch).not.toHaveBeenCalled();
    expect(state.getUserHistory).not.toHaveBeenCalled();
  });

  test('renders independent persisted targets and forwards removals', async () => {
    state.cloudLookupTargets.value = ['usr_a', 'usr_b'];
    const wrapper = mount(CloudLookupPage);
    const cards = wrapper.findAllComponents({ name: 'CloudLookupTargetCardStub' });

    expect(cards).toHaveLength(2);
    expect(cards.map((card) => card.props('userId'))).toEqual(['usr_a', 'usr_b']);
    expect(cards.every((card) => card.props('available') === true)).toBe(true);
    await cards[1].find('.remove-target').trigger('click');
    expect(state.removeCloudLookupTarget).toHaveBeenCalledWith('usr_b');
    expect(state.createSearch).not.toHaveBeenCalled();
  });

  test('shows license guidance without preventing target management', async () => {
    state.licenseStatus.value = 'invalid';
    state.cloudLookupTargets.value = ['usr_a'];
    const wrapper = mount(CloudLookupPage);

    expect(wrapper.get('[data-testid="cloud-lookup-license"]').exists()).toBe(true);
    expect(wrapper.getComponent({ name: 'CloudLookupTargetCardStub' }).props('available')).toBe(
      false
    );
    await emitCandidate(wrapper, 'usr_offline');
    expect(state.addCloudLookupTarget).toHaveBeenCalledWith('usr_offline');
    await wrapper.get('[data-testid="cloud-lookup-license"] button').trigger('click');
    expect(state.routerPush).toHaveBeenCalledWith({ name: 'settings', query: { tab: 'dlcx' } });
  });
});
