<template>
    <div class="flex h-full min-w-0 flex-col gap-4 overflow-y-auto p-4">
        <div class="min-w-0">
            <h1 class="text-lg font-semibold">{{ t('view.feed.cloud_lookup.header') }}</h1>
            <p class="text-muted-foreground text-sm">
                {{ t('view.feed.cloud_lookup.description') }}
            </p>
        </div>

        <div class="flex flex-col gap-2 rounded-lg border border-dashed p-3 text-xs">
            <p class="flex items-start gap-2">
                <Cloud class="mt-0.5 size-4 flex-none" />
                <span>{{ t('view.feed.cloud_lookup.active_query_notice') }}</span>
            </p>
            <p class="text-muted-foreground flex items-start gap-2">
                <Eye class="mt-0.5 size-4 flex-none" />
                <span>{{ t('view.feed.cloud_lookup.watched_readonly_notice') }}</span>
            </p>
        </div>

        <div
            v-if="!dlcxAvailable"
            class="flex flex-col items-center gap-3 rounded-lg border border-dashed p-6 text-center"
            data-testid="cloud-lookup-license">
            <KeyRound class="text-muted-foreground size-6" />
            <div>
                <h2 class="text-sm font-semibold">
                    {{ t('view.feed.cloud_lookup.license_required_title') }}
                </h2>
                <p class="text-muted-foreground mt-1 text-sm">
                    {{ t('view.feed.cloud_lookup.license_required_description') }}
                </p>
            </div>
            <Button variant="outline" @click="openDLCXSettings">
                {{ t('view.feed.cloud_lookup.configure_license') }}
            </Button>
        </div>

        <section class="flex flex-col gap-3 rounded-lg border p-4" aria-labelledby="cloud-lookup-input-title">
            <Label id="cloud-lookup-input-title" for="cloud-lookup-player" class="text-sm">
                {{ t('view.feed.cloud_lookup.input_label') }}
            </Label>
            <div class="flex min-w-0 flex-col items-stretch gap-2 sm:flex-row sm:items-start">
                <PlayerInput
                    input-id="cloud-lookup-player"
                    :model-value="playerInput"
                    class="min-w-0 flex-1"
                    :placeholder="t('view.feed.cloud_lookup.input_placeholder')"
                    :disabled="!dlcxAvailable || isRunning"
                    data-testid="cloud-lookup-player-input"
                    @update:model-value="onPlayerInput"
                    @select="onCandidateSelect" />
                <Button
                    class="w-full shrink-0 sm:w-auto"
                    :disabled="!canLookup"
                    data-testid="cloud-lookup-submit"
                    @click="handlePrimaryAction">
                    <LoaderCircle v-if="queryState === 'submitting'" class="size-4 animate-spin" />
                    <Search v-else class="size-4" />
                    {{
                        queryState === 'error' ? t('view.feed.cloud_lookup.retry') : t('view.feed.cloud_lookup.submit')
                    }}
                </Button>
                <Button
                    v-if="isRunning"
                    class="w-full shrink-0 sm:w-auto"
                    variant="outline"
                    data-testid="cloud-lookup-cancel"
                    @click="cancelLookup">
                    <X class="size-4" />
                    {{ t('view.feed.cloud_lookup.cancel') }}
                </Button>
            </div>
            <p class="text-muted-foreground text-xs">
                {{ t('view.feed.cloud_lookup.input_hint') }}
            </p>
        </section>

        <p v-if="queryState === 'cancelled'" class="text-muted-foreground text-sm" role="status">
            {{ t('view.feed.cloud_lookup.cancelled') }}
        </p>

        <section
            v-if="queryState === 'pending'"
            class="flex flex-col gap-3 rounded-lg border p-4"
            role="status"
            data-testid="cloud-lookup-progress">
            <div class="flex items-center gap-2 text-sm font-medium">
                <LoaderCircle class="size-4 animate-spin" />
                {{ t('view.feed.cloud_lookup.pending_title') }}
            </div>
            <dl class="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
                <div class="min-w-0">
                    <dt class="text-muted-foreground text-xs">
                        {{ t('view.feed.cloud_lookup.current_page') }}
                    </dt>
                    <dd class="font-mono text-sm" data-testid="cloud-lookup-current-page">
                        {{ progress?.current_page ?? '—' }}
                    </dd>
                    <dd class="text-muted-foreground mt-1 text-xs">
                        {{ t('view.feed.cloud_lookup.current_page_hint') }}
                    </dd>
                </div>
                <div class="min-w-0">
                    <dt class="text-muted-foreground text-xs">
                        {{ t('view.feed.cloud_lookup.oldest_seen') }}
                    </dt>
                    <dd class="break-words font-mono text-sm" data-testid="cloud-lookup-oldest-seen">
                        {{ formatTime(progress?.oldest_seen) || '—' }}
                    </dd>
                    <dd class="text-muted-foreground mt-1 text-xs">
                        {{ t('view.feed.cloud_lookup.oldest_seen_hint') }}
                    </dd>
                </div>
                <div class="min-w-0">
                    <dt class="text-muted-foreground text-xs">
                        {{ t('view.feed.cloud_lookup.new_rows') }}
                    </dt>
                    <dd class="font-mono text-sm" data-testid="cloud-lookup-new-rows">
                        {{ progress?.new_rows ?? 0 }}
                    </dd>
                    <dd class="text-muted-foreground mt-1 text-xs">
                        {{ t('view.feed.cloud_lookup.new_rows_hint') }}
                    </dd>
                </div>
            </dl>
        </section>

        <section
            v-if="queryState === 'error'"
            class="flex flex-col items-start gap-3 rounded-lg border border-destructive/40 p-4"
            role="alert"
            data-testid="cloud-lookup-error">
            <p class="text-sm">{{ errorMessage }}</p>
            <Button variant="outline" size="sm" :disabled="!dlcxAvailable" @click="handlePrimaryAction">
                {{ t('view.feed.cloud_lookup.retry') }}
            </Button>
        </section>

        <section
            v-if="queryState === 'empty'"
            class="flex flex-col items-center gap-2 rounded-lg border border-dashed p-8 text-center"
            data-testid="cloud-lookup-empty">
            <History class="text-muted-foreground size-6" />
            <h2 class="text-sm font-semibold">{{ t('view.feed.cloud_lookup.empty_title') }}</h2>
            <p class="text-muted-foreground max-w-md text-sm">
                {{ t('view.feed.cloud_lookup.empty_description') }}
            </p>
        </section>

        <template v-if="showResults">
            <section
                class="grid grid-cols-2 gap-2 sm:grid-cols-4"
                :aria-label="t('view.feed.cloud_lookup.totals_aria')">
                <div class="rounded-lg border p-3">
                    <div class="text-muted-foreground text-xs">{{ t('view.feed.cloud_lookup.pages') }}</div>
                    <div class="mt-1 font-mono text-lg" data-testid="cloud-lookup-pages">
                        {{ lookupResult.pages }}
                    </div>
                </div>
                <div class="rounded-lg border p-3">
                    <div class="text-muted-foreground text-xs">{{ t('view.feed.cloud_lookup.total_new') }}</div>
                    <div class="mt-1 font-mono text-lg" data-testid="cloud-lookup-total-new">
                        {{ lookupResult.total_new }}
                    </div>
                </div>
                <div class="rounded-lg border p-3">
                    <div class="text-muted-foreground text-xs">{{ t('view.feed.cloud_lookup.names_count') }}</div>
                    <div class="mt-1 font-mono text-lg">{{ lookupResult.names.length }}</div>
                </div>
                <div class="rounded-lg border p-3">
                    <div class="text-muted-foreground text-xs">{{ t('view.feed.cloud_lookup.likely_count') }}</div>
                    <div class="mt-1 font-mono text-lg">{{ lookupResult.likely.length }}</div>
                </div>
            </section>

            <section class="flex min-w-0 items-center gap-3 rounded-lg border p-4" data-testid="cloud-lookup-profile">
                <Avatar class="size-14 flex-none">
                    <AvatarImage v-if="profileAvatar" :src="profileAvatar" loading="lazy" />
                    <AvatarFallback><User class="text-muted-foreground size-6" /></AvatarFallback>
                </Avatar>
                <div class="min-w-0 flex-1">
                    <h2 class="truncate text-base font-semibold" data-testid="cloud-lookup-profile-name">
                        {{ profileName }}
                    </h2>
                    <p class="truncate font-mono text-xs text-muted-foreground">{{ activeUserId }}</p>
                    <p v-if="profile?.bio" class="text-muted-foreground mt-2 line-clamp-3 text-sm">
                        {{ profile.bio }}
                    </p>
                </div>
            </section>

            <section
                v-if="queryState === 'loadingHistory'"
                class="text-muted-foreground flex items-center gap-2 rounded-lg border p-4 text-sm"
                role="status">
                <LoaderCircle class="size-4 animate-spin" />
                {{ t('view.feed.cloud_lookup.history_loading') }}
            </section>

            <section v-else class="flex min-w-0 flex-col gap-3 rounded-lg border p-4">
                <h2 class="flex items-center gap-2 text-sm font-semibold">
                    <History class="size-4" />
                    {{ t('view.feed.cloud_lookup.history_title') }}
                </h2>
                <p v-if="historyEntries.length === 0" class="text-muted-foreground text-sm">
                    {{ t('view.feed.cloud_lookup.history_empty') }}
                </p>
                <ol v-else class="flex max-h-96 min-w-0 flex-col gap-1 overflow-y-auto pr-1">
                    <li
                        v-for="entry in historyEntries"
                        :key="entry.key"
                        class="relative flex min-w-0 flex-col gap-1 border-l py-1.5 pl-3 sm:flex-row sm:items-center sm:gap-3"
                        data-testid="cloud-lookup-history-entry">
                        <span class="bg-muted-foreground absolute -left-1 top-3 size-2 rounded-full" />
                        <time
                            class="text-muted-foreground shrink-0 font-mono text-xs tabular-nums"
                            :datetime="entry.startAt">
                            {{ formatTimeRange(entry) }}
                        </time>
                        <Location
                            v-if="entry.location || entry.worldId"
                            :location="entry.location || entry.worldId"
                            :hint="entry.worldName"
                            :link="Boolean(entry.location)"
                            class="min-w-0 flex-1 text-xs" />
                        <span v-else class="text-muted-foreground min-w-0 flex-1 text-xs">
                            {{ t('view.feed.cloud_lookup.unknown_location') }}
                        </span>
                        <span class="text-muted-foreground shrink-0 text-xs tabular-nums">
                            {{ timeToText(entry.durationMs, true) }}
                        </span>
                    </li>
                </ol>
            </section>

            <div class="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
                <section class="flex min-w-0 flex-col gap-3 rounded-lg border p-4">
                    <h2 class="text-sm font-semibold">{{ t('view.feed.cloud_lookup.names_title') }}</h2>
                    <p v-if="lookupResult.names.length === 0" class="text-muted-foreground text-sm">
                        {{ t('view.feed.cloud_lookup.names_empty') }}
                    </p>
                    <ul v-else class="flex flex-col gap-2">
                        <li
                            v-for="(name, index) in lookupResult.names"
                            :key="`${name.display_name}-${index}`"
                            class="min-w-0 text-sm"
                            data-testid="cloud-lookup-name">
                            <span class="font-medium">{{ name.display_name || '—' }}</span>
                            <span class="text-muted-foreground block text-xs">
                                {{ formatTime(name.first_seen) || '—' }} – {{ formatTime(name.last_seen) || '—' }}
                            </span>
                        </li>
                    </ul>
                </section>

                <section class="flex min-w-0 flex-col gap-3 rounded-lg border p-4">
                    <h2 class="text-sm font-semibold">{{ t('view.feed.cloud_lookup.likely_title') }}</h2>
                    <p v-if="lookupResult.likely.length === 0" class="text-muted-foreground text-sm">
                        {{ t('view.feed.cloud_lookup.likely_empty') }}
                    </p>
                    <ul v-else class="flex flex-col gap-1">
                        <li v-for="person in lookupResult.likely" :key="person.user_id" class="min-w-0">
                            <button
                                type="button"
                                class="hover:bg-muted flex w-full min-w-0 flex-col rounded-md px-2 py-2 text-left"
                                data-testid="cloud-lookup-likely"
                                @click="selectRelatedUser(person)">
                                <span class="truncate text-sm font-medium">
                                    {{ person.display_name || person.user_id }}
                                </span>
                                <span class="truncate font-mono text-xs text-muted-foreground">
                                    {{ person.user_id }}
                                </span>
                            </button>
                        </li>
                    </ul>
                </section>
            </div>

            <section v-if="totalEntries.length" class="rounded-lg border p-4">
                <h2 class="mb-3 text-sm font-semibold">{{ t('view.feed.cloud_lookup.totals_title') }}</h2>
                <dl class="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div v-for="item in totalEntries" :key="item.key" class="min-w-0">
                        <dt class="text-muted-foreground truncate text-xs">{{ item.label }}</dt>
                        <dd class="break-words font-mono text-sm">{{ item.value }}</dd>
                    </div>
                </dl>
            </section>
        </template>
    </div>
</template>

<script setup>
    import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue';
    import { storeToRefs } from 'pinia';
    import { useRouter } from 'vue-router';
    import { useI18n } from 'vue-i18n';

    import dayjs from 'dayjs';
    import { Cloud, Eye, History, KeyRound, LoaderCircle, Search, User, X } from 'lucide-vue-next';

    import Location from '../../components/Location.vue';
    import { Avatar, AvatarFallback, AvatarImage } from '../../components/ui/avatar';
    import { Button } from '../../components/ui/button';
    import { Label } from '../../components/ui/label';
    import { getLookupStatus, getUserHistory, triggerLookup } from '../../services/dlcxApi';
    import { normalizeDlcxHistory } from '../../services/dlcxHistory';
    import { isDLCXLicenseAvailable } from '../../services/dlcxUserCardData';
    import { timeToText } from '../../shared/utils';
    import { useDLCXSettingsStore } from '../../stores';
    import PlayerInput from '../Settings/components/PlayerInput.vue';

    const POLL_INTERVAL_MS = 4000;
    const TOTAL_LABEL_KEYS = {
        observations: 'observations',
        total_observations: 'observations',
        beacons: 'observations',
        totalBeacons: 'observations',
        worlds: 'worlds',
        total_worlds: 'worlds',
        uniqueWorlds: 'worlds',
        names: 'names',
        display_names: 'names',
        displayNames: 'names',
        likely: 'likely',
        likely_connections: 'likely',
        likelyConnections: 'likely'
    };
    const emptyResult = () => ({ names: [], likely: [], totals: {}, pages: 0, total_new: 0 });

    const { t } = useI18n();
    const router = useRouter();
    const dlcxSettingsStore = useDLCXSettingsStore();
    const { licenseKey, licenseStatus } = storeToRefs(dlcxSettingsStore);
    const dlcxAvailable = computed(() =>
        isDLCXLicenseAvailable({ licenseKey: licenseKey.value, licenseStatus: licenseStatus.value })
    );

    const playerInput = ref('');
    const selectedCandidate = ref(null);
    const activeUserId = ref('');
    const queryState = ref('idle');
    const progress = ref(null);
    const lookupResult = ref(emptyResult());
    const historyPayload = ref(null);
    const errorKind = ref('');
    const errorStage = ref('lookup');
    let requestVersion = 0;
    let pollTimer = null;
    let pageActive = true;

    const isRunning = computed(() => ['submitting', 'pending', 'loadingHistory'].includes(queryState.value));
    const canLookup = computed(
        () =>
            dlcxAvailable.value &&
            !isRunning.value &&
            Boolean(selectedCandidate.value?.usrId) &&
            playerInput.value.trim().toLowerCase() === selectedCandidate.value.usrId.toLowerCase()
    );
    const isHistoryError = computed(() => queryState.value === 'error' && errorStage.value === 'history');
    const showResults = computed(() => ['loadingHistory', 'done'].includes(queryState.value) || isHistoryError.value);
    const profile = computed(() => historyPayload.value?.user || selectedCandidate.value || null);
    const profileName = computed(
        () => profile.value?.display_name || profile.value?.displayName || profile.value?.username || activeUserId.value
    );
    const profileAvatar = computed(
        () => profile.value?.avatar_url || profile.value?.avatar || profile.value?.iconUrl || ''
    );
    const historyEntries = computed(() => normalizeDlcxHistory(historyPayload.value));
    const totalEntries = computed(() =>
        Object.entries(lookupResult.value.totals || {}).map(([key, value]) => ({
            key,
            value,
            label: totalLabel(key)
        }))
    );
    const errorMessage = computed(() => {
        if (errorKind.value === 'network') {
            return t('view.feed.cloud_lookup.network_error');
        }
        if (['unauthorized', 'forbidden', 'notConfigured'].includes(errorKind.value)) {
            return t('view.feed.cloud_lookup.authorization_error');
        }
        return t('view.feed.cloud_lookup.query_error');
    });

    function clearPollTimer() {
        if (pollTimer !== null) {
            clearTimeout(pollTimer);
            pollTimer = null;
        }
    }

    function isCurrent(userId, version) {
        return pageActive && requestVersion === version && activeUserId.value === userId;
    }

    function resetResults() {
        progress.value = null;
        lookupResult.value = emptyResult();
        historyPayload.value = null;
        errorKind.value = '';
        errorStage.value = 'lookup';
    }

    function invalidateQuery() {
        requestVersion++;
        clearPollTimer();
    }

    function onPlayerInput(value) {
        const text = String(value ?? '');
        if (text !== playerInput.value) {
            invalidateQuery();
            selectedCandidate.value = null;
            activeUserId.value = '';
            queryState.value = 'idle';
            resetResults();
        }
        playerInput.value = text;
    }

    function onCandidateSelect(candidate) {
        if (!candidate?.usrId) {
            return;
        }
        // Selecting a candidate only updates local form state; it never watches
        // the player or creates a lookup job. The explicit button does that.
        invalidateQuery();
        selectedCandidate.value = candidate;
        activeUserId.value = candidate.usrId;
        playerInput.value = candidate.usrId;
        queryState.value = 'idle';
        resetResults();
    }

    function selectRelatedUser(person) {
        if (!person?.user_id) {
            return;
        }
        onCandidateSelect({
            usrId: person.user_id,
            displayName: person.display_name || person.user_id,
            avatar: '',
            source: 'local'
        });
    }

    function preserveLookupResult(result) {
        lookupResult.value = {
            names: Array.isArray(result?.names) ? result.names : [],
            likely: Array.isArray(result?.likely) ? result.likely : [],
            totals: result?.totals && typeof result.totals === 'object' ? result.totals : {},
            pages: Number(result?.pages) || 0,
            total_new: Number(result?.total_new) || 0
        };
    }

    async function finishLookup(userId, version, result) {
        preserveLookupResult(result);
        queryState.value = 'loadingHistory';
        await loadCompleteHistory(userId, version);
    }

    async function loadCompleteHistory(userId, version) {
        try {
            const payload = await getUserHistory(userId, 200);
            if (!isCurrent(userId, version)) {
                return;
            }
            historyPayload.value = payload;
            errorKind.value = '';
            queryState.value = 'done';
        } catch (error) {
            handleQueryError(userId, version, error, 'history');
        }
    }

    function handleQueryError(userId, version, error, stage = 'lookup') {
        if (!isCurrent(userId, version)) {
            return;
        }
        clearPollTimer();
        if (error?.kind === 'notFound') {
            // Isolated users intentionally use the same empty state as missing data.
            queryState.value = 'empty';
            resetResults();
            return;
        }
        errorKind.value = error?.kind || 'server';
        errorStage.value = stage;
        queryState.value = 'error';
    }

    function handleStatus(userId, version, payload) {
        if (!isCurrent(userId, version)) {
            return;
        }
        progress.value = payload?.progress || null;
        if (payload?.status === 'done') {
            void finishLookup(userId, version, payload.result);
        } else if (payload?.status === 'none') {
            queryState.value = 'empty';
        } else if (payload?.status === 'error') {
            if (String(payload?.error || '').toLowerCase() === 'no data') {
                queryState.value = 'empty';
            } else {
                errorKind.value = 'server';
                errorStage.value = 'lookup';
                queryState.value = 'error';
            }
        } else {
            queryState.value = 'pending';
            clearPollTimer();
            pollTimer = setTimeout(() => {
                pollTimer = null;
                void pollLookup(userId, version);
            }, POLL_INTERVAL_MS);
        }
    }

    async function pollLookup(userId, version) {
        if (!isCurrent(userId, version)) {
            return;
        }
        try {
            const payload = await getLookupStatus(userId);
            handleStatus(userId, version, payload);
        } catch (error) {
            handleQueryError(userId, version, error);
        }
    }

    function handlePrimaryAction() {
        if (isHistoryError.value) {
            void retryHistory();
        } else {
            void runLookup();
        }
    }

    async function retryHistory() {
        const userId = activeUserId.value;
        if (!dlcxAvailable.value || !isHistoryError.value || !userId) {
            return;
        }
        invalidateQuery();
        const version = requestVersion;
        errorKind.value = '';
        queryState.value = 'loadingHistory';
        await loadCompleteHistory(userId, version);
    }

    async function runLookup() {
        const userId = selectedCandidate.value?.usrId;
        if (!canLookup.value || !userId) {
            return;
        }
        invalidateQuery();
        const version = requestVersion;
        activeUserId.value = userId;
        resetResults();
        queryState.value = 'submitting';
        try {
            const payload = await triggerLookup(userId);
            if (!isCurrent(userId, version)) {
                return;
            }
            if (payload?.cached) {
                await finishLookup(userId, version, payload.result);
                return;
            }
            queryState.value = 'pending';
            progress.value = payload?.progress || null;
            // A new job is checked immediately once, then at four-second intervals.
            await pollLookup(userId, version);
        } catch (error) {
            handleQueryError(userId, version, error);
        }
    }

    function cancelLookup() {
        if (!isRunning.value) {
            return;
        }
        invalidateQuery();
        queryState.value = 'cancelled';
    }

    function totalLabel(key) {
        const labelKey = TOTAL_LABEL_KEYS[key];
        return labelKey ? t(`view.feed.cloud_lookup.total_${labelKey}`) : key;
    }

    function formatTime(value) {
        const parsed = dayjs(value);
        return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm') : '';
    }

    function formatTimeRange(entry) {
        const start = dayjs(entry.startAt);
        const end = dayjs(entry.endAt);
        if (!start.isValid()) {
            return '';
        }
        if (!end.isValid() || start.valueOf() === end.valueOf()) {
            return start.format('YYYY-MM-DD HH:mm');
        }
        const endFormat = start.isSame(end, 'day') ? 'HH:mm' : 'YYYY-MM-DD HH:mm';
        return `${start.format('YYYY-MM-DD HH:mm')}–${end.format(endFormat)}`;
    }

    function openDLCXSettings() {
        router.push({ name: 'settings', query: { tab: 'dlcx' } });
    }

    watch(dlcxAvailable, (available) => {
        if (!available) {
            invalidateQuery();
            if (isRunning.value) {
                queryState.value = 'idle';
            }
        }
    });

    onActivated(() => {
        pageActive = true;
    });
    onDeactivated(() => {
        pageActive = false;
        invalidateQuery();
        if (isRunning.value) {
            queryState.value = 'idle';
        }
    });
    onBeforeUnmount(() => {
        pageActive = false;
        invalidateQuery();
    });
</script>
