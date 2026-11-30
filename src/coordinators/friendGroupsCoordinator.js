import { reactive } from 'vue';

import { useFriendStore } from '../stores/friend';
import { groupRequest } from '../api';
import { database } from '../services/database';
import { createRateLimiter } from '../shared/utils/throttle';
import { runGroupChangePoll } from './groupChangeCoordinator';
import { isGroupApiCoolingDown, markGroupApi429, markGroupApiSuccess } from './groupApiBreaker';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 模块级单例: 页面往返不丢数据, 群组成员数跨访问保留
export const friendGroups = reactive({
    // groupId -> { id, name, friends: [{userId, displayName}] }
    groupsById: new Map(),
    // groupId -> 群组总成员数 (后台逐个拉取, 跨页面保留)
    memberCounts: new Map()
});

const memberCountRateLimiter = createRateLimiter({
    limitPerInterval: 1,
    intervalMs: 1000
});
const memberCountQueued = new Set();

function isGroupApi429(err) {
    return err?.status === 429 || (err?.message || '').includes('429');
}

/**
 * 后台补齐群组总人数 (1群/秒), 已有/已排队的跳过。
 *
 * @param {{ id: string }[]} groups
 */
export function ensureMemberCounts(groups) {
    for (const group of groups) {
        if (friendGroups.memberCounts.has(group.id) || memberCountQueued.has(group.id)) {
            continue;
        }
        memberCountQueued.add(group.id);
        (async () => {
            // 冷却命中不再直接丢弃该群组, 而是原地等待冷却结束后继续补拉;
            // 设上限避免被其它流程反复续期导致死等 (超时放弃本轮, 群组未入
            // memberCounts, 下次渲染时 ensureMemberCounts 会重新入队)
            const waitDeadline = Date.now() + 20 * 60 * 1000;
            try {
                while (true) {
                    while (isGroupApiCoolingDown()) {
                        if (Date.now() >= waitDeadline) {
                            return;
                        }
                        await sleep(1000);
                    }
                    await memberCountRateLimiter.wait();
                    if (!isGroupApiCoolingDown()) {
                        break;
                    }
                    if (Date.now() >= waitDeadline) {
                        return;
                    }
                }
                const { json } = await groupRequest.getGroup({
                    groupId: group.id
                });
                if (json?.memberCount) {
                    friendGroups.memberCounts.set(group.id, json.memberCount);
                }
                markGroupApiSuccess();
            } catch (err) {
                // 隐藏群组等取不到人数, 静默跳过; 429 时暂停全部群组后台任务
                if (isGroupApi429(err)) {
                    markGroupApi429(err);
                }
            } finally {
                memberCountQueued.delete(group.id);
            }
        })();
    }
}

function ensureGroup(group) {
    let entry = friendGroups.groupsById.get(group.id);
    if (!entry) {
        entry = {
            id: group.id,
            name: group.name || group.id,
            friends: []
        };
        friendGroups.groupsById.set(group.id, entry);
    }
    if (!entry.name && group.name) {
        entry.name = group.name;
    }
    return entry;
}

/**
 * 从群组快照重建好友群组列表。
 *
 * @returns {Promise<void>}
 */
export async function loadFriendGroups() {
    const friendStore = useFriendStore();
    const friendNames = new Map();
    for (const ctx of friendStore.friends.values()) {
        if (ctx?.id) {
            friendNames.set(ctx.id, ctx.ref?.displayName || ctx.id);
        }
    }
    const snapshots = await database.getFriendGroupSnapshots();
    for (const entry of friendGroups.groupsById.values()) {
        entry.friends = [];
    }
    for (const [userId, snapshot] of snapshots) {
        const displayName = friendNames.get(userId);
        if (!displayName) {
            continue;
        }
        for (const group of snapshot.groups) {
            const entry = ensureGroup(group);
            if (entry.friends.some((p) => p.userId === userId)) {
                continue;
            }
            entry.friends.push({ userId, displayName });
        }
    }
}

/**
 * 刷新: 清空缓存, 重新加载快照, 并在后台触发一轮好友群组快照轮询
 * (完成后自动重载好友部分)。
 *
 * @returns {Promise<void>}
 */
export async function refreshFriendGroups() {
    friendGroups.groupsById.clear();
    runGroupChangePoll()
        .then(() => loadFriendGroups())
        .catch((e) => console.error('[friend-groups] refresh poll failed:', e));
    await loadFriendGroups();
}
