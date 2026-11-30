/**
 * Build continuous friend numbers while preserving official-number order.
 * Invalid, zero, and duplicate official numbers use the original user id as a
 * deterministic tie-break. Friend log dates do not affect the result.
 *
 * @param {Iterable<object>} friends Friend contexts or user references.
 * @param {Map<string, string>} _addedAt Retained for API compatibility; ignored.
 * @returns {Map<string, number>} Remapped friend number by user id.
 */
export function createRemappedFriendNumbers(friends, _addedAt) {
    const rows = [];
    for (const friend of friends) {
        const id = friend?.id ?? friend?.ref?.id;
        if (!id) {
            continue;
        }
        const ref = friend.ref ?? friend;
        const officialNumber = Number(ref?.$friendNumber);
        rows.push({
            id,
            friendNumber: Number.isFinite(officialNumber) && officialNumber > 0 ? officialNumber : 0
        });
    }

    rows.sort((a, b) => {
        if (a.friendNumber !== b.friendNumber) {
            return a.friendNumber - b.friendNumber;
        }
        return a.id.localeCompare(b.id);
    });

    return new Map(rows.map((row, index) => [row.id, index + 1]));
}
