import { describe, expect, test } from 'vitest';

import { buildCloudPredictionRows, mergeCloudIntoMetPool } from '../friendNetworkCloud';

const LOCAL = [
    {
        userId: 'usr_local_recent',
        displayName: 'Local Recent',
        joinCount: 4,
        lastSeen: '2026-11-22 10:00:00'
    },
    {
        userId: 'usr_local_old',
        displayName: 'Local Old',
        joinCount: 1,
        lastSeen: '2026-11-20 10:00:00'
    }
];

describe('friendNetworkCloud.mergeCloudIntoMetPool', () => {
    test('returns the original local list when cloud data is unavailable', () => {
        expect(mergeCloudIntoMetPool(LOCAL, null)).toBe(LOCAL);
    });

    test('adds metadata to overlapping local users without appending cloud-only users', () => {
        const result = mergeCloudIntoMetPool(
            LOCAL,
            new Map([
                [
                    'usr_local_old',
                    {
                        count: 7,
                        lastSeen: '2026-11-23T01:00:00.000Z',
                        displayName: 'Cloud Old Name',
                        avatarUrl: 'old.png'
                    }
                ],
                [
                    'usr_cloud_only',
                    {
                        count: 2,
                        lastSeen: '2026-11-22T20:00:00.000Z',
                        displayName: 'Cloud Only',
                        avatarUrl: 'cloud.png'
                    }
                ]
            ])
        );

        expect(result.map((user) => user.userId)).toEqual(['usr_local_recent', 'usr_local_old']);
        expect(result).toHaveLength(LOCAL.length);
        expect(result[1]).toMatchObject({
            displayName: 'Local Old',
            joinCount: 1,
            lastSeen: '2026-11-20 10:00:00'
        });
        expect(result[1].cloud).toEqual({
            count: 7,
            lastSeen: '2026-11-23T01:00:00.000Z',
            displayName: 'Cloud Old Name',
            avatarUrl: 'old.png'
        });
        expect(result.some((user) => user.userId === 'usr_cloud_only')).toBe(false);
        expect(LOCAL[1].cloud).toBeUndefined();
    });

    test('keeps an empty local pool empty even when cloud has strangers', () => {
        const result = mergeCloudIntoMetPool(
            [],
            new Map([
                [
                    'usr_stranger',
                    {
                        count: 1,
                        lastSeen: '2026-11-22T01:00:00.000Z',
                        displayName: '',
                        avatarUrl: ''
                    }
                ]
            ])
        );
        expect(result).toEqual([]);
    });
});

describe('friendNetworkCloud.buildCloudPredictionRows', () => {
    const connections = new Map([
        [
            'usr_visible',
            {
                count: 2,
                lastSeen: '2026-11-22T01:00:00.000Z',
                displayName: 'Visible',
                avatarUrl: 'visible.png'
            }
        ],
        [
            'usr_frequent',
            {
                count: 8,
                lastSeen: '2026-11-23T01:00:00.000Z',
                displayName: 'Frequent',
                avatarUrl: 'frequent.png'
            }
        ],
        ['usr_isolated', { count: 20, lastSeen: '', displayName: 'Isolated', avatarUrl: '' }],
        ['usr_friend', { count: 20, lastSeen: '', displayName: 'Friend', avatarUrl: '' }],
        ['usr_local', { count: 20, lastSeen: '', displayName: 'Local', avatarUrl: '' }],
        ['usr_selected', { count: 20, lastSeen: '', displayName: 'Selected', avatarUrl: '' }]
    ]);
    const options = {
        isolatedIds: new Set(['usr_isolated']),
        knownFriendIds: new Set(['usr_friend']),
        localRows: [{ userId: 'usr_local' }],
        selectedFriendId: 'usr_selected'
    };

    test('fails closed when the isolation list is unavailable', () => {
        expect(buildCloudPredictionRows(connections, { ...options, isolatedIds: null })).toEqual([]);
        expect(buildCloudPredictionRows(connections, { ...options, isolatedIds: undefined })).toEqual([]);
        expect(buildCloudPredictionRows(null, options)).toEqual([]);
    });

    test('removes isolated users, friends, local duplicates and the selected friend', () => {
        const result = buildCloudPredictionRows(connections, options);
        expect(result.map((row) => row.userId)).toEqual(['usr_frequent', 'usr_visible']);
        expect(result[1]).toEqual({
            userId: 'usr_visible',
            displayName: 'Visible',
            avatarUrl: 'visible.png',
            cloudPrediction: {
                count: 2,
                lastSeen: '2026-11-22T01:00:00.000Z'
            }
        });
    });

    test('normalizes ids and deduplicates cloud rows case-insensitively', () => {
        const result = buildCloudPredictionRows(
            new Map([
                [' USR_VISIBLE ', { count: 1, displayName: '', avatarUrl: '' }],
                ['usr_visible', { count: 99, displayName: 'Duplicate', avatarUrl: '' }],
                ['USR_FRIEND', { count: 3, displayName: 'Friend', avatarUrl: '' }],
                ['usr_missing', { count: Number.NaN, displayName: '', avatarUrl: '' }]
            ]),
            {
                isolatedIds: new Set(),
                knownFriendIds: new Set(['usr_friend']),
                localRows: [{ userId: 'USR_LOCAL' }]
            }
        );
        expect(result.map((row) => row.userId)).toEqual(['usr_visible', 'usr_missing']);
        expect(result[1].cloudPrediction.count).toBe(0);
        expect(result[0].displayName).toBe('usr_visible');
    });
});
