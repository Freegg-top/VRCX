/**
 * Build chronological friend numbers without changing the official numbers.
 * Friends with a valid Friend log date come first (oldest to newest); friends
 * without one follow in official-number order.
 *
 * @param {Iterable<object>} friends Friend contexts or user references.
 * @param {Map<string, string>} addedAt Earliest Friend log date by user id.
 * @returns {Map<string, number>} Chronological friend number by user id.
 */
export function createRemappedFriendNumbers(friends, addedAt) {
    const rows = [];
    for (const friend of friends) {
        const id = friend?.id ?? friend?.ref?.id;
        if (!id) {
            continue;
        }
        const ref = friend.ref ?? friend;
        const timestamp = Date.parse(addedAt.get(id));
        rows.push({
            id,
            timestamp,
            friendNumber: Number(ref?.$friendNumber) || 0
        });
    }

    rows.sort((a, b) => {
        const aHasDate = Number.isFinite(a.timestamp);
        const bHasDate = Number.isFinite(b.timestamp);
        if (aHasDate !== bHasDate) {
            return aHasDate ? -1 : 1;
        }
        if (aHasDate && a.timestamp !== b.timestamp) {
            return a.timestamp - b.timestamp;
        }
        if (a.friendNumber !== b.friendNumber) {
            return a.friendNumber - b.friendNumber;
        }
        return a.id.localeCompare(b.id);
    });

    return new Map(rows.map((row, index) => [row.id, index + 1]));
}
