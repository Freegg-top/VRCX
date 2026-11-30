import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    execute: vi.fn()
}));

vi.mock('../../sqlite.js', () => ({
    default: {
        execute: mocks.execute
    }
}));
vi.mock('../index.js', () => ({
    dbVars: {
        userPrefix: 'prefix'
    }
}));

import { friendLogHistory } from '../friendLogHistory.js';

describe('friendLogHistory.getFriendLogFirstAddedAt', () => {
    beforeEach(() => {
        mocks.execute.mockReset();
    });

    test('returns the earliest Friend event for each user', async () => {
        mocks.execute.mockImplementation(async (callback) => {
            callback(['usr_a', '2024-01-01T00:00:00.000Z']);
            callback(['usr_b', '2025-01-01T00:00:00.000Z']);
        });

        await expect(friendLogHistory.getFriendLogFirstAddedAt()).resolves.toEqual([
            { userId: 'usr_a', createdAt: '2024-01-01T00:00:00.000Z' },
            { userId: 'usr_b', createdAt: '2025-01-01T00:00:00.000Z' }
        ]);
        expect(mocks.execute.mock.calls[0][1]).toContain(
            "SELECT user_id, MIN(created_at) FROM prefix_friend_log_history WHERE type = 'Friend' GROUP BY user_id"
        );
    });
});
