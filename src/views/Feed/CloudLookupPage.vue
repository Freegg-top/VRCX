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

    <section
      class="flex flex-col gap-3 rounded-lg border p-4"
      aria-labelledby="cloud-lookup-input-title">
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
          @click="runSearch">
          <LoaderCircle v-if="queryState === 'submitting'" class="size-4 animate-spin" />
          <Search v-else class="size-4" />
          {{
            queryState === 'error'
              ? t('view.feed.cloud_lookup.retry')
              : t('view.feed.cloud_lookup.submit')
          }}
        </Button>
        <Button
          v-if="isRunning"
          class="w-full shrink-0 sm:w-auto"
          variant="outline"
          data-testid="cloud-lookup-cancel"
          @click="cancelSearch">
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
      v-if="isRunning && queryState !== 'submitting'"
      class="flex flex-col gap-3 rounded-lg border p-4"
      role="status"
      data-testid="cloud-lookup-progress">
      <div class="flex items-center gap-2 text-sm font-medium">
        <LoaderCircle class="size-4 animate-spin" />
        {{ t(searchProgressTitle) }}
      </div>
      <dl class="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
        <div class="min-w-0">
          <dt class="text-muted-foreground text-xs">
            {{ t('view.feed.cloud_lookup.current_page') }}
          </dt>
          <dd class="font-mono text-sm" data-testid="cloud-lookup-current-page">
            {{ progress?.current_page ?? '—' }}
          </dd>
        </div>
        <div class="min-w-0">
          <dt class="text-muted-foreground text-xs">
            {{ t('view.feed.cloud_lookup.oldest_seen') }}
          </dt>
          <dd class="break-words font-mono text-sm" data-testid="cloud-lookup-oldest-seen">
            {{ formatTime(progress?.oldest_seen) || '—' }}
          </dd>
        </div>
        <div class="min-w-0">
          <dt class="text-muted-foreground text-xs">
            {{ t('view.feed.cloud_lookup.new_rows') }}
          </dt>
          <dd class="font-mono text-sm" data-testid="cloud-lookup-new-rows">
            {{ progress?.new_rows ?? 0 }}
          </dd>
        </div>
      </dl>
    </section>

    <section
      v-if="queryState === 'error'"
      class="flex flex-col items-start gap-3 rounded-lg border border-destructive/40 p-4"
      role="alert"
      data-testid="cloud-lookup-error">
      <p class="text-sm">{{ searchErrorMessage }}</p>
      <Button variant="outline" size="sm" :disabled="!dlcxAvailable" @click="runSearch">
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
        class="flex min-w-0 items-center gap-3 rounded-lg border p-4"
        data-testid="cloud-lookup-profile">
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

      <section v-if="showHistory" class="flex min-w-0 flex-col gap-3 rounded-lg border p-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="flex items-center gap-2 text-sm font-semibold">
            <History class="size-4" />
            {{ t('view.feed.cloud_lookup.history_title') }}
          </h2>
          <span
            v-if="historyInitialized"
            class="text-muted-foreground font-mono text-xs"
            data-testid="cloud-lookup-history-count">
            {{ t('view.feed.cloud_lookup.history_loaded', { count: historyEntries.length }) }}
          </span>
        </div>
        <p v-if="historyArchive === 'offline'" class="text-muted-foreground text-xs" role="status">
          {{ t('view.feed.cloud_lookup.archive_offline') }}
        </p>
        <p
          v-if="historyLoading && historyEntries.length === 0"
          class="text-muted-foreground flex items-center gap-2 text-sm"
          role="status"
          data-testid="cloud-lookup-history-loading">
          <LoaderCircle class="size-4 animate-spin" />
          {{ t('view.feed.cloud_lookup.history_loading') }}
        </p>
        <p
          v-else-if="historyEntries.length === 0"
          class="text-muted-foreground text-sm"
          data-testid="cloud-lookup-history-empty">
          {{ t('view.feed.cloud_lookup.history_empty') }}
        </p>
        <ol v-else class="flex min-w-0 flex-col gap-2">
          <li
            v-for="(entry, index) in historyEntries"
            :key="entry.id ?? `${index}-${entry.at || entry.detected_at || ''}`"
            class="relative flex min-w-0 flex-col gap-2 rounded-md border p-3"
            data-testid="cloud-lookup-history-entry">
            <Location
              v-if="entryLocation(entry)"
              :location="entryLocation(entry)"
              :hint="entry.world_name || entry.worldName || entry.world?.name"
              :link="Boolean(entry.location)"
              class="min-w-0 text-xs" />
            <span v-else class="text-muted-foreground text-xs">
              {{ t('view.feed.cloud_lookup.unknown_location') }}
            </span>
            <dl class="grid min-w-0 grid-cols-1 gap-2 text-xs sm:grid-cols-2">
              <div class="min-w-0">
                <dt class="text-muted-foreground">{{ t('view.feed.cloud_lookup.instance') }}</dt>
                <dd class="break-all font-mono" data-testid="cloud-lookup-history-instance">
                  {{ entry.instance_id || entry.location || '—' }}
                </dd>
              </div>
              <div v-if="accessRegion(entry)" class="min-w-0">
                <dt class="text-muted-foreground">
                  {{ t('view.feed.cloud_lookup.access_region') }}
                </dt>
                <dd class="break-all font-mono" data-testid="cloud-lookup-history-region">
                  {{ accessRegion(entry) }}
                </dd>
              </div>
              <div class="min-w-0">
                <dt class="text-muted-foreground">{{ t('view.feed.cloud_lookup.recorded') }}</dt>
                <dd>
                  <time
                    class="font-mono tabular-nums"
                    :datetime="recordedAt(entry)"
                    data-testid="cloud-lookup-history-recorded">
                    {{ formatTime(recordedAt(entry)) || '—' }}
                  </time>
                </dd>
              </div>
              <div v-if="entry.raw?.platform" class="min-w-0">
                <dt class="text-muted-foreground">{{ t('view.feed.cloud_lookup.platform') }}</dt>
                <dd class="break-all font-mono" data-testid="cloud-lookup-history-platform">
                  {{ entry.raw.platform }}
                </dd>
              </div>
              <div v-if="entry.raw?.client" class="min-w-0">
                <dt class="text-muted-foreground">{{ t('view.feed.cloud_lookup.client') }}</dt>
                <dd class="break-all font-mono" data-testid="cloud-lookup-history-client">
                  {{ entry.raw.client }}
                </dd>
              </div>
            </dl>
            <details class="min-w-0 text-xs" data-testid="cloud-lookup-history-details">
              <summary class="text-muted-foreground cursor-pointer">
                {{ t('view.feed.cloud_lookup.details') }}
              </summary>
              <pre
                class="bg-muted mt-2 max-h-64 overflow-auto rounded-md p-2 whitespace-pre-wrap break-all"
                >{{ formatDetails(entry) }}</pre>
            </details>
          </li>
        </ol>

        <div
          v-if="historyErrorKind"
          class="flex flex-col items-start gap-2 rounded-md border border-destructive/40 p-3"
          role="alert"
          data-testid="cloud-lookup-history-error">
          <p class="text-sm">{{ historyErrorMessage }}</p>
          <Button
            variant="outline"
            size="sm"
            :disabled="historyLoading || loadingMore"
            @click="retryHistory">
            {{ t('view.feed.cloud_lookup.retry') }}
          </Button>
        </div>
        <Button
          v-if="showLoadMore"
          variant="outline"
          class="self-center"
          :disabled="loadingMore || historyLoading"
          data-testid="cloud-lookup-load-more"
          @click="loadMoreHistory">
          <LoaderCircle v-if="loadingMore" class="size-4 animate-spin" />
          {{
            loadingMore
              ? t('view.feed.cloud_lookup.history_loading_more')
              : t('view.feed.cloud_lookup.load_more')
          }}
        </Button>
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
  import { createSearch, getSearchStatus, getUserHistory } from '../../services/dlcxApi';
  import { isDLCXLicenseAvailable } from '../../services/dlcxUserCardData';
  import { useDLCXSettingsStore } from '../../stores';
  import PlayerInput from '../Settings/components/PlayerInput.vue';

  const POLL_INTERVAL_MS = 2000;
  const HISTORY_PAGE_SIZE = 200;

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
  const searchId = ref('');
  const searchErrorKind = ref('');
  const historyEntries = ref([]);
  const historyUser = ref(null);
  const historyArchive = ref('');
  const historyHasMore = ref(false);
  const historyNextCursor = ref(null);
  const historyInitialized = ref(false);
  const historyLoading = ref(false);
  const loadingMore = ref(false);
  const historyErrorKind = ref('');
  const hasSearchResult = ref(false);
  const searchStartedFromEmpty = ref(false);
  let requestVersion = 0;
  let pollTimer = null;
  let pageActive = true;

  const isRunning = computed(() => ['submitting', 'pending', 'partial'].includes(queryState.value));
  const canLookup = computed(
    () =>
      dlcxAvailable.value &&
      !isRunning.value &&
      Boolean(selectedCandidate.value?.usrId) &&
      playerInput.value.trim().toLowerCase() === selectedCandidate.value.usrId.toLowerCase()
  );
  const showResults = computed(
    () =>
      Boolean(activeUserId.value) &&
      !['idle', 'empty'].includes(queryState.value) &&
      (queryState.value !== 'cancelled' || historyInitialized.value || hasSearchResult.value)
  );
  const showHistory = computed(
    () =>
      hasSearchResult.value ||
      historyInitialized.value ||
      historyLoading.value ||
      Boolean(historyErrorKind.value)
  );
  const showLoadMore = computed(
    () => historyInitialized.value && historyHasMore.value && !historyErrorKind.value
  );
  const searchProgressTitle = computed(() =>
    historyEntries.value.length > 0
      ? 'view.feed.cloud_lookup.background_completion'
      : 'view.feed.cloud_lookup.pending_title'
  );
  const profile = computed(() => historyUser.value || selectedCandidate.value || null);
  const profileName = computed(
    () =>
      profile.value?.display_name ||
      profile.value?.displayName ||
      profile.value?.username ||
      activeUserId.value
  );
  const profileAvatar = computed(
    () => profile.value?.avatar_url || profile.value?.avatar || profile.value?.iconUrl || ''
  );
  const searchErrorMessage = computed(() => errorMessage(searchErrorKind.value));
  const historyErrorMessage = computed(() => errorMessage(historyErrorKind.value));

  function errorMessage(kind) {
    if (kind === 'network') {
      return t('view.feed.cloud_lookup.network_error');
    }
    if (['unauthorized', 'forbidden', 'notConfigured'].includes(kind)) {
      return t('view.feed.cloud_lookup.authorization_error');
    }
    return t('view.feed.cloud_lookup.query_error');
  }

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
    searchId.value = '';
    searchErrorKind.value = '';
    historyEntries.value = [];
    historyUser.value = null;
    historyArchive.value = '';
    historyHasMore.value = false;
    historyNextCursor.value = null;
    historyInitialized.value = false;
    historyLoading.value = false;
    loadingMore.value = false;
    historyErrorKind.value = '';
    hasSearchResult.value = false;
    searchStartedFromEmpty.value = false;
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
    // Candidate selection is local-only. The explicit Search button creates the search.
    invalidateQuery();
    selectedCandidate.value = candidate;
    activeUserId.value = candidate.usrId;
    playerInput.value = candidate.usrId;
    queryState.value = 'idle';
    resetResults();
  }

  function normalizeNextCursor(cursor) {
    if (
      cursor?.at === null ||
      cursor?.at === undefined ||
      cursor?.location === null ||
      cursor?.location === undefined
    ) {
      return null;
    }
    return { at: String(cursor.at), location: String(cursor.location) };
  }

  function applySearchResult(result) {
    if (result === null || result === undefined) {
      return;
    }
    hasSearchResult.value = true;
    if (Object.prototype.hasOwnProperty.call(result, 'user')) {
      historyUser.value = result.user;
    }
    const rows = Array.isArray(result) ? result : result?.history;
    if (Array.isArray(rows)) {
      // Keep source order and every source row. Grouping belongs to the backend.
      historyEntries.value = rows.slice();
      historyNextCursor.value = normalizeNextCursor(result?.next_cursor);
      historyHasMore.value =
        result?.has_more === true &&
        (historyNextCursor.value !== null || rows.length >= HISTORY_PAGE_SIZE);
    }
    if (typeof result?.archive === 'string') {
      historyArchive.value = result.archive;
    }
  }

  function applyHistoryPayload(payload, append) {
    const rows = Array.isArray(payload?.history) ? payload.history : [];
    historyEntries.value = append ? historyEntries.value.concat(rows) : rows.slice();
    if (Object.prototype.hasOwnProperty.call(payload || {}, 'user')) {
      historyUser.value = payload.user;
    }
    historyArchive.value = typeof payload?.archive === 'string' ? payload.archive : '';
    historyNextCursor.value = normalizeNextCursor(payload?.next_cursor);
    historyHasMore.value =
      payload?.has_more === true &&
      (historyNextCursor.value !== null || rows.length >= HISTORY_PAGE_SIZE);
    historyInitialized.value = true;
    historyErrorKind.value = '';
  }

  async function loadInitialHistory(userId, version) {
    if (!isCurrent(userId, version) || historyLoading.value || loadingMore.value) {
      return;
    }
    historyLoading.value = true;
    historyErrorKind.value = '';
    try {
      const payload = await getUserHistory(userId, HISTORY_PAGE_SIZE, 0);
      if (!isCurrent(userId, version)) {
        return;
      }
      applyHistoryPayload(payload, false);
    } catch (error) {
      if (!isCurrent(userId, version)) {
        return;
      }
      historyErrorKind.value = error?.kind || 'server';
    } finally {
      if (isCurrent(userId, version)) {
        historyLoading.value = false;
      }
    }
  }

  async function loadMoreHistory() {
    const userId = activeUserId.value;
    const version = requestVersion;
    if (
      !isCurrent(userId, version) ||
      !historyInitialized.value ||
      !historyHasMore.value ||
      historyLoading.value ||
      loadingMore.value
    ) {
      return;
    }
    loadingMore.value = true;
    historyErrorKind.value = '';
    const page = historyNextCursor.value || historyEntries.value.length;
    try {
      const payload = await getUserHistory(userId, HISTORY_PAGE_SIZE, page);
      if (!isCurrent(userId, version)) {
        return;
      }
      applyHistoryPayload(payload, true);
    } catch (error) {
      if (!isCurrent(userId, version)) {
        return;
      }
      // Existing rows and the current cursor/offset remain intact for an explicit retry.
      historyErrorKind.value = error?.kind || 'server';
    } finally {
      if (isCurrent(userId, version)) {
        loadingMore.value = false;
      }
    }
  }

  function retryHistory() {
    if (historyLoading.value || loadingMore.value) {
      return;
    }
    if (historyInitialized.value) {
      void loadMoreHistory();
    } else {
      void loadInitialHistory(activeUserId.value, requestVersion);
    }
  }

  function handleSearchError(userId, version, error) {
    if (!isCurrent(userId, version)) {
      return;
    }
    clearPollTimer();
    if (error?.kind === 'notFound') {
      queryState.value = 'empty';
      resetResults();
      return;
    }
    searchErrorKind.value = error?.kind || 'server';
    queryState.value = 'error';
  }

  function schedulePoll(userId, version) {
    clearPollTimer();
    pollTimer = setTimeout(() => {
      pollTimer = null;
      void pollSearch(userId, version);
    }, POLL_INTERVAL_MS);
  }

  function handleStatus(userId, version, payload) {
    if (!isCurrent(userId, version)) {
      return;
    }
    progress.value = payload?.progress || null;
    if (payload?.status === 'partial') {
      if (searchStartedFromEmpty.value) {
        applySearchResult(payload.result);
      }
      queryState.value = 'partial';
      schedulePoll(userId, version);
      return;
    }
    if (payload?.status === 'done') {
      const needsCanonicalHistory = searchStartedFromEmpty.value;
      if (needsCanonicalHistory) {
        applySearchResult(payload.result);
      }
      searchStartedFromEmpty.value = false;
      queryState.value = 'done';
      clearPollTimer();
      if (needsCanonicalHistory) {
        void loadInitialHistory(userId, version);
      }
      return;
    }
    if (payload?.status === 'error') {
      const hasResult = payload?.result !== null && payload?.result !== undefined;
      const hasVisibleRows = historyEntries.value.length > 0;
      if (hasResult && searchStartedFromEmpty.value) {
        // A failed search can still provide the first visible rows for an empty initial page.
        applySearchResult(payload.result);
      }
      const noData = String(payload?.error || '').toLowerCase() === 'no data';
      if (!hasResult && noData && !hasVisibleRows) {
        queryState.value = 'empty';
        resetResults();
      } else if (noData && hasVisibleRows) {
        queryState.value = 'done';
      } else {
        searchErrorKind.value = 'server';
        queryState.value = 'error';
      }
      clearPollTimer();
      return;
    }
    queryState.value = 'pending';
    schedulePoll(userId, version);
  }

  async function pollSearch(userId, version) {
    const id = searchId.value;
    if (!isCurrent(userId, version) || !id) {
      return;
    }
    try {
      const payload = await getSearchStatus(id);
      handleStatus(userId, version, payload);
    } catch (error) {
      handleSearchError(userId, version, error);
    }
  }

  async function runSearch() {
    const userId = selectedCandidate.value?.usrId;
    if (!canLookup.value || !userId) {
      return;
    }
    invalidateQuery();
    const version = requestVersion;
    activeUserId.value = userId;
    resetResults();
    queryState.value = 'submitting';
    historyLoading.value = true;
    try {
      // The small history request is always first so existing records appear in seconds.
      const historyPayload = await getUserHistory(userId, HISTORY_PAGE_SIZE, 0);
      if (!isCurrent(userId, version)) {
        return;
      }
      applyHistoryPayload(historyPayload, false);
      historyLoading.value = false;
      const shouldCreateSearch =
        historyPayload?.has_more === true || historyEntries.value.length === 0;
      if (!shouldCreateSearch) {
        queryState.value = 'done';
        return;
      }

      searchStartedFromEmpty.value = historyEntries.value.length === 0;
      const payload = await createSearch(userId);
      if (!isCurrent(userId, version)) {
        return;
      }
      if (!payload?.search_id) {
        searchErrorKind.value = 'server';
        queryState.value = 'error';
        return;
      }
      searchId.value = String(payload.search_id);
      queryState.value = 'pending';
      schedulePoll(userId, version);
    } catch (error) {
      if (isCurrent(userId, version)) {
        historyLoading.value = false;
      }
      handleSearchError(userId, version, error);
    }
  }

  function cancelSearch() {
    if (!isRunning.value) {
      return;
    }
    invalidateQuery();
    queryState.value = 'cancelled';
  }

  function recordedAt(entry) {
    return entry?.at || entry?.detected_at || '';
  }

  function entryLocation(entry) {
    return entry?.location || entry?.instance_id || entry?.world_id || '';
  }

  function accessRegion(entry) {
    return (
      entry?.raw?.access_region || entry?.raw?.region || entry?.access_region || entry?.region || ''
    );
  }

  function formatDetails(entry) {
    return JSON.stringify(entry?.raw ?? entry, null, 2);
  }

  function formatTime(value) {
    const parsed = dayjs(value);
    return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm') : '';
  }

  function openDLCXSettings() {
    router.push({ name: 'settings', query: { tab: 'dlcx' } });
  }

  watch(dlcxAvailable, (available) => {
    if (!available) {
      invalidateQuery();
      historyLoading.value = false;
      loadingMore.value = false;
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
    historyLoading.value = false;
    loadingMore.value = false;
    if (isRunning.value) {
      queryState.value = 'idle';
    }
  });
  onBeforeUnmount(() => {
    pageActive = false;
    invalidateQuery();
  });
</script>
