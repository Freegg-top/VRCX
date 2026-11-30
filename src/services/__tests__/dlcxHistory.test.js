import { describe, expect, it } from 'vitest';

import { normalizeDlcxHistory } from '../dlcxHistory';

describe('normalizeDlcxHistory', () => {
    it('accepts worker detected_at rows, discards invalid times, and sorts newest first', () => {
        const entries = normalizeDlcxHistory({
            history: [
                { detected_at: '2026-01-01T00:00:00Z', world_id: 'wrld_old' },
                { at: 'not-a-time', world_id: 'wrld_invalid' },
                { detected_at: '2026-01-03T00:00:00Z', worldId: 'wrld_new' },
                { at: '2026-01-02T00:00:00Z', world: { id: 'wrld_mid', name: 'Middle' } }
            ]
        });

        expect(entries.map((entry) => entry.at)).toEqual([
            '2026-01-03T00:00:00Z',
            '2026-01-02T00:00:00Z',
            '2026-01-01T00:00:00Z'
        ]);
        expect(entries[1].worldName).toBe('Middle');
    });

    it('merges adjacent rows by world across instances and preserves a later return', () => {
        const entries = normalizeDlcxHistory([
            { detected_at: '2026-01-01T10:00:00Z', location: 'wrld_a:1', world_id: 'wrld_a' },
            { detected_at: '2026-01-01T12:00:00Z', location: 'wrld_a:2', world_id: 'wrld_a' },
            { detected_at: '2026-01-01T11:00:00Z', location: 'wrld_b:1', world_id: 'wrld_b' },
            { detected_at: '2026-01-01T09:00:00Z', location: 'wrld_a:0', world_id: 'wrld_a' }
        ]);

        expect(entries.map((entry) => entry.worldId)).toEqual(['wrld_a', 'wrld_b', 'wrld_a']);
        expect(entries[0].startAt).toBe('2026-01-01T12:00:00Z');
        expect(entries[0].durationMs).toBe(0);
        expect(entries[1].durationMs).toBe(60 * 60 * 1000);
        expect(entries[2].durationMs).toBe(2 * 60 * 60 * 1000);
    });

    it('ends an older segment at the newer segment start when both contain multiple observations', () => {
        const entries = normalizeDlcxHistory([
            { at: '2026-01-01T12:00:00Z', world_id: 'wrld_new' },
            { at: '2026-01-01T11:00:00Z', world_id: 'wrld_new' },
            { at: '2026-01-01T10:30:00Z', world_id: 'wrld_old' },
            { at: '2026-01-01T10:00:00Z', world_id: 'wrld_old' }
        ]);

        expect(entries).toHaveLength(2);
        expect(entries[0]).toMatchObject({
            startAt: '2026-01-01T11:00:00Z',
            endAt: '2026-01-01T12:00:00Z',
            durationMs: 60 * 60 * 1000
        });
        expect(entries[1]).toMatchObject({
            startAt: '2026-01-01T10:00:00Z',
            endAt: '2026-01-01T11:00:00Z',
            durationMs: 60 * 60 * 1000
        });
        expect(Date.parse(entries[1].endAt)).toBe(Date.parse(entries[0].startAt));
    });

    it('returns an empty list for absent or malformed payloads', () => {
        expect(normalizeDlcxHistory(null)).toEqual([]);
        expect(normalizeDlcxHistory({})).toEqual([]);
        expect(normalizeDlcxHistory({ history: null })).toEqual([]);
    });
});
