/**
 * Normalize observation rows returned by both the lookup worker and history API.
 * Invalid timestamps are discarded, rows are sorted newest first, and adjacent
 * observations in the same world are represented as one timeline segment.
 *
 * @param {{ history?: object[] } | object[] | null | undefined} payload
 * @returns {Array<{
 *     key: string;
 *     at: string;
 *     startAt: string;
 *     endAt: string;
 *     location: string;
 *     worldId: string;
 *     worldName: string;
 *     worldKey: string;
 *     durationMs: number;
 *     observations: object[];
 * }>}
 */
export function normalizeDlcxHistory(payload) {
    const rows = Array.isArray(payload) ? payload : payload?.history;
    if (!Array.isArray(rows)) {
        return [];
    }

    const entries = rows
        .map((entry, index) => {
            const at = String(entry?.at || entry?.detected_at || '');
            if (!Number.isFinite(Date.parse(at))) {
                return null;
            }
            const location = String(entry?.location || '');
            const world = entry?.world;
            const worldId = String(
                entry?.world_id ||
                    entry?.worldId ||
                    (typeof world === 'object' ? world?.id : world) ||
                    location.split(':')[0] ||
                    ''
            );
            const worldName = String(
                entry?.world_name || entry?.worldName || (typeof world === 'object' ? world?.name : '') || ''
            );
            return {
                key: `${at}-${location || worldId}-${index}`,
                at,
                location,
                worldId,
                worldName,
                rawEntry: entry
            };
        })
        .filter(Boolean)
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

    const segments = [];
    for (const entry of entries) {
        const worldKey = entry.worldId || entry.location;
        const previous = segments[segments.length - 1];
        if (previous && worldKey && previous.worldKey === worldKey) {
            previous.startAt = entry.at;
            previous.worldName = previous.worldName || entry.worldName;
            previous.observations.push(entry.rawEntry);
            continue;
        }
        segments.push({
            ...entry,
            worldKey,
            startAt: entry.at,
            endAt: entry.at,
            durationMs: 0,
            observations: [entry.rawEntry]
        });
    }

    for (const [index, segment] of segments.entries()) {
        const newer = segments[index - 1];
        segment.endAt = newer ? newer.startAt : segment.at;
        const durationMs = Date.parse(segment.endAt) - Date.parse(segment.startAt);
        segment.durationMs = Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0;
    }
    return segments;
}
