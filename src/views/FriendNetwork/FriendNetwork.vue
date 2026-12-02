<template>
    <div class="flex h-full flex-col gap-4 overflow-y-auto p-4">
        <div>
            <h1 class="text-lg font-semibold">
                {{ t('view.friend_network.header') }}
            </h1>
            <p class="text-muted-foreground text-sm">
                {{ t('view.friend_network.description') }}
            </p>
            <p class="text-muted-foreground max-w-3xl text-xs">
                {{ t('view.friend_network.cloud_predict_note') }}
            </p>
        </div>

        <div class="flex flex-col gap-3 rounded-lg border p-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="min-w-0">
                    <h2 class="text-sm font-semibold">
                        {{ t('view.friend_network.met_header') }}
                    </h2>
                    <p class="text-muted-foreground text-xs">
                        {{ t('view.friend_network.met_description') }}
                    </p>
                </div>
                <div class="flex items-center gap-2">
                    <Button :disabled="metLoading || !isFriendsLoaded" @click="loadMetUsers">
                        {{ metLoading ? t('view.friend_network.querying') : t('view.friend_network.met_load') }}
                    </Button>
                    <Button
                        variant="outline"
                        :disabled="metLoading || metAnalysis.running || !metLoaded"
                        @click="refreshMetUsers">
                        {{ t('view.friend_network.refresh') }}
                    </Button>
                </div>
            </div>
            <template v-if="metLoaded">
                <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span class="text-sm">
                        {{
                            t('view.friend_network.met_pool_count', {
                                count: metList.length
                            })
                        }}
                    </span>
                    <span v-if="metAnalysis.total > 0" class="text-muted-foreground text-xs">
                        {{
                            t('view.friend_network.met_analyzed', {
                                done: metAnalysis.done,
                                total: metAnalysis.total
                            })
                        }}
                    </span>
                </div>
                <div v-if="metList.length === 0" class="text-muted-foreground text-sm">
                    {{ t('view.friend_network.met_empty') }}
                </div>
            </template>
        </div>

        <div class="flex flex-col gap-3 rounded-lg border p-4">
            <VirtualCombobox
                v-model="selectedFriendId"
                :groups="friendPickerGroups"
                :placeholder="t('view.friend_network.search_friend')"
                :search-placeholder="t('view.friend_network.search_friend')"
                :clearable="true"
                :close-on-select="true"
                :deselect-on-reselect="true">
                <template #item="{ item, selected }">
                    <div class="flex w-full items-center p-1.5 text-[13px]">
                        <div class="relative mr-2.5 inline-block size-9 flex-none" :class="userStatusClass(item.user)">
                            <img
                                v-if="item.iconUrl"
                                class="size-full rounded-full object-cover"
                                :src="item.iconUrl"
                                loading="lazy" />
                            <div
                                v-else
                                class="bg-muted flex size-full items-center justify-center rounded-full text-xs">
                                {{ item.label?.charAt(0) }}
                            </div>
                        </div>
                        <div class="flex-1 overflow-hidden">
                            <span class="block truncate font-medium leading-[18px]" v-text="item.label"></span>
                        </div>
                        <CheckIcon :class="['ml-auto size-4', selected ? 'opacity-100' : 'opacity-0']" />
                    </div>
                </template>
                <template #empty>
                    {{ t('view.friend_network.no_matches') }}
                </template>
            </VirtualCombobox>

            <span v-if="!metLoaded" class="text-muted-foreground text-sm">
                {{ t('view.friend_network.met_need_pool') }}
            </span>
            <template v-else-if="selectedFriendId">
                <span class="text-sm">
                    {{
                        t('view.friend_network.metfof_summary', {
                            name: selectedFriendName,
                            total: queryResult.length
                        })
                    }}
                </span>
                <div v-if="pagedResult.length === 0" class="text-muted-foreground py-2 text-center text-sm">
                    {{ t('view.friend_network.metfof_empty') }}
                </div>
                <div v-else class="flex flex-col">
                    <Item
                        v-for="item in pagedResult"
                        :key="item.row.userId"
                        class="x-hover-list cursor-pointer rounded-none hover:bg-muted"
                        @click="openUserDialog(item.row.userId)">
                        <ItemMedia class="relative size-10">
                            <Avatar class="size-full">
                                <AvatarImage
                                    :src="
                                        item.row.cloudPrediction
                                            ? item.row.avatarUrl || userImage(item.display, true)
                                            : userImage(item.display, true)
                                    "
                                    loading="lazy" />
                                <AvatarFallback>
                                    <template v-if="item.row.cloudPrediction">
                                        {{ item.display.displayName?.charAt(0) || item.row.userId.charAt(0) }}
                                    </template>
                                    <User v-else class="text-muted-foreground size-5" />
                                </AvatarFallback>
                            </Avatar>
                            <IconFrame :icon-frame="item.display.iconFrame" />
                        </ItemMedia>
                        <ItemContent class="min-w-0">
                            <ItemTitle class="flex max-w-full items-center gap-1.5">
                                <span class="truncate">
                                    {{ item.display.displayName }}
                                </span>
                                <span
                                    v-if="randomUserColours"
                                    class="shrink-0 text-xs font-normal"
                                    :class="item.display.$trustClass">
                                    {{ item.display.$trustLevel }}
                                </span>
                                <span
                                    v-else
                                    class="shrink-0 text-xs font-normal"
                                    :style="{ color: item.display.$userColour }">
                                    {{ item.display.$trustLevel }}
                                </span>
                                <span
                                    v-for="language in item.display.$languages"
                                    :key="language.key"
                                    class="flags shrink-0"
                                    :class="languageClass(language.key)"
                                    :title="language.value" />
                                <Badge
                                    v-if="item.row.cloudPrediction"
                                    variant="outline"
                                    class="shrink-0 gap-1 border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                                    <Sparkles class="size-3" />
                                    {{ t('view.friend_network.cloud_predict_badge') }}
                                </Badge>
                                <Badge
                                    v-else-if="item.row.cloud"
                                    variant="outline"
                                    class="shrink-0 border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                                    {{ t('view.friend_network.cloud_badge') }}
                                </Badge>
                            </ItemTitle>
                            <ItemDescription class="line-clamp-1 text-xs!">
                                {{ metSubLabel(item.row) }}
                            </ItemDescription>
                        </ItemContent>
                    </Item>
                </div>
                <div v-if="queryResult.length > 0" class="mt-1 flex w-full items-center gap-3">
                    <div class="inline-flex flex-1 items-center justify-end gap-2">
                        <span class="text-muted-foreground truncate text-xs">
                            {{ t('table.pagination.rows_per_page') }}
                        </span>
                        <Select v-model="pageSizeModel">
                            <SelectTrigger size="sm">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem v-for="size in pageSizes" :key="String(size)" :value="String(size)">
                                    {{ size }}
                                </SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <Pagination
                        v-model:page="pageNum"
                        :total="queryResult.length"
                        :items-per-page="pageSize"
                        :sibling-count="1"
                        show-edges
                        class="flex-none">
                        <PaginationContent v-slot="{ items }">
                            <PaginationPrevious />
                            <template
                                v-for="(item, index) in items"
                                :key="item.type === 'page' ? `page-${item.value}` : `ellipsis-${index}`">
                                <PaginationItem
                                    v-if="item.type === 'page'"
                                    :value="item.value"
                                    :is-active="item.value === pageNum">
                                    {{ item.value }}
                                </PaginationItem>
                                <PaginationEllipsis v-else />
                            </template>
                            <PaginationNext />
                        </PaginationContent>
                    </Pagination>
                </div>
            </template>
            <div v-else class="text-muted-foreground text-sm">
                {{ t('view.friend_network.select_hint') }}
            </div>
        </div>
    </div>
</template>

<script setup>
    import { computed, ref, watch } from 'vue';
    import { storeToRefs } from 'pinia';
    import { useI18n } from 'vue-i18n';

    import dayjs from 'dayjs';
    import { CheckIcon, Sparkles, User } from 'lucide-vue-next';

    import IconFrame from '../../components/IconFrame.vue';
    import { Badge } from '../../components/ui/badge';
    import { Avatar, AvatarFallback, AvatarImage } from '../../components/ui/avatar';
    import { Button } from '../../components/ui/button';
    import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '../../components/ui/item';
    import {
        Pagination,
        PaginationContent,
        PaginationEllipsis,
        PaginationItem,
        PaginationNext,
        PaginationPrevious
    } from '../../components/ui/pagination';
    import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
    import { VirtualCombobox } from '../../components/ui/virtual-combobox';
    import { useAppearanceSettingsStore, useDLCXSettingsStore, useFriendStore, useUserStore } from '../../stores';
    import { useModalStore } from '../../stores/modal';
    import { showUserDialog } from '../../coordinators/userCoordinator';
    import { watchState } from '../../services/watchState';
    import { getUserConnections } from '../../services/dlcxApi';
    import { getIsolatedUserIds, isDLCXLicenseAvailable } from '../../services/dlcxUserCardData';
    import { buildCloudConnectionMap, getMyCloudConnections, invalidateMyCloudConnections } from '../../services/dlcxUserData';
    import {
        forceRefreshAnalysis,
        getMetUsers,
        getOwnerCandidates,
        getPersistedAnalysis,
        metAnalysis,
        startMetAnalysis,
        STALE_MS
    } from '../../coordinators/friendNetworkCoordinator';
    import { userRequest } from '../../api';
    import { createRateLimiter } from '../../shared/utils/throttle';
    import { useUserDisplay } from '../../composables/useUserDisplay';
    import { languageClass } from '../../shared/utils';
    import { buildCloudPredictionRows, mergeCloudIntoMetPool } from './friendNetworkCloud';

    const { t } = useI18n();

    const CLOUD_PREDICTION_TTL_MS = 10 * 60 * 1000;
    const cloudPredictionCache = new Map();
    const cloudPredictionPending = new Map();
    let cloudPredictionCacheGeneration = 0;

    const { friends } = storeToRefs(useFriendStore());
    const dlcxSettingsStore = useDLCXSettingsStore();
    const cloudPredictionsAvailable = computed(() => isDLCXLicenseAvailable(dlcxSettingsStore));
    const isFriendsLoaded = computed(() => watchState.isFriendsLoaded);
    const appearanceSettingsStore = useAppearanceSettingsStore();
    const userStore = useUserStore();
    const { randomUserColours } = storeToRefs(appearanceSettingsStore);
    const { userImage, userStatusClass } = useUserDisplay();

    const selectedFriendId = ref(null);

    const metLoaded = ref(false);
    const metLoading = ref(false);
    const localMetList = ref([]);
    const cloudConnections = ref(null);
    const cloudPredictionData = ref(null);
    let cloudRequestVersion = 0;
    let cloudPredictionRequestVersion = 0;

    const knownFriendIds = computed(() => {
        const ids = new Set();
        for (const ctx of friends.value.values()) {
            if (ctx?.id) {
                ids.add(ctx.id);
            }
        }
        return ids;
    });
    const metList = computed(() => mergeCloudIntoMetPool(localMetList.value, cloudConnections.value));

    const pageNum = ref(1);
    const pageSize = ref(50);
    const pageSizes = computed(() => appearanceSettingsStore.tablePageSizes || [20, 50, 100, 200]);

    const allFriends = computed(() => {
        const list = [];
        for (const ctx of friends.value.values()) {
            const friendRef = ctx?.ref;
            if (friendRef?.id && friendRef?.displayName) {
                list.push(friendRef);
            }
        }
        list.sort((a, b) => String(a.displayName).localeCompare(String(b.displayName)));
        return list;
    });

    const friendPickerGroups = computed(() => [
        {
            key: 'friends',
            items: allFriends.value.map((friend) => ({
                value: friend.id,
                label: friend.displayName,
                search: friend.displayName,
                user: friend,
                iconUrl: userImage(friend)
            }))
        }
    ]);

    const selectedFriendName = computed(() => {
        const friend = allFriends.value.find((friend) => friend.id === selectedFriendId.value);
        return friend?.displayName || '';
    });

    const localQueryResult = computed(() => {
        if (!metLoaded.value || !selectedFriendId.value) {
            return [];
        }
        const friendId = selectedFriendId.value;
        const result = [];
        for (const user of metList.value) {
            const entry = metAnalysis.results.get(user.userId);
            if (user.friendIds) {
                if (user.friendIds.has(friendId)) {
                    result.push(user);
                }
            } else if (entry?.state === 'some' && entry.friendIds.has(friendId)) {
                result.push(user);
            }
        }
        return result;
    });

    const cloudPredictionRows = computed(() => {
        const data = cloudPredictionData.value;
        if (!data || data.friendId !== selectedFriendId.value) {
            return [];
        }
        return buildCloudPredictionRows(data.connections, {
            isolatedIds: data.isolatedIds,
            knownFriendIds: knownFriendIds.value,
            localRows: localQueryResult.value,
            selectedFriendId: selectedFriendId.value
        });
    });

    const queryResult = computed(() => [...localQueryResult.value, ...cloudPredictionRows.value]);

    const totalPage = computed(() => Math.max(1, Math.ceil(queryResult.value.length / pageSize.value)));

    const pagedResult = computed(() => {
        const start = (pageNum.value - 1) * pageSize.value;
        return queryResult.value.slice(start, start + pageSize.value).map((row) => ({
            row,
            // prefer the cached user ref so avatar/trust info shows when
            // we already know the player (e.g. they were in our instance)
            display: userStore.cachedUsers.get(row.userId) || row
        }));
    });

    const pageSizeModel = computed({
        get: () => String(pageSize.value),
        set: (value) => {
            pageSize.value = Number(value) || 50;
            pageNum.value = 1;
        }
    });

    watch(totalPage, (value) => {
        if (pageNum.value > value) {
            pageNum.value = value;
        }
    });

    // prefetch profiles for the visible result page so avatars/trust info
    // show without having to open each user dialog first
    const avatarRateLimiter = createRateLimiter({
        limitPerInterval: 2,
        intervalMs: 1000
    });
    const avatarFetchRequested = new Set();

    watch(
        pagedResult,
        (items) => {
            for (const { row } of items) {
                if (userStore.cachedUsers.has(row.userId) || avatarFetchRequested.has(row.userId)) {
                    continue;
                }
                avatarFetchRequested.add(row.userId);
                (async () => {
                    await avatarRateLimiter.wait();
                    try {
                        await userRequest.getUser({ userId: row.userId });
                    } catch (err) {
                        // unavailable profile: the row keeps log-only data
                        console.error('[friend-network] failed to prefetch user:', row.userId, err?.status);
                    }
                })();
            }
        },
        { immediate: true }
    );

    /**
     * @param user
     */
    function metSubLabel(user) {
        if (user.cloudPrediction) {
            const parts = [
                t('view.friend_network.cloud_seen', {
                    count: user.cloudPrediction.count
                })
            ];
            if (user.cloudPrediction.lastSeen) {
                parts.push(
                    t('view.friend_network.cloud_predict_last', {
                        time: dayjs(user.cloudPrediction.lastSeen).format('YYYY-MM-DD HH:mm')
                    })
                );
            }
            return parts.join(' · ');
        }
        const parts = [];
        if (user.isOwner) {
            parts.push(t('view.friend_network.owner_signal'));
        }
        const lastSeen = user.cloud?.lastSeen || user.lastSeen;
        if (lastSeen) {
            parts.push(
                t('view.friend_network.last_met', {
                    time: dayjs(lastSeen).format('YYYY-MM-DD HH:mm')
                })
            );
        }
        if (user.cloud) {
            parts.push(
                t('view.friend_network.cloud_seen', {
                    count: user.cloud.count
                })
            );
        }
        parts.push(
            t('view.friend_network.met_instances', {
                count: user.joinCount || 0
            })
        );
        return parts.join(' · ');
    }

    function loadCloudConnections() {
        const version = ++cloudRequestVersion;
        getMyCloudConnections().then((connections) => {
            if (version === cloudRequestVersion) {
                cloudConnections.value = connections;
            }
        });
    }

    function getFriendCloudConnections(friendId) {
        const cached = cloudPredictionCache.get(friendId);
        if (cached && Date.now() - cached.fetchedAt < CLOUD_PREDICTION_TTL_MS) {
            return Promise.resolve(cached.connections);
        }
        const pending = cloudPredictionPending.get(friendId);
        if (pending) {
            return pending;
        }
        const generation = cloudPredictionCacheGeneration;
        const request = getUserConnections(friendId, 200)
            .then((payload) => {
                const connections = buildCloudConnectionMap(payload);
                if (generation === cloudPredictionCacheGeneration) {
                    cloudPredictionCache.set(friendId, {
                        connections,
                        fetchedAt: Date.now()
                    });
                }
                return connections;
            })
            .catch((error) => {
                console.error('[friend-network] failed to load cloud predictions:', friendId, error);
                return null;
            });
        cloudPredictionPending.set(friendId, request);
        request.finally(() => {
            if (cloudPredictionPending.get(friendId) === request) {
                cloudPredictionPending.delete(friendId);
            }
        });
        return request;
    }

    async function loadCloudPredictions(friendId) {
        const version = ++cloudPredictionRequestVersion;
        cloudPredictionData.value = null;
        if (!metLoaded.value || !friendId || !cloudPredictionsAvailable.value) {
            return;
        }
        try {
            const [connections, isolatedIds] = await Promise.all([
                getFriendCloudConnections(friendId),
                getIsolatedUserIds()
            ]);
            if (version === cloudPredictionRequestVersion && selectedFriendId.value === friendId) {
                cloudPredictionData.value =
                    connections && isolatedIds ? { friendId, connections, isolatedIds } : null;
            }
        } catch (error) {
            console.error('[friend-network] failed to validate cloud predictions:', friendId, error);
        }
    }

    watch([selectedFriendId, metLoaded, cloudPredictionsAvailable], ([friendId]) => {
        loadCloudPredictions(friendId);
    });

    function invalidateCloudPredictions() {
        cloudPredictionCacheGeneration++;
        cloudPredictionCache.clear();
        cloudPredictionPending.clear();
        cloudPredictionData.value = null;
    }

    async function loadMetUsers() {
        if (metLoading.value) {
            return;
        }
        metLoading.value = true;
        loadCloudConnections();
        try {
            const logRows = await getMetUsers();
            // 实例房主信号: 未在本地日志出现过的好友的好友候选
            const ownerRows = (await getOwnerCandidates()).map((row) => ({
                userId: row.userId,
                displayName: row.displayName || row.userId,
                joinCount: 0,
                lastSeen: '',
                isOwner: true
            }));
            const merged = new Map();
            for (const row of ownerRows) {
                merged.set(row.userId, row);
            }
            for (const row of logRows) {
                const existing = merged.get(row.userId);
                if (existing) {
                    existing.isOwner = true;
                    existing.joinCount = row.joinCount;
                    existing.lastSeen = row.lastSeen;
                    if (!existing.displayName || existing.displayName === existing.userId) {
                        existing.displayName = row.displayName;
                    }
                } else {
                    merged.set(row.userId, row);
                }
            }
            localMetList.value = [...merged.values()]
                .filter((row) => !knownFriendIds.value.has(row.userId))
                .sort((a, b) => String(b.lastSeen || '').localeCompare(String(a.lastSeen || '')));
            await seedPersistedAnalysis();
            metLoaded.value = true;
            startMetAnalysis(localMetList.value.map((user) => user.userId));
        } catch (err) {
            console.error('[friend-network] failed to load met users:', err);
        } finally {
            metLoading.value = false;
        }
    }

    // 刷新: 重新读日志/房主候选 (纳入新数据), 并强制重新分析整个池子
    // (穿透 30 分钟 mutuals 缓存与 14 天持久化新鲜集)。
    // 数据量大时耗时可观, 先确认并给出预计耗时
    async function refreshMetUsers() {
        if (metLoading.value || metAnalysis.running) {
            return;
        }
        const count = localMetList.value.length;
        const minutes = Math.max(1, Math.ceil(count / 60));
        const modalStore = useModalStore();
        try {
            const { ok } = await modalStore.confirm({
                title: t('confirm.title'),
                description: t('view.friend_network.refresh_confirm', {
                    count,
                    minutes
                })
            });
            if (!ok) {
                return;
            }
        } catch {
            return;
        }
        cloudConnections.value = null;
        invalidateMyCloudConnections();
        invalidateCloudPredictions();
        await loadMetUsers();
        loadCloudPredictions(selectedFriendId.value);
        forceRefreshAnalysis(localMetList.value.map((user) => user.userId));
    }

    watch(
        () => watchState.isLoggedIn,
        (loggedIn) => {
            if (!loggedIn) {
                cloudRequestVersion++;
                cloudConnections.value = null;
                cloudPredictionRequestVersion++;
                invalidateCloudPredictions();
            }
        }
    );

    // 好友列表同步完成后重建 metList (修复好友未载入时被误判为陌生人)
    watch(
        () => watchState.isFriendsLoaded,
        (loaded) => {
            if (loaded && metLoaded.value) {
                loadMetUsers();
            }
        }
    );

    async function seedPersistedAnalysis() {
        let persisted;
        try {
            persisted = await getPersistedAnalysis();
        } catch (err) {
            console.error('[friend-network] failed to load saved analysis:', err);
            return;
        }
        if (!persisted.size) {
            return;
        }
        const now = Date.now();
        for (const user of localMetList.value) {
            if (metAnalysis.results.has(user.userId)) {
                continue;
            }
            const entry = persisted.get(user.userId);
            if (!entry) {
                continue;
            }
            const age = now - Date.parse(entry.lastFetchedAt || '');
            if (!Number.isFinite(age) || age >= STALE_MS) {
                // stale entry: leave it unseeded so it gets re-analyzed
                continue;
            }
            metAnalysis.results.set(
                user.userId,
                entry.optedOut || !entry.friendIds.length
                    ? { state: 'none', friendIds: new Set() }
                    : {
                          state: 'some',
                          friendIds: new Set(entry.friendIds)
                      }
            );
        }
    }

    /**
     * @param userId
     */
    function openUserDialog(userId) {
        showUserDialog(userId);
    }
</script>
