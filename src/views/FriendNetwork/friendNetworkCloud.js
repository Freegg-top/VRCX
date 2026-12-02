/**
 * @typedef {import('@/services/dlcxUserData').CloudConnection} CloudConnection
 */

/**
 * Adds cloud co-seen metadata to local met users. Cloud-only strangers are
 * deliberately not appended: they have no friend-analysis result, cannot be
 * queried, and must not inflate the local met-pool count.
 *
 * @param {object[]} localUsers
 * @param {Map<string, CloudConnection> | null} cloudConnections
 * @returns {object[]}
 */
export function mergeCloudIntoMetPool(localUsers, cloudConnections) {
    if (cloudConnections === null) {
        return localUsers;
    }
    return localUsers.map((user) => {
        const cloud = cloudConnections.get(user.userId);
        return cloud ? { ...user, cloud } : user;
    });
}

/**
 * Builds cloud-only prediction rows. An unavailable isolation list fails
 * closed; local rows and existing friends are never duplicated in the cloud
 * section. Higher co-seen counts are shown first.
 *
 * @param {Map<string, CloudConnection> | null | undefined} cloudConnections
 * @param {{
 *     isolatedIds?: Set<string> | null;
 *     knownFriendIds?: Set<string>;
 *     localRows?: object[];
 *     selectedFriendId?: string;
 * }} options
 * @returns {object[]}
 */
export function buildCloudPredictionRows(
    cloudConnections,
    { isolatedIds, knownFriendIds = new Set(), localRows = [], selectedFriendId = '' } = {}
) {
    if (!cloudConnections || !isolatedIds) {
        return [];
    }
    const normalizeId = (userId) => String(userId || '').trim().toLowerCase();
    const excludedIds = new Set([...knownFriendIds, ...localRows.map((row) => row.userId)].map(normalizeId));
    const selectedId = normalizeId(selectedFriendId);
    if (selectedId) {
        excludedIds.add(selectedId);
    }
    const seenIds = new Set();
    const rows = [];
    for (const [rawUserId, connection] of cloudConnections) {
        const userId = normalizeId(rawUserId);
        if (
            !userId ||
            seenIds.has(userId) ||
            excludedIds.has(userId) ||
            isolatedIds.has(userId) ||
            isolatedIds.has(rawUserId)
        ) {
            continue;
        }
        seenIds.add(userId);
        const count = Number(connection?.count);
        rows.push({
            userId,
            displayName: String(connection?.displayName || userId),
            avatarUrl: String(connection?.avatarUrl || ''),
            cloudPrediction: {
                count: Number.isFinite(count) ? Math.max(0, count) : 0,
                lastSeen: String(connection?.lastSeen || '')
            }
        });
    }
    return rows.sort(
        (a, b) =>
            b.cloudPrediction.count - a.cloudPrediction.count ||
            b.cloudPrediction.lastSeen.localeCompare(a.cloudPrediction.lastSeen)
    );
}
