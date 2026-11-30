import { describe, expect, test } from 'vitest';

import { createRemappedFriendNumbers } from '../friendNumber';

describe('createRemappedFriendNumbers', () => {
    test('assigns continuous numbers from oldest to newest without changing official numbers', () => {
        const friends = [
            { id: 'usr_new', ref: { $friendNumber: 1 } },
            { id: 'usr_old', ref: { $friendNumber: 9 } },
            { id: 'usr_middle', ref: { $friendNumber: 4 } }
        ];
        const addedAt = new Map([
            ['usr_new', '2026-01-03T00:00:00.000Z'],
            ['usr_old', '2024-01-01T00:00:00.000Z'],
            ['usr_middle', '2025-01-02T00:00:00.000Z']
        ]);

        const result = createRemappedFriendNumbers(friends, addedAt);

        expect(Object.fromEntries(result)).toEqual({
            usr_old: 1,
            usr_middle: 2,
            usr_new: 3
        });
        expect(friends.map((friend) => friend.ref.$friendNumber)).toEqual([1, 9, 4]);
    });

    test('puts missing or invalid dates last in stable official-number order', () => {
        const friends = [
            { id: 'usr_missing_later', ref: { $friendNumber: 8 } },
            { id: 'usr_dated', ref: { $friendNumber: 7 } },
            { id: 'usr_invalid', ref: { $friendNumber: 2 } },
            { id: 'usr_missing_first', ref: { $friendNumber: 3 } }
        ];
        const addedAt = new Map([
            ['usr_dated', '2025-06-01T00:00:00.000Z'],
            ['usr_invalid', 'not-a-date']
        ]);

        const result = createRemappedFriendNumbers(friends, addedAt);

        expect(Object.fromEntries(result)).toEqual({
            usr_dated: 1,
            usr_invalid: 2,
            usr_missing_first: 3,
            usr_missing_later: 4
        });
    });

    test('uses official number then id to make equal dates deterministic', () => {
        const friends = [
            { id: 'usr_b', ref: { $friendNumber: 5 } },
            { id: 'usr_a', ref: { $friendNumber: 5 } },
            { id: 'usr_c', ref: { $friendNumber: 2 } }
        ];
        const addedAt = new Map(friends.map((friend) => [friend.id, '2025-01-01T00:00:00.000Z']));

        expect(Array.from(createRemappedFriendNumbers(friends, addedAt))).toEqual([
            ['usr_c', 1],
            ['usr_a', 2],
            ['usr_b', 3]
        ]);
    });
});
