import { toast } from 'vue-sonner';

import { AppDebug } from '../services/appConfig';
import { migrateMemos } from './memoCoordinator';
import { syncFriendSearchIndex } from './searchIndexCoordinator';
import { reconnectWebSocket } from '../services/websocket';
import { useAuthStore } from '../stores/auth';
import { useFriendStore } from '../stores/friend';
import { useUpdateLoopStore } from '../stores/updateLoop';
import { useUserStore } from '../stores/user';
import { getCurrentUser } from './userCoordinator';
import { watchState } from '../services/watchState';

import configRepository from '../services/config';

/**
 * Runs friend list refresh orchestration.
 */
export async function runRefreshFriendsListFlow() {
    const updateLoopStore = useUpdateLoopStore();
    const friendStore = useFriendStore();

    // If we just got user less then 2 min before code call, don't call it again
    if (updateLoopStore.nextCurrentUserRefresh < 300) {
        await getCurrentUser();
    }
    await friendStore.refreshFriends();
    // Fallback: refreshFriends() success path may not set this when the
    // initial flow (runInitFriendsListFlow) failed earlier, leaving the
    // websocket and other isFriendsLoaded-gated features disabled.
    if (!watchState.isFriendsLoaded) {
        watchState.isFriendsLoaded = true;
    }
    reconnectWebSocket();
}

/**
 * Runs full friend list initialization orchestration.
 *
 * @param t
 */
export async function runInitFriendsListFlow(t) {
    const userStore = useUserStore();
    const friendStore = useFriendStore();
    const authStore = useAuthStore();
    const updateLoopStore = useUpdateLoopStore();

    const userId = userStore.currentUser.id;
    friendStore.setIsRefreshFriendsLoading(true);
    watchState.isFriendsLoaded = false;
    friendStore.resetFriendLog();

    try {
        const currentUser = userStore.currentUser;
        if (await configRepository.getBool(`friendLogInit_${userId}`)) {
            await friendStore.getFriendLog(currentUser);
        } else {
            await friendStore.initFriendLog(currentUser);
        }
    } catch (err) {
        if (!AppDebug.dontLogMeOut) {
            toast.error(t('message.friend.load_failed'));
            authStore.handleLogoutEvent();
            throw err;
        }
        // Short-term auto retry: schedule a near-term friends refresh instead
        // of waiting for the default 1 hour loop, otherwise changes made while
        // VRCX was closed stay invisible until the user manually refreshes.
        toast.error(t('message.friend.load_failed_retry'));
        updateLoopStore.setNextFriendsRefresh(60);
    }

    // bulk sync friends to search index after initial load
    for (const ctx of friendStore.friends.values()) {
        syncFriendSearchIndex(ctx);
    }

    friendStore.tryApplyFriendOrder(); // once again
    friendStore.getAllUserStats(); // joinCount, lastSeen, timeSpent

    // remove old data from json file and migrate to SQLite (July 2021)
    if (await VRCXStorage.Get(`${userId}_friendLogUpdatedAt`)) {
        VRCXStorage.Remove(`${userId}_feedTable`);
        migrateMemos();
        friendStore.migrateFriendLog(userId);
    }
}
