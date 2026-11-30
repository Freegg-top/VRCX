<template>
    <div class="flex h-full min-w-0 flex-col gap-4 overflow-y-auto p-4">
        <div class="min-w-0">
            <h1 class="text-lg font-semibold">
                {{ t('view.feed.watched.header') }}
            </h1>
            <p class="text-muted-foreground text-sm">
                {{ t('view.feed.watched.description') }}
            </p>
        </div>

        <div
            v-if="!dlcxAvailable"
            class="flex flex-col items-center gap-4 rounded-lg border border-dashed p-6 text-center md:p-10">
            <div class="bg-muted flex size-12 items-center justify-center rounded-full">
                <KeyRound class="text-muted-foreground size-6" />
            </div>
            <div class="flex flex-col gap-1">
                <h2 class="text-sm font-semibold">
                    {{ t('view.feed.watched.license_required_title') }}
                </h2>
                <p class="text-muted-foreground max-w-md text-sm">
                    {{ t('view.feed.watched.license_required_description') }}
                </p>
            </div>
            <Button variant="outline" @click="openDLCXSettings">
                {{ t('view.feed.watched.configure_license') }}
            </Button>
        </div>

        <!-- 无授权时本地关注仍可用，授权卡仅作引导 -->
        <div class="flex flex-col gap-3 rounded-lg border p-4">
            <Label for="watched-users-add" class="text-sm">
                {{ t('view.feed.watched.add_label') }}
            </Label>
            <div class="flex flex-wrap items-start gap-2">
                <div class="relative min-w-0 flex-1 sm:max-w-md">
                    <Input
                        id="watched-users-add"
                        v-model="watchInput"
                        class="w-full"
                        :placeholder="t('view.feed.watched.add_placeholder')"
                        autocomplete="off"
                        spellcheck="false"
                        @keydown.enter.prevent="onEnter"
                        @keydown.down.prevent="highlightCandidate(1)"
                        @keydown.up.prevent="highlightCandidate(-1)"
                        @keydown.esc.prevent="closeCandidates" />
                    <!-- 名称预选: 模糊匹配的候选名单展开在输入框下 -->
                    <div
                        v-if="candidateList.length"
                        class="bg-background absolute inset-x-0 top-full z-10 mt-1 flex max-h-72 flex-col gap-0.5 overflow-y-auto rounded-md border p-1 shadow-lg">
                        <button
                            v-for="(candidate, index) in candidateList"
                            :key="candidate.usrId"
                            type="button"
                            class="flex items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-muted"
                            :class="{ 'bg-muted': index === highlightIndex }"
                            :data-testid="`watched-candidate-${candidate.usrId}`"
                            @mouseenter="highlightIndex = index"
                            @click="addCandidate(candidate)">
                            <Avatar class="size-6">
                                <AvatarImage v-if="candidate.avatar" :src="candidate.avatar" loading="lazy" />
                                <AvatarFallback>
                                    <User class="size-3" />
                                </AvatarFallback>
                            </Avatar>
                            <span class="min-w-0 flex-1 truncate text-sm">
                                {{ candidate.displayName }}
                            </span>
                            <Badge variant="outline" class="flex-none px-1.5 py-0 text-[10px] font-normal">
                                {{ t(`view.dlcx.player_input.source_${candidate.source}`) }}
                            </Badge>
                            <span class="text-muted-foreground hidden truncate font-mono text-xs sm:inline">
                                {{ candidate.usrId }}
                            </span>
                        </button>
                    </div>
                </div>
                <Button :disabled="!watchInput.trim() || resolving" @click="addEntry">
                    {{ resolving ? t('view.feed.watched.resolving') : t('view.feed.watched.add') }}
                </Button>
            </div>
            <p class="text-muted-foreground text-xs">
                {{ t('view.feed.watched.add_hint') }}
            </p>
        </div>

        <div
            v-if="watchedList.length === 0"
            class="flex flex-col items-center gap-4 rounded-lg border border-dashed p-6 text-center md:p-10">
            <div class="bg-muted flex size-12 items-center justify-center rounded-full">
                <Eye class="text-muted-foreground size-6" />
            </div>
            <div class="flex flex-col gap-1">
                <h2 class="text-sm font-semibold">
                    {{ t('view.feed.watched.empty_title') }}
                </h2>
                <p class="text-muted-foreground max-w-md text-sm">
                    {{ t('view.feed.watched.empty_description') }}
                </p>
            </div>
            <div class="flex w-full max-w-md flex-col gap-2">
                <h3 class="text-muted-foreground text-xs font-medium uppercase tracking-wide">
                    {{ t('view.feed.watched.guide_title') }}
                </h3>
                <ol class="flex flex-col gap-2 text-left">
                    <li v-for="(step, index) in guideSteps" :key="step" class="flex items-start gap-2 text-sm">
                        <span
                            class="bg-muted text-muted-foreground mt-0.5 flex size-5 flex-none items-center justify-center rounded-full text-xs font-medium">
                            {{ index + 1 }}
                        </span>
                        <span class="min-w-0">{{ t(step) }}</span>
                    </li>
                </ol>
            </div>
        </div>

        <template v-else>
            <div class="text-muted-foreground text-xs">
                {{ t('view.feed.watched.count', { count: watchedList.length }) }}
            </div>
            <div class="flex flex-col gap-2">
                <Item
                    v-for="user in paginatedWatchedList"
                    :key="user.userId"
                    variant="outline"
                    size="sm"
                    class="x-hover-list min-w-0 cursor-pointer rounded-md hover:bg-muted"
                    :data-testid="`watched-user-${user.userId}`"
                    @click="openUserDialog(user.userId)">
                    <ItemMedia class="relative size-10 flex-none">
                        <Avatar class="size-full">
                            <AvatarImage v-if="avatarUrl(user.userId)" :src="avatarUrl(user.userId)" loading="lazy" />
                            <AvatarFallback>
                                <User class="text-muted-foreground size-5" />
                            </AvatarFallback>
                        </Avatar>
                        <IconFrame :icon-frame="displayUser(user).iconFrame" />
                    </ItemMedia>
                    <ItemContent class="min-w-0 flex-1 gap-1">
                        <ItemTitle class="flex max-w-full items-center gap-1.5">
                            <span class="min-w-0 truncate font-medium">
                                {{ displayName(user) }}
                            </span>
                            <Badge
                                v-for="source in user.sources"
                                :key="source"
                                :variant="source === 'cloud' ? 'secondary' : 'outline'"
                                class="shrink-0 px-1.5 py-0 text-[10px] font-normal">
                                {{ t(`view.feed.watched.source_${source}`) }}
                            </Badge>
                            <template v-if="displayUser(user).$trustLevel">
                                <span
                                    v-if="randomUserColours"
                                    class="shrink-0 text-xs font-normal"
                                    :class="displayUser(user).$trustClass">
                                    {{ displayUser(user).$trustLevel }}
                                </span>
                                <span
                                    v-else
                                    class="shrink-0 text-xs font-normal"
                                    :style="{ color: displayUser(user).$userColour }">
                                    {{ displayUser(user).$trustLevel }}
                                </span>
                            </template>
                            <span
                                v-for="language in displayUser(user).$languages || []"
                                :key="language.key"
                                class="flags shrink-0"
                                :class="languageClass(language.key)"
                                :title="language.value" />
                        </ItemTitle>
                        <ItemDescription class="truncate font-mono text-xs!">
                            {{ user.userId }}
                        </ItemDescription>
                    </ItemContent>
                    <ItemActions class="flex-none gap-1 self-center" @click.stop>
                        <Button
                            variant="outline"
                            size="sm"
                            :aria-label="t('view.feed.watched.add_to_cloud_lookup', { name: displayName(user) })"
                            :data-testid="`watched-add-cloud-lookup-${user.userId}`"
                            @click="addToCloudLookup(user)">
                            <CloudUpload class="size-4" />
                            <span class="hidden md:inline">
                                {{ t('view.feed.watched.add_to_cloud_lookup', { name: displayName(user) }) }}
                            </span>
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            class="hover:border-destructive/50 hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/20"
                            :aria-label="t('view.feed.watched.remove')"
                            :data-testid="`watched-remove-${user.userId}`"
                            @click="unwatch(user)">
                            <UserMinus class="size-4" />
                            <span class="hidden sm:inline">
                                {{ t('view.feed.watched.remove') }}
                            </span>
                        </Button>
                    </ItemActions>
                </Item>
            </div>
            <Pagination
                v-if="watchedList.length > WATCHED_PAGE_SIZE"
                v-model:page="watchedPage"
                :total="watchedList.length"
                :items-per-page="WATCHED_PAGE_SIZE"
                :sibling-count="1"
                show-edges
                class="w-full">
                <PaginationContent v-slot="{ items }">
                    <PaginationPrevious />
                    <template
                        v-for="(item, index) in items"
                        :key="item.type === 'page' ? `page-${item.value}` : `ellipsis-${index}`">
                        <PaginationItem
                            v-if="item.type === 'page'"
                            :value="item.value"
                            :is-active="item.value === watchedPage">
                            {{ item.value }}
                        </PaginationItem>
                        <PaginationEllipsis v-else />
                    </template>
                    <PaginationNext />
                </PaginationContent>
            </Pagination>
        </template>
    </div>
</template>

<script setup>
    import { computed, onActivated, onBeforeUnmount, reactive, ref, watch } from 'vue';
    import { storeToRefs } from 'pinia';
    import { useRouter } from 'vue-router';
    import { useI18n } from 'vue-i18n';

    import { CloudUpload, Eye, KeyRound, User, UserMinus } from 'lucide-vue-next';
    import { toast } from 'vue-sonner';

    import { userRequest } from '../../api';
    import IconFrame from '../../components/IconFrame.vue';
    import { Avatar, AvatarFallback, AvatarImage } from '../../components/ui/avatar';
    import { Badge } from '../../components/ui/badge';
    import { Button } from '../../components/ui/button';
    import { Input } from '../../components/ui/input';
    import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '../../components/ui/item';
    import { Label } from '../../components/ui/label';
    import {
        Pagination,
        PaginationContent,
        PaginationEllipsis,
        PaginationItem,
        PaginationNext,
        PaginationPrevious
    } from '../../components/ui/pagination';
    import { useUserDisplay } from '../../composables/useUserDisplay';
    import { showUserDialog } from '../../coordinators/userCoordinator';
    import { addWatchedUser, removeWatchedUser } from '../../coordinators/watchedCoordinator';
    import {
        classifyPlayerInput,
        mergePlayerCandidates,
        resolveLocalCandidates,
        resolvePlayerInput
    } from '../../services/dlcxResolve';
    import { getIsolatedUserIds, isDLCXLicenseAvailable, isUserIsolated } from '../../services/dlcxUserCardData';
    import { database } from '../../services/database';
    import { languageClass } from '../../shared/utils';
    import { executeWithBackoff } from '../../shared/utils/retry';
    import { createRateLimiter } from '../../shared/utils/throttle';
    import { createDefaultUserRef } from '../../shared/utils/userTransforms';
    import {
        useAppearanceSettingsStore,
        useDLCXSettingsStore,
        useModalStore,
        useUserStore,
        useWatchedStore
    } from '../../stores';

    const USER_REFRESH_RATE_PER_SECOND = 1;
    const USER_FETCH_MAX_RETRY = 3;
    const USER_FETCH_RETRY_BASE_DELAY = 1000;
    const USER_CACHE_STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
    const WATCHED_PAGE_SIZE = 20;

    const guideSteps = [
        'view.feed.watched.guide_add',
        'view.feed.watched.guide_load',
        'view.feed.watched.guide_alerts'
    ];

    const { t } = useI18n();
    const router = useRouter();
    const userStore = useUserStore();
    const watchedStore = useWatchedStore();
    const dlcxSettingsStore = useDLCXSettingsStore();
    const modalStore = useModalStore();
    const { watchlist, licenseKey, licenseStatus } = storeToRefs(dlcxSettingsStore);
    const { addWatch, removeWatch } = dlcxSettingsStore;
    const appearanceSettingsStore = useAppearanceSettingsStore();
    const { randomUserColours } = storeToRefs(appearanceSettingsStore);
    const { userImage } = useUserDisplay();

    const watchInput = ref('');
    const resolving = ref(false);
    /** 名称预选: 输入时本地模糊匹配的候选名单（好友/本地缓存），点击直接添加 */
    const candidateList = ref([]);
    const highlightIndex = ref(0);
    let candidateDebounceTimer = null;
    let localRequestId = 0;
    const watchedPage = ref(1);
    const dlcxAvailable = computed(() =>
        isDLCXLicenseAvailable({
            licenseKey: licenseKey.value,
            licenseStatus: licenseStatus.value
        })
    );
    const isolatedUserIds = ref(null);
    const watchedList = computed(() => {
        const isolatedIds = isolatedUserIds.value;
        // 授权可用但名单请求失败时, 云端行 fail-closed; 无授权/失败时本地行不受影响.
        const cloudVisible = dlcxAvailable.value && isolatedIds !== null;
        const byUserId = new Map();
        if (cloudVisible) {
            for (const userId of watchlist.value) {
                if (!isUserIsolated(userId, isolatedIds)) {
                    byUserId.set(userId, {
                        userId,
                        displayName: cachedUser(userId)?.displayName || '',
                        sources: ['cloud']
                    });
                }
            }
        }
        for (const [userId, localUser] of watchedStore.watchedUsers) {
            if (isUserIsolated(userId, isolatedIds)) {
                continue;
            }
            const existing = byUserId.get(userId);
            if (existing) {
                existing.sources.push('local');
                existing.displayName = existing.displayName || localUser.displayName || '';
            } else {
                byUserId.set(userId, {
                    userId,
                    displayName: localUser.displayName || '',
                    sources: ['local']
                });
            }
        }
        return [...byUserId.values()];
    });
    const watchedTotalPages = computed(() => Math.max(1, Math.ceil(watchedList.value.length / WATCHED_PAGE_SIZE)));
    const paginatedWatchedList = computed(() => {
        const start = (watchedPage.value - 1) * WATCHED_PAGE_SIZE;
        return watchedList.value.slice(start, start + WATCHED_PAGE_SIZE);
    });

    watch(watchedTotalPages, (totalPages) => {
        if (watchedPage.value > totalPages) {
            watchedPage.value = totalPages;
        }
    });

    const requestedUserIds = new Set();
    const staleUserIds = new Set();
    const fetchedUserIds = new Set();
    const persistedUsers = new Map();
    const userFetchRateLimiter = createRateLimiter({
        limitPerInterval: USER_REFRESH_RATE_PER_SECOND,
        intervalMs: 1000
    });
    let usersFetchPromise = null;
    let basicTrustCleanupPromise = null;

    async function loadPersistedUsers() {
        let rows;
        try {
            if (!basicTrustCleanupPromise) {
                basicTrustCleanupPromise = database.clearWatchedUserBasicTrust().catch((error) => {
                    console.error('Failed to clear legacy watched user trust:', error);
                });
            }
            await basicTrustCleanupPromise;
            rows = await database.getWatchedUserCache();
        } catch (error) {
            console.error('Failed to load watched user cache:', error);
            return;
        }

        const watchedIds = new Set(watchedList.value.map((user) => user.userId));
        persistedUsers.clear();
        for (const row of rows) {
            if (!row.userId) {
                continue;
            }
            // Older versions persisted a default basic trust for profiles whose
            // real trust was unavailable. Treat those rows as unknown even if
            // the one-time database cleanup could not run.
            const persistedRow = row.trust === 'system_trust_basic' ? { ...row, trust: '' } : row;
            persistedUsers.set(row.userId, persistedRow);
            if (!watchedIds.has(row.userId) || cachedUser(row.userId) || !persistedRow.trust) {
                continue;
            }
            const ref = reactive(
                createDefaultUserRef({
                    id: row.userId,
                    displayName: row.displayName,
                    iconUrl: row.avatarUrl,
                    tags: [persistedRow.trust],
                    $languages: row.languageTags
                })
            );
            appearanceSettingsStore.applyUserTrustLevel(ref);
            userStore.setCachedUser(ref);
        }
    }

    function isPersistedUserStale(userId) {
        const updatedAt = Date.parse(persistedUsers.get(userId)?.updatedAt || '');
        return !Number.isFinite(updatedAt) || Date.now() - updatedAt >= USER_CACHE_STALE_AFTER_MS;
    }

    function isPersistedUserTrustUnknown(userId) {
        const trust = persistedUsers.get(userId)?.trust || '';
        return persistedUsers.has(userId) && !trust.startsWith('system_trust_');
    }

    function userNeedsProfileFetch(userId) {
        return !cachedUser(userId) || (isPersistedUserTrustUnknown(userId) && !fetchedUserIds.has(userId));
    }

    function takeNextUserRequest() {
        for (const [queue, isStaleRefresh] of [
            [requestedUserIds, false],
            [staleUserIds, true]
        ]) {
            for (const userId of queue) {
                queue.delete(userId);
                if (isStaleRefresh) {
                    requestedUserIds.delete(userId);
                } else {
                    staleUserIds.delete(userId);
                }
                if (watchedList.value.some((user) => user.userId === userId)) {
                    return { userId, isStaleRefresh };
                }
            }
        }
        return null;
    }

    function applyFetchedUser(userId, apiResult) {
        // getUser synchronously runs applyUser in its request.then handler, so
        // this ref already contains the complete tags when the promise resolves.
        const ref = apiResult?.ref;
        if (!ref) {
            return null;
        }
        const hasTrust = Array.isArray(ref.tags) && ref.tags.some((tag) => tag.startsWith('system_trust_'));
        if (hasTrust) {
            appearanceSettingsStore.applyUserTrustLevel(ref);
        } else {
            ref.$trustLevel = '';
            ref.$trustClass = 'x-tag-untrusted';
            ref.$userColour = '';
        }
        userStore.applyUserLanguage(ref);
        userStore.setCachedUser(ref);
        fetchedUserIds.add(userId);
        return ref;
    }

    async function persistFetchedUser(userId, apiResult) {
        // Never fall back to a previously hydrated cache ref: its trust may be
        // the legacy default that this refresh is meant to replace.
        const ref = apiResult?.ref;
        if (!ref) {
            return;
        }
        const tags = Array.isArray(ref.tags) ? ref.tags : [];
        const updatedAt = new Date().toJSON();
        const profile = {
            id: userId,
            displayName: ref.displayName || '',
            avatarUrl:
                userImage(ref, true) ||
                ref.iconUrl ||
                ref.currentAvatarThumbnailImageUrl ||
                ref.currentAvatarImageUrl ||
                '',
            languageTags: Array.isArray(ref.$languages) ? ref.$languages : [],
            // users/{id} 返回累积信誉标签且 basic 排最前, 须取最高等级而非首个匹配,
            // 否则所有玩家都会被存成 system_trust_basic
            trust:
                ['system_trust_veteran', 'system_trust_trusted', 'system_trust_known', 'system_trust_basic'].find(
                    (tag) => tags.includes(tag)
                ) || '',
            updatedAt
        };
        try {
            await database.setWatchedUserCache(profile);
            persistedUsers.set(userId, {
                userId,
                displayName: profile.displayName,
                avatarUrl: profile.avatarUrl,
                languageTags: profile.languageTags,
                trust: profile.trust,
                updatedAt
            });
        } catch (error) {
            console.error('Failed to persist watched user cache:', userId, error);
        }
    }

    /**
     * GetUser returns a ref populated synchronously by applyUser, including the
     * full trust tags. Missing or unknown-trust profiles run first; stale
     * persistent profiles reuse the same throttled queue for a background refresh.
     */
    function profileIdsNeedingRefresh() {
        return watchedList.value
            .filter((user) => dlcxAvailable.value || user.sources.includes('local'))
            .map((user) => user.userId);
    }

    async function fetchMissingUsers() {
        await loadPersistedUsers();
        for (const userId of profileIdsNeedingRefresh()) {
            if (requestedUserIds.has(userId) || staleUserIds.has(userId)) {
                continue;
            }
            if (userNeedsProfileFetch(userId)) {
                requestedUserIds.add(userId);
            } else if (persistedUsers.has(userId) && isPersistedUserStale(userId)) {
                staleUserIds.add(userId);
            }
        }
        if (usersFetchPromise || (requestedUserIds.size === 0 && staleUserIds.size === 0)) {
            return usersFetchPromise;
        }

        usersFetchPromise = (async () => {
            while (requestedUserIds.size > 0 || staleUserIds.size > 0) {
                const request = takeNextUserRequest();
                if (!request) {
                    break;
                }
                const { userId, isStaleRefresh } = request;
                if (
                    (!isStaleRefresh && !userNeedsProfileFetch(userId)) ||
                    (isStaleRefresh && !isPersistedUserStale(userId))
                ) {
                    continue;
                }
                await userFetchRateLimiter.wait();
                if (
                    !profileIdsNeedingRefresh().includes(userId) ||
                    (!isStaleRefresh && !userNeedsProfileFetch(userId)) ||
                    (isStaleRefresh && !isPersistedUserStale(userId))
                ) {
                    continue;
                }
                try {
                    const result = await executeWithBackoff(() => userRequest.getUser({ userId }), {
                        maxRetries: USER_FETCH_MAX_RETRY,
                        baseDelay: USER_FETCH_RETRY_BASE_DELAY,
                        shouldRetry: (err) => err?.status === 429 || (err?.message || '').includes('429')
                    });
                    const ref = applyFetchedUser(userId, result);
                    await persistFetchedUser(userId, { ref });
                } catch (error) {
                    console.error('Failed to fetch cloud watchlist user:', userId, error);
                }
            }
        })().finally(() => {
            usersFetchPromise = null;
            if (requestedUserIds.size > 0 || staleUserIds.size > 0) {
                void fetchMissingUsers();
            }
        });
        return usersFetchPromise;
    }

    let isolationRequestSeq = 0;

    async function loadIsolatedUsers() {
        const seq = ++isolationRequestSeq;
        if (!dlcxAvailable.value) {
            isolatedUserIds.value = null;
            return;
        }
        const ids = await getIsolatedUserIds();
        if (seq !== isolationRequestSeq || !dlcxAvailable.value) {
            return;
        }
        isolatedUserIds.value = ids;
    }

    watch(dlcxAvailable, () => void loadIsolatedUsers(), { immediate: true });
    watch(
        () => watchedList.value.map((user) => `${user.userId}:${user.sources.join(',')}`).join('|'),
        () => void fetchMissingUsers(),
        { immediate: true }
    );
    onActivated(() => {
        void loadIsolatedUsers();
        void fetchMissingUsers();
    });

    /**
     * @param {string} userId
     */
    function cachedUser(userId) {
        return userStore.cachedUsers?.get(userId);
    }

    /**
     * @param {{ userId: string }} user
     */
    function displayUser(user) {
        return cachedUser(user.userId) || user;
    }

    /**
     * @param {{ userId: string }} user
     */
    function displayName(user) {
        return displayUser(user).displayName || user.userId;
    }

    /**
     * @param {string} userId
     */
    function avatarUrl(userId) {
        const user = cachedUser(userId);
        return user ? userImage(user, true) : '';
    }

    /**
     * @param {string} userId
     */
    function openUserDialog(userId) {
        showUserDialog(userId);
    }

    function openDLCXSettings() {
        router.push({ name: 'settings', query: { tab: 'dlcx' } });
    }

    // 输入名称时防抖联想本地候选（好友/本地缓存）; 官方搜索仍只在提交时调用一次
    watch(watchInput, (value) => {
        const requestId = ++localRequestId;
        candidateList.value = [];
        highlightIndex.value = 0;
        if (candidateDebounceTimer) {
            clearTimeout(candidateDebounceTimer);
            candidateDebounceTimer = null;
        }
        const input = classifyPlayerInput(String(value ?? ''));
        if (input.type !== 'name' || !input.value) {
            return;
        }
        candidateDebounceTimer = setTimeout(async () => {
            const isCurrentRequest = () =>
                requestId === localRequestId && String(watchInput.value ?? '').trim() === input.value;
            try {
                const locals = await resolveLocalCandidates(input.value);
                if (!isCurrentRequest()) {
                    return;
                }
                candidateList.value = mergePlayerCandidates(locals, input.value, 6);
            } catch (error) {
                if (!isCurrentRequest()) {
                    return;
                }
                console.error('Failed to resolve local candidates:', error);
                candidateList.value = [];
            } finally {
                if (isCurrentRequest()) {
                    highlightIndex.value = 0;
                }
            }
        }, 300);
    });

    onBeforeUnmount(() => {
        localRequestId++;
        if (candidateDebounceTimer) {
            clearTimeout(candidateDebounceTimer);
        }
    });

    function closeCandidates() {
        candidateList.value = [];
    }

    function highlightCandidate(delta) {
        if (!candidateList.value.length) {
            return;
        }
        highlightIndex.value = (highlightIndex.value + delta + candidateList.value.length) % candidateList.value.length;
    }

    async function onEnter() {
        if (candidateList.value.length) {
            await addCandidate(candidateList.value[highlightIndex.value]);
            return;
        }
        await addEntry();
    }

    /**
     * @param {{ usrId: string; displayName: string }} candidate
     */
    async function addCandidate(candidate) {
        await addResolvedUser(candidate.usrId, candidate.displayName);
    }

    /** 名单添加统一入口: 查重后按授权状态走云端/本地 */
    async function addResolvedUser(userId, displayName) {
        const id = String(userId || '').toLowerCase();
        if (!id || watchedList.value.some((user) => user.userId === id)) {
            toast.error(t('view.feed.watched.duplicate_id'));
            return;
        }
        if (dlcxAvailable.value) {
            if (!addWatch(id)) {
                toast.error(t('view.feed.watched.duplicate_id'));
                return;
            }
        } else {
            await addWatchedUser(id, displayName || id);
        }
        watchInput.value = '';
        candidateList.value = [];
        toast.success(t('view.feed.watched.added', { name: displayName || id }));
    }

    async function addEntry() {
        const raw = String(watchInput.value || '').trim();
        if (!raw || resolving.value) {
            return;
        }
        const input = classifyPlayerInput(raw);
        let userId = '';
        let name = '';
        if (input.type === 'name') {
            // 支持输入玩家名称: 本地好友/缓存优先, 唯一命中自动选中, 否则走一次 VRChat 搜索
            resolving.value = true;
            try {
                const resolution = await resolvePlayerInput(raw);
                if (resolution.status === 'selected' && resolution.candidate) {
                    userId = resolution.candidate.usrId;
                    name = resolution.candidate.displayName || '';
                } else if (resolution.status === 'multiple') {
                    // 多个匹配: 展开候选列表供点选, 不再弹错误提示
                    candidateList.value = mergePlayerCandidates(resolution.candidates, raw, 8);
                    highlightIndex.value = 0;
                    return;
                } else {
                    toast.error(t('view.feed.watched.resolve_not_found', { name: raw }));
                    return;
                }
            } catch (error) {
                console.error('Failed to resolve watched player:', error);
                toast.error(t('view.feed.watched.resolve_failed'));
                return;
            } finally {
                resolving.value = false;
            }
        } else {
            // usr_ ID 或包含 ID 的链接
            userId = input.value;
            name = cachedUser(userId)?.displayName || '';
        }
        await addResolvedUser(userId, name);
    }

    /**
     * @param {{ userId: string }} user
     */
    async function addToCloudLookup(user) {
        await dlcxSettingsStore.addCloudLookupTarget(user.userId);
        await router.push({ name: 'cloud-lookup' });
    }

    /**
     * @param {{ userId: string; sources: string[] }} user
     */
    async function unwatch(user) {
        const name = displayName(user);
        try {
            const { ok } = await modalStore.confirm({
                title: t('view.feed.watched.remove_confirm_title', { name }),
                description: t('view.feed.watched.remove_confirm_description', { name }),
                confirmText: t('view.feed.watched.remove'),
                destructive: true
            });
            if (!ok) {
                return;
            }
        } catch {
            return;
        }

        let removed = false;
        // 同一 ID 同时存在于云端和本地时, 两侧都移除, 避免移除后残留成另一来源.
        if (user.sources.includes('cloud')) {
            removed = removeWatch(user.userId) || removed;
        }
        if (user.sources.includes('local')) {
            await removeWatchedUser(user.userId);
            removed = true;
        }
        if (removed) {
            toast.success(t('view.feed.watched.removed', { name }));
        }
    }
</script>
