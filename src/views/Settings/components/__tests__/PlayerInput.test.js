import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key) => key }) }));
vi.mock('vue-sonner', () => ({ toast: { error: vi.fn(), warning: vi.fn() } }));
vi.mock('@/services/dlcxResolve', () => ({
    classifyPlayerInput: (value) => ({ type: 'name', value }),
    resolveLocalCandidates: vi.fn().mockResolvedValue([]),
    resolvePlayerInput: vi.fn()
}));
vi.mock('@/components/ui/input', () => ({
    Input: {
        props: ['modelValue', 'disabled'],
        emits: ['update:modelValue'],
        template: '<input :value="modelValue" :disabled="disabled" />'
    }
}));
vi.mock('@/components/ui/popover', () => ({
    Popover: { template: '<div><slot /></div>' },
    PopoverTrigger: { template: '<div><slot /></div>' },
    PopoverContent: { template: '<div><slot /></div>' }
}));
vi.mock('@/components/ui/avatar', () => ({
    Avatar: { template: '<span><slot /></span>' },
    AvatarImage: { template: '<img />' },
    AvatarFallback: { template: '<span><slot /></span>' }
}));
vi.mock('@/components/ui/badge', () => ({ Badge: { template: '<span><slot /></span>' } }));
vi.mock('@/components/ui/spinner', () => ({ Spinner: { template: '<span />' } }));

import PlayerInput from '../PlayerInput.vue';

describe('PlayerInput inputId', () => {
    it('binds inputId to the internal input instead of the outer wrapper', () => {
        const wrapper = mount(PlayerInput, {
            props: { inputId: 'cloud-lookup-player' },
            attrs: { 'data-testid': 'player-input' }
        });

        expect(wrapper.get('input').attributes('id')).toBe('cloud-lookup-player');
        expect(wrapper.attributes('id')).toBeUndefined();
        expect(wrapper.attributes('data-testid')).toBe('player-input');
    });

    it('keeps the input without an id when the optional prop is omitted', () => {
        const wrapper = mount(PlayerInput);

        expect(wrapper.get('input').attributes('id')).toBeUndefined();
    });
});
