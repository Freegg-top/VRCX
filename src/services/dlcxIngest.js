// DLCX 客户端众包实时名单上报 (方案 D / M2).
// 直接读取 VRCX 已维护的实例快照; 所有失败均静默降级, 不影响游戏日志主流程.

import { watch } from 'vue';
import * as workerTimers from 'worker-timers';

import webApiService from './webapi';
import { watchState } from './watchState';
import { DLCX_API_BASE } from '../shared/constants/dlcx';
import { useLocationStore } from '../stores/location';
import { useDLCXSettingsStore } from '../stores/settings/dlcx';
import { useUserStore } from '../stores/user';

export const INGEST_POLL_INTERVAL_MS = 60 * 1000;
export const INGEST_HEARTBEAT_MS = 5 * 60 * 1000;
export const INGEST_RETRY_BASE_MS = 30 * 1000;
export const INGEST_RETRY_MAX_MS = 120 * 1000;
const CLIENT_VERSION = 'vrcx-dlc/2026.11.24';
const USR_ID_REGEX = /^usr_[a-z0-9-]+$/i;

let trackedLocation = '';
let lastSuccessfulSnapshotKey = '';
let lastSuccessfulReportAt = 0;
let pollTimer = null;
let retryTimer = null;
let retryAttempt = 0;
let activeRequestId = 0;
let nextRequestId = 0;
let queuedReport = false;
let queuedImmediateReport = false;
let queuedForcedReport = false;
let initialized = false;
let settingsReady = false;
let authStopped = false;
let authWarningShown = false;
let unwatchFns = [];

let discoveryTrackedLocation = '';
let lastSuccessfulWorldId = '';
let lastSuccessfulDiscoveryAt = 0;
let discoveryPollTimer = null;
let activeDiscoveryRequestId = 0;
let nextDiscoveryRequestId = 0;
let queuedDiscoveryReport = false;
let queuedImmediateDiscoveryReport = false;
let queuedForcedDiscoveryReport = false;
let discoveryAuthStopped = false;

const WORLD_ID_REGEX = /^wrld_[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * 仅允许 VRChat 实例 location, 并在客户端预过滤所有私密实例标记.
 *
 * @param {unknown} location
 * @returns {boolean}
 */
export function isPublicInstanceLocation(location) {
    const value = String(location || '').trim();
    if (!/^wrld_[^:]+:.+$/i.test(value)) {
        return false;
    }
    const lower = value.toLowerCase();
    return !lower.includes('~private') && !lower.includes('~friends') && !lower.includes('~hidden');
}

/**
 * 匿名世界发现只保留 location 冒号前且严格符合 wrld_UUID 的世界 ID.
 * 实例类型、实例 ID、region、用户 ID 等后缀绝不会进入 payload.
 *
 * @param {unknown} location
 * @returns {{ worlds: string[] } | null}
 */
export function buildWorldDiscoveryPayload(location) {
    const worldId = String(location || '')
        .split(':', 1)[0]
        .trim();
    return WORLD_ID_REGEX.test(worldId) ? { worlds: [worldId] } : null;
}

/**
 * @param {unknown} userId
 * @returns {string}
 */
function validUserId(userId) {
    const value = String(userId || '').trim();
    return USR_ID_REGEX.test(value) ? value : '';
}

/**
 * 读取 VRCX 当前实例快照. roster 只取 playerList 内真正在房的玩家,
 * 登录账号不在 playerList 时不会被补入; 自己的条目用 currentUser 校正名字与 ID.
 * 显示名是去重键.
 *
 * @returns {{ location: string; users: { name: string; id?: string }[] } | null}
 */
export function buildSnapshot() {
    try {
        const locationStore = useLocationStore();
        const userStore = useUserStore();
        const lastLocation = locationStore.lastLocation;
        const selfName = String(userStore.currentUser?.displayName || '').trim();
        const selfId = validUserId(userStore.currentUser?.id);
        /** @type {{ name: string; id?: string }[]} */
        const users = [];
        const names = new Set();
        for (const [mapUserId, player] of lastLocation.playerList || new Map()) {
            let name = String(player?.displayName || '').trim();
            let id = validUserId(player?.userId || mapUserId);
            // 自己的条目: 名字以 currentUser 为准; playerList 缺 ID (名字映射失败)
            // 时用 currentUser ID 补齐. 登录账号不在 playerList 时不写入.
            if (selfId && (id === selfId || (!id && selfName && name === selfName))) {
                id = selfId;
                name = selfName || name;
            }
            if (!name || names.has(name)) {
                continue;
            }
            users.push(id ? { name, id } : { name });
            names.add(name);
        }
        return {
            location: String(lastLocation.location || '').trim(),
            users
        };
    } catch {
        return null;
    }
}

/**
 * 构建契约 payload. reporter 固定为 VRCX 登录账号 (允许不在 roster 内, 服务端兜底);
 * roster 仅来自快照, 同名项合并, 无有效 usr_ ID 时仅报名字.
 *
 * @param {{
 *     location: string;
 *     users: { name: string; id?: string }[];
 *     self: { id?: string };
 *     clientTs?: number;
 * }} input
 * @returns {{
 *     reporter: string;
 *     location: string;
 *     n_users: number;
 *     users: ({ name: string; id: string } | string)[];
 *     client_ts: number;
 *     client: string;
 * } | null}
 */
export function buildIngestPayload({ location, users: snapshotUsers, self, clientTs = Date.now() }) {
    const reporter = validUserId(self?.id);
    if (!reporter || !location) {
        return null;
    }

    /** @type {({ name: string; id: string } | string)[]} */
    const users = [];
    const names = new Set();
    for (const entry of snapshotUsers) {
        const name = String(entry?.name || '').trim();
        if (!name || names.has(name)) {
            continue;
        }
        const id = validUserId(entry?.id);
        users.push(id ? { name, id } : name);
        names.add(name);
    }
    return {
        reporter,
        location,
        n_users: users.length,
        users,
        client_ts: clientTs,
        client: CLIENT_VERSION
    };
}

/**
 * 快照对比键: location + 按 id/name 排序的名单, 与 Map 插入顺序无关.
 *
 * @param {{ location: string; users: { name: string; id?: string }[] }} snapshot
 * @returns {string}
 */
function getSnapshotKey(snapshot) {
    const users = snapshot.users.map((entry) => [validUserId(entry.id), entry.name]);
    users.sort((left, right) => {
        const idOrder = left[0].localeCompare(right[0]);
        return idOrder || left[1].localeCompare(right[1]);
    });
    return JSON.stringify([snapshot.location, users]);
}

/**
 * 网络失败退避: 30s → 60s → 120s 封顶, 附加最多 20% 随机抖动.
 *
 * @param {number} attempt 已连续失败次数 (从 1 开始)
 * @param {number} [random]
 * @returns {number}
 */
export function getIngestRetryDelay(attempt, random = Math.random()) {
    const exponent = Math.max(0, Math.min(2, attempt - 1));
    const base = Math.min(INGEST_RETRY_MAX_MS, INGEST_RETRY_BASE_MS * 2 ** exponent);
    return base + Math.floor(base * 0.2 * Math.max(0, Math.min(1, random)));
}

function clearRetry() {
    if (retryTimer !== null) {
        workerTimers.clearTimeout(retryTimer);
        retryTimer = null;
    }
}

function stopPolling() {
    if (pollTimer !== null) {
        workerTimers.clearInterval(pollTimer);
        pollTimer = null;
    }
}

/**
 * 登出或关闭开关时撤销比较状态、定时器及在飞请求的结果处理.
 */
function clearIngestState() {
    trackedLocation = '';
    lastSuccessfulSnapshotKey = '';
    lastSuccessfulReportAt = 0;
    clearRetry();
    stopPolling();
    retryAttempt = 0;
    activeRequestId = 0;
    queuedReport = false;
    queuedImmediateReport = false;
    queuedForcedReport = false;
}

function stopDiscoveryPolling() {
    if (discoveryPollTimer !== null) {
        workerTimers.clearInterval(discoveryPollTimer);
        discoveryPollTimer = null;
    }
}

/**
 * 世界发现使用独立清理状态; 关闭开关/登出后在飞响应不能再更新状态或触发后续请求.
 */
function clearDiscoveryState() {
    discoveryTrackedLocation = '';
    lastSuccessfulWorldId = '';
    lastSuccessfulDiscoveryAt = 0;
    stopDiscoveryPolling();
    activeDiscoveryRequestId = 0;
    queuedDiscoveryReport = false;
    queuedImmediateDiscoveryReport = false;
    queuedForcedDiscoveryReport = false;
}

/**
 * @returns {boolean}
 */
function canReport() {
    try {
        const settings = useDLCXSettingsStore();
        return Boolean(
            settingsReady &&
            initialized &&
            watchState.isLoggedIn &&
            settings.ingestEnabled &&
            String(settings.licenseKey || '').trim() &&
            !authStopped
        );
    } catch {
        return false;
    }
}

/**
 * @returns {boolean}
 */
function canDiscoverWorlds() {
    try {
        const settings = useDLCXSettingsStore();
        return Boolean(
            settingsReady &&
            initialized &&
            watchState.isLoggedIn &&
            settings.discoveryEnabled &&
            String(settings.licenseKey || '').trim() &&
            !discoveryAuthStopped
        );
    } catch {
        return false;
    }
}

/**
 * @returns {{ payload: NonNullable<ReturnType<typeof buildIngestPayload>>; snapshotKey: string } | null}
 */
function buildCurrentReport() {
    try {
        const snapshot = buildSnapshot();
        if (!snapshot || !isPublicInstanceLocation(snapshot.location) || !snapshot.users.length) {
            return null;
        }
        const payload = buildIngestPayload({
            location: snapshot.location,
            users: snapshot.users,
            self: useUserStore().currentUser || {}
        });
        return payload ? { payload, snapshotKey: getSnapshotKey(snapshot) } : null;
    } catch {
        return null;
    }
}

function scheduleBackoff() {
    clearRetry();
    if (!canReport()) {
        return;
    }
    retryAttempt += 1;
    retryTimer = workerTimers.setTimeout(() => {
        retryTimer = null;
        void requestReport(false, false).catch(() => {});
    }, getIngestRetryDelay(retryAttempt));
}

/**
 * 发送当前快照. 轮询仅在快照较上次成功上报变化或心跳到期时发送;
 * immediate 用于换房/显式开启, 可绕过退避并强制发送.
 *
 * @param {boolean} immediate
 * @param {boolean} force
 * @returns {Promise<void>}
 */
async function requestReport(immediate, force) {
    if (!canReport()) {
        return;
    }
    if (activeRequestId) {
        queuedReport = true;
        queuedImmediateReport ||= immediate;
        queuedForcedReport ||= force || immediate;
        return;
    }
    if (retryTimer !== null && !immediate) {
        return;
    }
    if (immediate) {
        clearRetry();
    }

    const report = buildCurrentReport();
    if (!report) {
        return;
    }
    const heartbeatDue = Date.now() - lastSuccessfulReportAt >= INGEST_HEARTBEAT_MS;
    if (!immediate && !force && !heartbeatDue && report.snapshotKey === lastSuccessfulSnapshotKey) {
        return;
    }

    const settings = useDLCXSettingsStore();
    const license = String(settings.licenseKey || '').trim();
    const apiBase = String(settings.apiBase || DLCX_API_BASE)
        .trim()
        .replace(/\/+$/, '');
    const requestId = ++nextRequestId;
    activeRequestId = requestId;
    let flushQueued = false;

    try {
        // C# WebApi.Execute 支持 method/headers/body; keepalive 字段会被忽略,
        // 代理请求本身由此处 await, 不依赖浏览器页面生命周期.
        /** @type {import('@/types/vrcx').WebApiOptions & { keepalive: boolean }} */
        const request = {
            url: `${apiBase || DLCX_API_BASE}/v1/ingest/instance`,
            method: 'POST',
            headers: {
                Authorization: `Bearer ${license}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(report.payload),
            keepalive: true
        };
        const response = await webApiService.execute(request);
        if (activeRequestId !== requestId) {
            return;
        }
        if (response.status === 202) {
            retryAttempt = 0;
            lastSuccessfulSnapshotKey = report.snapshotKey;
            lastSuccessfulReportAt = Date.now();
            authStopped = false;
            authWarningShown = false;
            flushQueued = true;
        } else if (response.status === 401 || response.status === 403) {
            authStopped = true;
            clearRetry();
            stopPolling();
            if (!authWarningShown) {
                authWarningShown = true;
                console.debug('[dlcx] ingest stopped: license rejected');
            }
        } else if (response.status >= 500) {
            scheduleBackoff();
        }
        // 400/429 等响应不重试本周期; 后续轮询仍可触发.
    } catch {
        if (activeRequestId === requestId) {
            scheduleBackoff();
        }
    } finally {
        if (activeRequestId === requestId) {
            activeRequestId = 0;
            const shouldFlush = flushQueued && queuedReport;
            const queuedImmediate = queuedImmediateReport;
            const queuedForce = queuedForcedReport;
            queuedReport = false;
            queuedImmediateReport = false;
            queuedForcedReport = false;
            if (shouldFlush) {
                void requestReport(queuedImmediate, queuedForce).catch(() => {});
            }
        }
    }
}

function reportNow() {
    try {
        void requestReport(true, true).catch(() => {});
    } catch {
        // 同步异常也不能泄漏到游戏日志处理链.
    }
}

function startPolling() {
    if (pollTimer !== null || !canReport()) {
        return;
    }
    // Web Worker 定时器避免 VR 中 CefSharp 隐藏页面后定时器被节流.
    pollTimer = workerTimers.setInterval(() => {
        void requestReport(false, false).catch(() => {});
    }, INGEST_POLL_INTERVAL_MS);
}

function reportNowIfReady() {
    if (canReport()) {
        startPolling();
        reportNow();
    }
}

/**
 * 世界发现与 roster 上报完全分离: 不读取玩家名单, 不发送 location 原串.
 * immediate 用于开启与换房; 轮询仅在世界变化或 5 分钟心跳到期时发送.
 *
 * @param {boolean} immediate
 * @param {boolean} force
 * @returns {Promise<void>}
 */
async function requestWorldDiscovery(immediate, force) {
    if (!canDiscoverWorlds()) {
        return;
    }
    if (activeDiscoveryRequestId) {
        queuedDiscoveryReport = true;
        queuedImmediateDiscoveryReport ||= immediate;
        queuedForcedDiscoveryReport ||= force || immediate;
        return;
    }

    let payload;
    try {
        payload = buildWorldDiscoveryPayload(useLocationStore().lastLocation?.location);
    } catch {
        return;
    }
    if (!payload) {
        return;
    }
    const worldId = payload.worlds[0];
    const heartbeatDue = Date.now() - lastSuccessfulDiscoveryAt >= INGEST_HEARTBEAT_MS;
    if (!immediate && !force && !heartbeatDue && worldId === lastSuccessfulWorldId) {
        return;
    }

    const settings = useDLCXSettingsStore();
    const license = String(settings.licenseKey || '').trim();
    const apiBase = String(settings.apiBase || DLCX_API_BASE)
        .trim()
        .replace(/\/+$/, '');
    const requestId = ++nextDiscoveryRequestId;
    activeDiscoveryRequestId = requestId;

    try {
        /** @type {import('@/types/vrcx').WebApiOptions & { keepalive: boolean }} */
        const request = {
            url: `${apiBase || DLCX_API_BASE}/v1/ingest/world`,
            method: 'POST',
            headers: {
                Authorization: `Bearer ${license}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload),
            keepalive: true
        };
        const response = await webApiService.execute(request);
        if (activeDiscoveryRequestId !== requestId) {
            return;
        }
        if (response.status === 202) {
            lastSuccessfulWorldId = worldId;
            lastSuccessfulDiscoveryAt = Date.now();
            discoveryAuthStopped = false;
        } else if (response.status === 401 || response.status === 403) {
            // ingest scope 鉴权失败时停止本周期; 静默等待 license/apiBase 变化.
            discoveryAuthStopped = true;
            stopDiscoveryPolling();
        }
        // 其他失败不额外重试, 后续 60s 轮询可自然再试.
    } catch {
        // 网络失败静默降级, 不影响游戏日志处理.
    } finally {
        if (activeDiscoveryRequestId === requestId) {
            activeDiscoveryRequestId = 0;
            const shouldFlush = queuedDiscoveryReport;
            const queuedImmediate = queuedImmediateDiscoveryReport;
            const queuedForce = queuedForcedDiscoveryReport;
            queuedDiscoveryReport = false;
            queuedImmediateDiscoveryReport = false;
            queuedForcedDiscoveryReport = false;
            if (shouldFlush) {
                void requestWorldDiscovery(queuedImmediate, queuedForce).catch(() => {});
            }
        }
    }
}

function reportWorldDiscoveryNow() {
    try {
        void requestWorldDiscovery(true, true).catch(() => {});
    } catch {
        // 同步异常也不能泄漏到游戏日志处理链.
    }
}

function startDiscoveryPolling() {
    if (discoveryPollTimer !== null || !canDiscoverWorlds()) {
        return;
    }
    discoveryPollTimer = workerTimers.setInterval(() => {
        void requestWorldDiscovery(false, false).catch(() => {});
    }, INGEST_POLL_INTERVAL_MS);
}

function reportWorldDiscoveryNowIfReady() {
    if (canDiscoverWorlds()) {
        startDiscoveryPolling();
        reportWorldDiscoveryNow();
    }
}

/**
 * 游戏日志协调器在原有 entry 落库后调用. join/left 已由 playerList 快照覆盖,
 * 因而无需额外维护 roster 或 dirty 标记; 下一次 60s 轮询自然发现变化.
 *
 * @param {{ type?: string; location?: string; displayName?: string; userId?: string }} gameLog
 * @param {string} lastLocation
 */
export function notifyIngestGameLog(gameLog, lastLocation) {
    try {
        if (!gameLog || !watchState.isLoggedIn || gameLog.type !== 'location') {
            return;
        }
        const location = String(gameLog.location || lastLocation || '').trim();
        if (location === trackedLocation && location === discoveryTrackedLocation) {
            return;
        }
        if (location !== trackedLocation) {
            trackedLocation = location;
            clearRetry();
            retryAttempt = 0;
            queuedReport = false;
            queuedImmediateReport = false;
            queuedForcedReport = false;
            reportNowIfReady();
        }
        if (location !== discoveryTrackedLocation) {
            discoveryTrackedLocation = location;
            queuedDiscoveryReport = false;
            queuedImmediateDiscoveryReport = false;
            queuedForcedDiscoveryReport = false;
            reportWorldDiscoveryNowIfReady();
        }
    } catch {
        // 上报模块任何异常都不得影响主功能.
    }
}

/**
 * App onMounted 初始化, 幂等. 开关关闭或登出立即清理; 换 license/apiBase 后解除鉴权停止态.
 */
export function initDLCXIngest() {
    if (initialized) {
        return;
    }
    initialized = true;
    const settings = useDLCXSettingsStore();

    unwatchFns.push(
        watch(
            () => settings.ingestEnabled,
            (enabled) => {
                if (!enabled) {
                    clearIngestState();
                    return;
                }
                if (settingsReady) {
                    reportNowIfReady();
                }
            }
        ),
        watch(
            () => settings.discoveryEnabled,
            (enabled) => {
                if (!enabled) {
                    clearDiscoveryState();
                    return;
                }
                if (settingsReady) {
                    reportWorldDiscoveryNowIfReady();
                }
            }
        ),
        watch(
            () => [settings.licenseKey, settings.apiBase],
            () => {
                authStopped = false;
                authWarningShown = false;
                retryAttempt = 0;
                clearRetry();
                discoveryAuthStopped = false;
                // 作废旧凭证的在飞请求, 防止迟到的 401/403 阻塞新配置.
                activeDiscoveryRequestId = 0;
                queuedDiscoveryReport = false;
                queuedImmediateDiscoveryReport = false;
                queuedForcedDiscoveryReport = false;
                if (settingsReady) {
                    reportNowIfReady();
                    reportWorldDiscoveryNowIfReady();
                }
            }
        ),
        watch(
            () => watchState.isLoggedIn,
            (loggedIn) => {
                if (!loggedIn) {
                    clearIngestState();
                    clearDiscoveryState();
                } else if (settingsReady) {
                    startPolling();
                    startDiscoveryPolling();
                }
            }
        )
    );

    const ready = settings.ensureDLCXSettingsReady?.() || Promise.resolve();
    void Promise.resolve(ready)
        .then(() => {
            if (!initialized) {
                return;
            }
            settingsReady = true;
            reportNowIfReady();
            reportWorldDiscoveryNowIfReady();
        })
        .catch(() => {
            // 配置不可用时保持关闭, 不影响主流程.
        });
}

/**
 * 测试隔离: 清理全部状态及 watch, 允许重新初始化.
 */
export function resetDLCXIngestForTests() {
    clearIngestState();
    clearDiscoveryState();
    for (const unwatch of unwatchFns) {
        unwatch();
    }
    unwatchFns = [];
    initialized = false;
    settingsReady = false;
    authStopped = false;
    authWarningShown = false;
    discoveryAuthStopped = false;
    nextRequestId = 0;
    nextDiscoveryRequestId = 0;
}
