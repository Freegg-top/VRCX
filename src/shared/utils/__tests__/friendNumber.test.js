import { describe, expect, test } from 'vitest';

import { createRemappedFriendNumbers } from '../friendNumber';

describe('createRemappedFriendNumbers', () => {
    test('compresses official-number gaps and ignores conflicting friend log dates', () => {
        const friends = [
            { id: 'usr_new', ref: { $friendNumber: 1 } },
            { id: 'usr_old', ref: { $friendNumber: 9 } },
            { id: 'usr_middle', ref: { $friendNumber: 4 } }
        ];
        const originalFriends = friends.map((friend) => ({ ...friend, ref: { ...friend.ref } }));
        const addedAt = new Map([
            ['usr_new', '2026-01-03T00:00:00.000Z'],
            ['usr_old', '2024-01-01T00:00:00.000Z'],
            ['usr_middle', '2025-01-02T00:00:00.000Z']
        ]);

        const result = createRemappedFriendNumbers(friends, addedAt);

        expect(Object.fromEntries(result)).toEqual({
            usr_old: 3,
            usr_middle: 2,
            usr_new: 1
        });
        expect(friends).toEqual(originalFriends);
    });

    test('does not use missing, invalid, or reordered dates as sorting input', () => {
        const friends = [
            { id: 'usr_missing_later', ref: { $friendNumber: 8 } },
            { id: 'usr_dated', ref: { $friendNumber: 7 } },
            { id: 'usr_invalid', ref: { $friendNumber: 2 } },
            { id: 'usr_missing_first', ref: { $friendNumber: 3 } }
        ];
        const addedAt = new Map([
            ['usr_dated', '2020-06-01T00:00:00.000Z'],
            ['usr_missing_later', '2026-06-01T00:00:00.000Z'],
            ['usr_invalid', 'not-a-date']
        ]);

        const result = createRemappedFriendNumbers(friends, addedAt);

        expect(Object.fromEntries(result)).toEqual({
            usr_dated: 3,
            usr_invalid: 1,
            usr_missing_first: 2,
            usr_missing_later: 4
        });
        expect(createRemappedFriendNumbers(friends, new Map())).toEqual(result);
    });

    test('uses original ids as a deterministic tie-break for zero, invalid, and duplicate numbers', () => {
        const friends = [
            { id: 'usr_b', ref: { $friendNumber: 5 } },
            { id: 'usr_a', ref: { $friendNumber: 5 } },
            { id: 'usr_zero', ref: { $friendNumber: 0 } },
            { id: 'usr_invalid', ref: { $friendNumber: 'not-a-number' } },
            { id: 'usr_negative', ref: { $friendNumber: -2 } }
        ];
        const addedAt = new Map(friends.map((friend, index) => [friend.id, `2025-01-0${index + 1}T00:00:00.000Z`]));

        expect(Array.from(createRemappedFriendNumbers(friends, addedAt))).toEqual([
            ['usr_invalid', 1],
            ['usr_negative', 2],
            ['usr_zero', 3],
            ['usr_a', 4],
            ['usr_b', 5]
        ]);
    });
});
