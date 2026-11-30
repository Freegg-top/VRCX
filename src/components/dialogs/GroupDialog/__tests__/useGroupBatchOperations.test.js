import { beforeEach, describe, expect, test, vi } from 'vitest';
import { ref } from 'vue';

const mocks = vi.hoisted(() => ({
    isCoolingDown: vi.fn(() => false),
    mark429: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    translate: vi.fn((key) => key)
}));

vi.mock('vue-sonner', () => ({
    toast: { error: mocks.error, success: mocks.success, warning: mocks.warning }
}));

vi.mock('../../../../plugins/i18n', () => ({
    i18n: { global: { t: mocks.translate } }
}));

vi.mock('../../../../coordinators/groupApiBreaker', () => ({
    isGroupApiCoolingDown: mocks.isCoolingDown,
    markGroupApi429: mocks.mark429
}));

import { useGroupBatchOperations } from '../useGroupBatchOperations';

function createBatch(selectedUsersArray, banGroupMember = vi.fn()) {
    return useGroupBatchOperations({
        currentUser: ref({ id: 'usr_self' }),
        groupMemberModeration: ref({ id: 'grp_test', selectedUsersArray }),
        deselectedUsers: vi.fn(),
        groupRequest: {
            banGroupMember
        },
        handleGroupMemberRoleChange: vi.fn(),
        handleGroupMemberProps: vi.fn()
    });
}

describe('useGroupBatchOperations rate limiting', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.isCoolingDown.mockReturnValue(false);
        mocks.translate.mockReset();
        mocks.translate.mockImplementation((key) => key);
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(console, 'log').mockImplementation(() => {});
    });

    test('stops the remaining batch after a 429 response', async () => {
        const error = { status: 429, response: { headers: { 'Retry-After': '120' } } };
        const banGroupMember = vi.fn().mockRejectedValue(error);
        const batch = createBatch([{ userId: 'usr_one' }, { userId: 'usr_two' }], banGroupMember);

        await batch.groupMembersBan();

        expect(banGroupMember).toHaveBeenCalledTimes(1);
        expect(mocks.mark429).toHaveBeenCalledWith(error);
        expect(mocks.success).not.toHaveBeenCalled();
        // 命中 429 后向用户提示批次已中止
        expect(mocks.warning).toHaveBeenCalledWith('message.group_api.batch_aborted');
    });

    test('warns and does not start a batch while the group API is cooling down', async () => {
        mocks.isCoolingDown.mockReturnValue(true);
        const banGroupMember = vi.fn();
        const batch = createBatch([{ userId: 'usr_one' }], banGroupMember);

        await batch.groupMembersBan();

        expect(banGroupMember).not.toHaveBeenCalled();
        expect(batch.progressTotal.value).toBe(0);
        expect(mocks.mark429).not.toHaveBeenCalled();
        expect(mocks.success).not.toHaveBeenCalled();
        expect(mocks.warning).toHaveBeenCalledWith('message.group_api.batch_aborted');
    });

    test('aborts a batch mid-loop when another flow trips the breaker, keeping completed ops', async () => {
        // 预检(false) → iter0 检查(false) → iter1 检查(true) → 中止
        mocks.isCoolingDown.mockReturnValueOnce(false).mockReturnValueOnce(false).mockReturnValueOnce(true);
        const banGroupMember = vi.fn().mockResolvedValue({});
        const batch = createBatch([{ userId: 'usr_one' }, { userId: 'usr_two' }], banGroupMember);

        await batch.groupMembersBan();

        expect(banGroupMember).toHaveBeenCalledTimes(1);
        expect(mocks.mark429).not.toHaveBeenCalled();
        expect(mocks.success).not.toHaveBeenCalled();
        expect(mocks.warning).toHaveBeenCalledWith('message.group_api.batch_aborted');
        expect(batch.progressTotal.value).toBe(0);
    });
});
