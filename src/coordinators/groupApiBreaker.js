import { toast } from 'vue-sonner';
import { i18n } from '../plugins/i18n';

// 群组接口 429 熔断: 任一群组后台流程遇 429, 全部群组后台任务统一暂停
// (指数退避: 60s 起, 每次连续 429 翻倍, 上限 15 分钟; 任一请求成功即重置)
const BASE_COOLDOWN_MS = 60000;
const MAX_COOLDOWN_MS = 900000;
const MAX_COOLDOWN_LEVEL = 4;

let cooldownUntil = 0;
let level = 0;

function getRetryAfterMs(err) {
    const headers = err?.response?.headers || err?.headers;
    let retryAfter;
    if (typeof headers?.get === 'function') {
        retryAfter = headers.get('Retry-After');
    } else if (headers && typeof headers === 'object') {
        const key = Object.keys(headers).find((name) => name.toLowerCase() === 'retry-after');
        retryAfter = key ? headers[key] : undefined;
    }
    if (retryAfter == null || retryAfter === '') {
        return null;
    }
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) {
        return Math.max(0, seconds * 1000);
    }
    const date = Date.parse(retryAfter);
    return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null;
}

/**
 * @returns {boolean}
 */
export function isGroupApiCoolingDown() {
    return Date.now() < cooldownUntil;
}

export function markGroupApi429(err) {
    const wasCoolingDown = isGroupApiCoolingDown();
    level = wasCoolingDown ? Math.min(level + 1, MAX_COOLDOWN_LEVEL) : 0;
    const backoffMs = Math.min(BASE_COOLDOWN_MS * 2 ** level, MAX_COOLDOWN_MS);
    const retryAfterMs = getRetryAfterMs(err);
    const cooldownMs = retryAfterMs === null ? backoffMs : Math.max(backoffMs, retryAfterMs);
    cooldownUntil = Date.now() + cooldownMs;
    if (!wasCoolingDown) {
        toast.warning(i18n.global.t('message.group_api.rate_limited'));
    }
}

export function markGroupApiSuccess() {
    level = 0;
    cooldownUntil = 0;
}
