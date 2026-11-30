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
        class="flex min-w-0 items-start gap-3 rounded-lg border p-4"
        data-testid="cloud-lookup-profile">
        <button
          type="button"
          class="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          :aria-label="t('view.feed.cloud_lookup.open_profile', { name: profileName })"
          data-testid="cloud-lookup-profile-avatar"
          @click="openProfile">
          <Avatar class="size-14">
            <AvatarImage v-if="profileAvatar" :src="profileAvatar" loading="lazy" />
            <AvatarFallback><User class="text-muted-foreground size-6" /></AvatarFallback>
          </Avatar>
        </button>
        <div class="min-w-0 flex-1">
          <h2 class="text-base font-semibold">
            <button
              type="button"
              class="block max-w-full truncate text-left align-top hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              :aria-label="t('view.feed.cloud_lookup.open_profile', { name: profileName })"
              data-testid="cloud-lookup-profile-name"
              @click="openProfile">
              {{ profileName }}
            </button>
          </h2>
          <p class="break-all font-mono text-xs text-muted-foreground">{{ activeUserId }}</p>
          <p v-if="profile?.bio" class="text-muted-foreground mt-2 line-clamp-3 text-sm">
            {{ profile.bio }}
          </p>
        </div>
      </section>

      <section
        v-if="previousNames.length > 0"
        class="flex min-w-0 flex-col gap-3 rounded-lg border p-4"
        aria-labelledby="cloud-lookup-previous-names-title"
        data-testid="cloud-lookup-previous-names">
        <div>
          <h2 id="cloud-lookup-previous-names-title" class="text-sm font-semibold">
            {{ t('view.feed.cloud_lookup.previous_names_title') }}
          </h2>
          <p class="text-muted-foreground mt-1 text-xs">
            {{ t('view.feed.cloud_lookup.previous_names_description') }}
          </p>
        </div>
        <ul class="flex min-w-0 flex-col gap-2">
          <li
            v-for="(name, index) in previousNames"
            :key="`${name.display_name}-${index}`"
            class="flex min-w-0 flex-col gap-1 rounded-md bg-muted/40 p-3 text-xs"
            data-testid="cloud-lookup-previous-name">
            <span class="break-words text-sm font-medium">{{ name.display_name }}</span>
            <span
              class="text-muted-foreground break-words font-mono tabular-nums"
              data-testid="cloud-lookup-previous-name-period">
              {{ formatPreviousNamePeriod(name) }}
            </span>
            <span class="text-muted-foreground">
              {{
                t('view.feed.cloud_lookup.previous_name_observations', {
                  count: name.observations || 0
                })
              }}
            </span>
          </li>
        </ul>
      </section>

      <section
        v-if="showHistory"
        class="flex min-w-0 flex-col rounded-lg border p-4"
        aria-labelledby="cloud-lookup-history-title">
        <h2 id="cloud-lookup-history-title" class="min-w-0 text-sm font-semibold">
          <button
            type="button"
            class="flex min-h-6 w-full min-w-0 items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-controls="cloud-lookup-history-content"
            :aria-expanded="historyExpanded"
            :aria-label="
              t(
                historyExpanded
                  ? 'view.feed.cloud_lookup.collapse_history'
                  : 'view.feed.cloud_lookup.expand_history'
              )
            "
            data-testid="cloud-lookup-history-toggle"
            @click="historyExpanded = !historyExpanded">
            <span class="flex min-w-0 flex-1 items-center gap-2">
              <History class="size-4 shrink-0" aria-hidden="true" />
              <span class="truncate">
                {{ t('view.feed.cloud_lookup.history_title') }}
              </span>
            </span>
            <span class="flex shrink-0 items-center gap-2">
              <span
                v-if="historyInitialized"
                class="text-muted-foreground max-w-32 truncate whitespace-nowrap font-mono text-xs"
                data-testid="cloud-lookup-history-count">
                {{ t('view.feed.cloud_lookup.history_loaded', { count: historyEntries.length }) }}
              </span>
              <ChevronDown
                class="text-muted-foreground size-4 transition-transform duration-200"
                :class="{ 'rotate-180': historyExpanded }"
                aria-hidden="true" />
            </span>
          </button>
        </h2>

        <div
          v-show="historyExpanded"
          id="cloud-lookup-history-content"
          class="mt-3 flex min-w-0 flex-col gap-3">
          <p
            v-if="historyArchive === 'offline'"
            class="text-muted-foreground text-xs"
            role="status">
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
              v-for="segment in historySegments"
              :key="segment.key"
              class="relative flex min-w-0 flex-col gap-3 rounded-md border p-3"
              data-testid="cloud-lookup-history-entry">
              <Location
                v-if="entryLocation(segment)"
                :location="entryLocation(segment)"
                :hint="segment.worldName"
                :link="Boolean(segment.location)"
                class="min-w-0 text-xs" />
              <span v-else class="text-muted-foreground text-xs">
                {{ t('view.feed.cloud_lookup.unknown_location') }}
              </span>
              <div class="min-w-0 text-xs">
                <p class="text-muted-foreground">
                  {{ t('view.feed.cloud_lookup.observed_period') }}
                </p>
                <p
                  class="break-words font-mono tabular-nums"
                  data-testid="cloud-lookup-history-period">
                  {{ formatSegmentPeriod(segment) }}
                </p>
              </div>
              <details class="min-w-0 text-xs" data-testid="cloud-lookup-segment-details">
                <summary class="cursor-pointer break-words">
                  {{
                    t('view.feed.cloud_lookup.segment_observations', {
                      count: segment.observations.length
                    })
                  }}
                </summary>
                <ol class="mt-2 flex min-w-0 flex-col gap-2">
                  <li
                    v-for="(entry, observationIndex) in segment.observations"
                    :key="`${segment.key}-${observationIndex}`"
                    class="flex min-w-0 flex-col gap-2 rounded-md bg-muted/30 p-2"
                    data-testid="cloud-lookup-history-observation">
                    <dl class="grid min-w-0 grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                      <div class="min-w-0">
                        <dt class="text-muted-foreground">
                          {{ t('view.feed.cloud_lookup.instance') }}
                        </dt>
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
                        <dt class="text-muted-foreground">
                          {{ t('view.feed.cloud_lookup.recorded') }}
                        </dt>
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
                        <dt class="text-muted-foreground">
                          {{ t('view.feed.cloud_lookup.platform') }}
                        </dt>
                        <dd class="break-all font-mono" data-testid="cloud-lookup-history-platform">
                          {{ entry.raw.platform }}
                        </dd>
                      </div>
                      <div v-if="entry.raw?.client" class="min-w-0">
                        <dt class="text-muted-foreground">
                          {{ t('view.feed.cloud_lookup.client') }}
                        </dt>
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
                        class="bg-muted mt-2 max-h-64 max-w-full overflow-auto rounded-md p-2 whitespace-pre-wrap break-all"
                        >{{ formatDetails(entry) }}</pre>
                    </details>
                  </li>
                </ol>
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
        </div>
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
  import {
    ChevronDown,
    Cloud,
    Eye,
    History,
    KeyRound,
    LoaderCircle,
    Search,
    User,
    X
  } from 'lucide-vue-next';

  import Location from '../../components/Location.vue';
  import { showUserDialog } from '../../coordinators/userCoordinator';
  import { Avatar, AvatarFallback, AvatarImage } from '../../components/ui/avatar';
  import { Button } from '../../components/ui/button';
  import { Label } from '../../components/ui/label';
  import { createSearch, getSearchStatus, getUserHistory } from '../../services/dlcxApi';
  import { normalizeDlcxHistory } from '../../services/dlcxHistory';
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
  const previousNameEntries = ref([]);
  const historyUser = ref(null);
  const historyArchive = ref('');
  const historyHasMore = ref(false);
  const historyNextCursor = ref(null);
  const historyPageCount = ref(0);
  const historyInitialized = ref(false);
  const historyLoading = ref(false);
  const loadingMore = ref(false);
  const historyErrorKind = ref('');
  const historyFailedOperation = ref('');
  const historyExpanded = ref(true);
  const hasSearchResult = ref(false);
  let canonicalRefreshPending = false;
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
  const historySegments = computed(() => normalizeDlcxHistory(historyEntries.value));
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
  const previousNames = computed(() => {
    const currentName = String(profileName.value || '').trim().toLowerCase();
    const seen = new Set(currentName ? [currentName] : []);
    const names = [];
    for (const entry of previousNameEntries.value) {
      const displayName = String(entry?.display_name || '').trim();
      const key = displayName.toLowerCase();
      if (!displayName || seen.has(key)) {
        continue;
      }
      seen.add(key);
      names.push({ ...entry, display_name: displayName });
    }
    return names;
  });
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
    previousNameEntries.value = [];
    historyUser.value = null;
    historyArchive.value = '';
    historyHasMore.value = false;
    historyNextCursor.value = null;
    historyPageCount.value = 0;
    historyInitialized.value = false;
    historyLoading.value = false;
    loadingMore.value = false;
    historyErrorKind.value = '';
    historyFailedOperation.value = '';
    historyExpanded.value = true;
    hasSearchResult.value = false;
    canonicalRefreshPending = false;
  }

  function invalidateQuery() {
    requestVersion++;
    canonicalRefreshPending = false;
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

  function applyPreviousNames(payload) {
    if (!Object.prototype.hasOwnProperty.call(payload || {}, 'previous_names')) {
      return;
    }
    previousNameEntries.value = Array.isArray(payload.previous_names) ? payload.previous_names : [];
  }

  function applySearchResult(result, replaceRows = true) {
    if (result === null || result === undefined) {
      return;
    }
    hasSearchResult.value = true;
    if (result.user !== null && result.user !== undefined) {
      historyUser.value = result.user;
    }
    applyPreviousNames(result);
    const rows = Array.isArray(result) ? result : result?.history;
    if (replaceRows && Array.isArray(rows)) {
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

  function historyRowKey(entry) {
    return `${entry?.at || entry?.detected_at || ''}\0${entry?.location || ''}`;
  }

  function mergeHistoryRows(primaryRows, secondaryRows) {
    const seen = new Set();
    return primaryRows.concat(secondaryRows).filter((entry) => {
      const key = historyRowKey(entry);
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }

  function requireHistoryRows(payload) {
    if (!Array.isArray(payload?.history)) {
      const error = new Error('History payload is missing its history array.');
      error.kind = 'server';
      throw error;
    }
    return payload;
  }

  function applyHistoryPayload(payload, append, mergeLoadedPages = false) {
    const rows = payload.history;
    const existingRows = historyEntries.value;
    historyEntries.value = mergeLoadedPages
      ? mergeHistoryRows(rows, existingRows)
      : append
        ? mergeHistoryRows(existingRows, rows)
        : rows.slice();
    if (payload.user !== null && payload.user !== undefined) {
      historyUser.value = payload.user;
    }
    applyPreviousNames(payload);
    if (typeof payload.archive === 'string') {
      historyArchive.value = payload.archive;
    }
    if (!mergeLoadedPages) {
      historyNextCursor.value = normalizeNextCursor(payload.next_cursor);
      historyHasMore.value =
        payload.has_more === true &&
        (historyNextCursor.value !== null || rows.length >= HISTORY_PAGE_SIZE);
      historyPageCount.value = append ? historyPageCount.value + 1 : 1;
    }
    historyInitialized.value = true;
    historyErrorKind.value = '';
    historyFailedOperation.value = '';
  }

  async function loadInitialHistory(userId, version) {
    if (!isCurrent(userId, version) || historyLoading.value || loadingMore.value) {
      return;
    }
    const mergeLoadedPages = historyPageCount.value > 1;
    historyLoading.value = true;
    historyErrorKind.value = '';
    try {
      const payload = await getUserHistory(userId, HISTORY_PAGE_SIZE, 0);
      if (!isCurrent(userId, version)) {
        return;
      }
      applyHistoryPayload(requireHistoryRows(payload), false, mergeLoadedPages);
    } catch (error) {
      if (!isCurrent(userId, version)) {
        return;
      }
      historyFailedOperation.value = 'initial';
      historyErrorKind.value = error?.kind || 'server';
    } finally {
      if (isCurrent(userId, version)) {
        historyLoading.value = false;
        if (canonicalRefreshPending) {
          requestCanonicalHistory(userId, version);
        }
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
      applyHistoryPayload(requireHistoryRows(payload), true);
    } catch (error) {
      if (!isCurrent(userId, version)) {
        return;
      }
      // Existing rows and the current cursor/offset remain intact for an explicit retry.
      historyFailedOperation.value = 'more';
      historyErrorKind.value = error?.kind || 'server';
    } finally {
      if (isCurrent(userId, version)) {
        loadingMore.value = false;
        if (canonicalRefreshPending) {
          requestCanonicalHistory(userId, version);
        }
      }
    }
  }

  function requestCanonicalHistory(userId, version) {
    if (!isCurrent(userId, version)) {
      return;
    }
    if (historyLoading.value || loadingMore.value) {
      canonicalRefreshPending = true;
      return;
    }
    canonicalRefreshPending = false;
    void loadInitialHistory(userId, version);
  }

  function retryHistory() {
    if (historyLoading.value || loadingMore.value) {
      return;
    }
    if (historyFailedOperation.value === 'more' && historyInitialized.value) {
      void loadMoreHistory();
    } else {
      void loadInitialHistory(activeUserId.value, requestVersion);
    }
  }

  function handleSearchError(userId, version, error, allowNotFoundEmpty = false) {
    if (!isCurrent(userId, version)) {
      return;
    }
    clearPollTimer();
    if (allowNotFoundEmpty && error?.kind === 'notFound') {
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
      applySearchResult(payload.result, historyEntries.value.length === 0);
      queryState.value = 'partial';
      schedulePoll(userId, version);
      return;
    }
    if (payload?.status === 'done') {
      queryState.value = 'done';
      clearPollTimer();
      // Search results are provisional; every completed search reloads canonical history.
      requestCanonicalHistory(userId, version);
      return;
    }
    if (payload?.status === 'error') {
      const hasResult = payload?.result !== null && payload?.result !== undefined;
      const hasVisibleRows = historyEntries.value.length > 0;
      if (hasResult) {
        // Partial data may fill an empty first page, but never replaces existing local records.
        applySearchResult(payload.result, !hasVisibleRows);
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
      applyHistoryPayload(requireHistoryRows(historyPayload), false);
      historyLoading.value = false;
      // An explicit search always requests a cloud refresh, even for a short complete local page.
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
      handleSearchError(userId, version, error, true);
    }
  }

  function cancelSearch() {
    if (!isRunning.value) {
      return;
    }
    invalidateQuery();
    historyLoading.value = false;
    loadingMore.value = false;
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
    if (value === null || value === undefined || value === '') {
      return '';
    }
    const parsed = dayjs(value);
    return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm') : '';
  }

  function formatSegmentPeriod(segment) {
    const start = formatTime(segment?.startAt) || '—';
    const end = formatTime(segment?.endAt) || '—';
    return start === end
      ? start
      : t('view.feed.cloud_lookup.observed_period_range', { start, end });
  }

  function formatPreviousNamePeriod(name) {
    const start = formatTime(name?.first_seen);
    const end = formatTime(name?.last_seen);
    if (!start && !end) {
      return '—';
    }
    return t('view.feed.cloud_lookup.previous_name_period', {
      start: start || '—',
      end: end || '—'
    });
  }

  function openProfile() {
    if (activeUserId.value) {
      showUserDialog(activeUserId.value);
    }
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
