import { getUserHistory, getIsolatedUsers } from './dlcxApi';

const CLOUD_OBSERVATION_TTL_MS = 5 * 60 * 1000;
const CLOUD_OBSERVATION_CACHE_LIMIT = 50;
const ISOLATED_LIST_TTL_MS = 5 * 60 * 1000;
const AVAILABLE_LICENSE_STATUSES = new Set(['ok', 'unknown', 'checking']);

/** @type {Map<string, { summary: CloudObservationSummary | null; fetchedAt: number }>} */
const observationCache = new Map();
/** @type {Map<string, Promise<CloudObservationSummary | null>>} */
const pendingObservations = new Map();

/**
 * @typedef {{ firstSeen: string; lastSeen: string; count?: number; lastLocation?: string; lastWorldId?: string }} CloudObservationSummary
 */

// 隔离区名单缓存: fetchedAt 为 0 表示从未加载, list 为 null 表示请求失败.
// 请求失败视为「名单不可知」: fail-closed, 云端观测数据一律不展示.
/** @type {{ ids: Set<string> | null; fetchedAt: number } | null} */
let isolatedListCache = null;
/** @type {Promise<Set<string> | null> | null} */
let isolatedListPending = null;
let isolatedListGeneration = 0;

/**
 * 拉取管理员隔离名单并缓存 5 分钟. 无授权/网络失败返回 null,
 * 调用方必须把 null 当作「名单不可知」而非「名单为空」处理.
 *
 * @returns {Promise<Set<string> | null>} 隔离 user_id 集合, 不可用时为 null
 */
export function getIsolatedUserIds() {
    if (isolatedListCache && Date.now() - isolatedListCache.fetchedAt < ISOLATED_LIST_TTL_MS) {
        return Promise.resolve(isolatedListCache.ids);
    }
    if (isolatedListPending) {
        return isolatedListPending;
    }
    const generation = isolatedListGeneration;
    const request = getIsolatedUsers()
        .then((payload) => {
            const ids = new Set(
                (Array.isArray(payload?.user_ids) ? payload.user_ids : [])
                    .map((id) =>
                        String(id || '')
                            .trim()
                            .toLowerCase()
                    )
                    .filter(Boolean)
            );
            if (generation === isolatedListGeneration) {
                isolatedListCache = { ids, fetchedAt: Date.now() };
            }
            return ids;
        })
        .catch(() => {
            // fail-closed: 失败不缓存, 下次调用重试; 期间调用方按不可知处理
            return null;
        })
        .finally(() => {
            if (isolatedListPending === request) {
                isolatedListPending = null;
            }
        });
    isolatedListPending = request;
    return isolatedListPending;
}

/**
 * 判断隔离名单是否可用且包含该用户.
 *
 * @param {string} userId
 * @param {Set<string> | null} isolatedIds Null 表示名单不可知 (视为不排除, 由调用方决定兜底)
 * @returns {boolean}
 */
export function isUserIsolated(userId, isolatedIds) {
    if (!isolatedIds || !userId) {
        return false;
    }
    return isolatedIds.has(String(userId).trim().toLowerCase());
}

/** 清除隔离名单缓存 (授权变更/登出时调用). */
export function clearIsolatedUserCache() {
    isolatedListGeneration++;
    isolatedListCache = null;
    isolatedListPending = null;
}

/**
 * Unknown/checking licenses are allowed to attempt a request. Empty keys and
 * known unusable/offline states keep every cloud-only UI element hidden.
 *
 * @param {{ licenseKey?: string; licenseStatus?: string }} settings
 * @returns {boolean}
 */
export function isDLCXLicenseAvailable(settings) {
    return (
        Boolean(String(settings?.licenseKey || '').trim()) && AVAILABLE_LICENSE_STATUSES.has(settings?.licenseStatus)
    );
}

/**
 * The historical snapshot has no staleness policy. Cloud is therefore the
 * third and final fallback, used only when both earlier sources are empty.
 *
 * @param {{
 *     officialSucceeded: boolean;
 *     historicalCount: number;
 *     licenseKey?: string;
 *     licenseStatus?: string;
 * }} options
 * @returns {boolean}
 */
export function shouldLoadCloudMutualFallback(options) {
    return !options.officialSucceeded && options.historicalCount === 0 && isDLCXLicenseAvailable(options);
}

/**
 * API contract: user.first_seen/last_seen are full-table aggregates and are
 * independent of the history limit. History timestamps are only fallbacks.
 *
 * @param {{ user?: object | null; history?: object[]; count?: number; total?: number } | null | undefined} payload
 * @returns {CloudObservationSummary | null}
 */
export function buildCloudObservationSummary(payload) {
    const history = (payload?.history || [])
        .filter((entry) => Number.isFinite(Date.parse(String(entry?.at || ''))))
        .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const historyTimes = history.map((entry) => String(entry.at));
    const latestHistory = history[history.length - 1];
    const firstSeen = String(payload?.user?.first_seen || historyTimes[0] || '');
    const lastSeen = String(payload?.user?.last_seen || historyTimes[historyTimes.length - 1] || '');
    if (!firstSeen && !lastSeen) {
        return null;
    }
    const lastLocation = String(latestHistory?.location || '');
    const lastWorldId = String(latestHistory?.world_id || '');
    const rawCount =
        payload?.user?.observation_count ?? payload?.user?.observationCount ?? payload?.count ?? payload?.total;
    const hasCount = rawCount !== undefined && rawCount !== null && rawCount !== '';
    const count = Number(rawCount);
    return {
        firstSeen,
        lastSeen,
        ...(hasCount && Number.isFinite(count) && count >= 0 ? { count } : {}),
        ...(lastLocation ? { lastLocation } : {}),
        ...(lastWorldId ? { lastWorldId } : {})
    };
}

/**
 * @param {{ isFriend?: boolean; ref?: { id?: string } }} player
 * @param {Map<string, { count?: number; lastSeen?: string }> | null | undefined} connections
 * @returns {{ count: number; lastSeen: string } | null}
 */
export function getCloudConnectionBadge(player, connections) {
    if (!connections || player?.isFriend) {
        return null;
    }
    const userId = String(player?.ref?.id || '');
    const connection = userId ? connections.get(userId) : null;
    if (!connection?.lastSeen) {
        return null;
    }
    const count = Number(connection.count);
    return {
        count: Number.isFinite(count) ? Math.max(0, count) : 0,
        lastSeen: String(connection.lastSeen)
    };
}

/**
 * Stamps cloud co-seen metadata on in-memory player refs. Passing null clears
 * old stamps so an unavailable cloud response cannot leave phantom badges.
 *
 * @param {{ isFriend?: boolean; ref?: object }[]} players
 * @param {Map<string, { count?: number; lastSeen?: string }> | null} connections
 * @returns {boolean} Whether any rendered row changed
 */
export function stampCloudConnectionsOnPlayers(players, connections) {
    let changed = false;
    for (const player of players) {
        const ref = player?.ref;
        if (!ref) {
            continue;
        }
        const badge = getCloudConnectionBadge(player, connections);
        const lastSeen = badge?.lastSeen || '';
        const count = badge?.count || 0;
        if (ref.$cloudLastSeen !== lastSeen || ref.$cloudCoSeenCount !== count) {
            ref.$cloudLastSeen = lastSeen;
            ref.$cloudCoSeenCount = count;
            changed = true;
        }
    }
    return changed;
}

/**
 * @param {string} userId
 * @param {CloudObservationSummary | null} summary
 */
function cacheObservation(userId, summary) {
    observationCache.delete(userId);
    observationCache.set(userId, { summary, fetchedAt: Date.now() });
    while (observationCache.size > CLOUD_OBSERVATION_CACHE_LIMIT) {
        const oldestKey = observationCache.keys().next().value;
        observationCache.delete(oldestKey);
    }
}

/**
 * Fetches one history entry and converts it to the compact user-card summary.
 * Successful empty responses are cached too; request failures are silent and
 * remain retryable on the next tab activation.
 *
 * @param {string} userId
 * @returns {Promise<CloudObservationSummary | null>}
 */
export function getCloudObservationSummary(userId) {
    const id = String(userId || '');
    if (!id) {
        return Promise.resolve(null);
    }
    // 先查隔离名单: 隔离玩家的历史缓存也必须在本次展示前失效.
    return getIsolatedUserIds().then((isolatedIds) => {
        if (isolatedIds === null || isUserIsolated(id, isolatedIds)) {
            observationCache.delete(id);
            return null;
        }
        const cached = observationCache.get(id);
        if (cached && Date.now() - cached.fetchedAt < CLOUD_OBSERVATION_TTL_MS) {
            observationCache.delete(id);
            observationCache.set(id, cached);
            return cached.summary;
        }
        observationCache.delete(id);
        const pending = pendingObservations.get(id);
        if (pending) {
            return pending;
        }
        const request = getUserHistory(id, 1)
            .then((payload) => {
                const summary = buildCloudObservationSummary(payload);
                cacheObservation(id, summary);
                return summary;
            })
            .catch(() => null);
        pendingObservations.set(id, request);
        request.finally(() => {
            if (pendingObservations.get(id) === request) {
                pendingObservations.delete(id);
            }
        });
        return request;
    });
}

/** Clears module state between explicit test scenarios. */
export function clearCloudObservationCache() {
    observationCache.clear();
    pendingObservations.clear();
    clearIsolatedUserCache();
}
