<template>
  <Item
    variant="outline"
    size="sm"
    class="min-w-0 flex-col items-stretch gap-0 overflow-hidden p-0"
    :data-testid="`cloud-lookup-target-${userId}`">
    <div
      class="flex min-w-0 flex-wrap items-start rounded-md px-3 py-3"
      :data-testid="`cloud-lookup-target-header-${userId}`">
      <div class="flex min-w-0 flex-1 items-start gap-3">
        <ItemMedia class="size-10 flex-none">
          <button
            type="button"
            class="size-10 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :aria-label="t('view.feed.cloud_lookup.open_profile', { name: displayName })"
            :data-testid="`cloud-lookup-target-avatar-${userId}`"
            @click.stop="openProfile">
            <Avatar class="size-full">
              <AvatarImage v-if="profileAvatar" :src="profileAvatar" loading="lazy" />
              <AvatarFallback><User class="text-muted-foreground size-5" /></AvatarFallback>
            </Avatar>
          </button>
        </ItemMedia>
        <ItemContent class="min-w-0 flex-1 gap-1">
          <ItemTitle class="flex max-w-full min-w-0 flex-wrap items-center gap-1.5">
            <button
              type="button"
              class="min-w-0 truncate text-left font-medium hover:underline"
              :data-testid="`cloud-lookup-target-name-${userId}`"
              @click.stop="openProfile">
              {{ displayName }}
            </button>
            <span
              v-if="cachedUser?.$trustLevel"
              class="shrink-0 text-xs font-normal"
              :class="randomUserColours ? cachedUser.$trustClass : ''"
              :style="randomUserColours ? undefined : { color: cachedUser.$userColour }">
              {{ cachedUser.$trustLevel }}
            </span>
            <span
              v-for="language in cachedUser?.$languages || []"
              :key="language.key"
              class="flags shrink-0"
              :class="languageClass(language.key)"
              :title="language.value" />
          </ItemTitle>
          <ItemDescription class="break-all font-mono text-xs!">{{ userId }}</ItemDescription>
          <p
            v-if="isRunning"
            class="text-muted-foreground flex min-h-6 items-center gap-2 text-xs"
            role="status"
            :data-testid="`cloud-lookup-search-progress-${userId}`">
            <LoaderCircle class="size-3.5 animate-spin" />
            {{ t('view.feed.cloud_lookup.search_pending') }}
            <button type="button" class="underline" @click.stop="cancelSearch">
              {{ t('view.feed.cloud_lookup.cancel') }}
            </button>
          </p>
        </ItemContent>
      </div>
      <ItemActions
        class="mt-2 flex w-full flex-none flex-wrap items-center justify-end gap-2 sm:mt-0 sm:w-auto sm:self-center sm:pl-2">
        <Button
          variant="outline"
          size="sm"
          class="min-h-6"
          :disabled="!available || quotaLoading || isRunning"
          :data-testid="`cloud-lookup-backfill-${userId}`"
          @click.stop="startSearch">
          <LoaderCircle v-if="quotaLoading" class="size-4 animate-spin" />
          <Cloud v-else class="size-4" />
          {{ t('view.feed.cloud_lookup.backfill') }}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          class="size-8 px-0"
          :aria-label="t('view.feed.cloud_lookup.remove_target', { name: displayName })"
          :data-testid="`cloud-lookup-remove-${userId}`"
          @click.stop="confirmRemove">
          <X class="size-4" />
        </Button>
      </ItemActions>
    </div>

    <div
      v-if="searchErrorKind"
      class="mx-3 mb-3 flex flex-col items-start gap-2 rounded-md border border-destructive/40 p-3"
      role="alert"
      :data-testid="`cloud-lookup-search-error-${userId}`">
      <p class="text-sm">{{ searchErrorMessage }}</p>
      <Button
        v-if="canContinueSearch"
        variant="outline"
        size="sm"
        class="min-h-6"
        :data-testid="`cloud-lookup-continue-${userId}`"
        @click.stop="continueSearch">
        {{ t('view.feed.cloud_lookup.continue_query') }}
      </Button>
    </div>

    <p
      v-if="queryState === 'cancelled'"
      class="text-muted-foreground mx-3 mb-3 text-xs"
      role="status"
      :data-testid="`cloud-lookup-search-cancelled-${userId}`">
      {{ t('view.feed.cloud_lookup.search_cancelled') }}
    </p>

    <div class="border-t" :data-testid="`cloud-lookup-history-section-${userId}`">
      <div
        class="x-hover-list hover:bg-muted flex min-w-0 cursor-pointer items-center gap-2 px-3 py-2.5"
        role="button"
        tabindex="0"
        :aria-expanded="expanded"
        :aria-controls="historyContentId"
        :aria-label="t('view.feed.cloud_lookup.recent_activity')"
        :data-testid="`cloud-lookup-target-toggle-${userId}`"
        @click="toggleHistory"
        @keydown.enter.prevent="toggleHistory"
        @keydown.space.prevent="toggleHistory">
        <History class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
        <h3 class="min-w-0 flex-1 truncate text-sm font-medium">
          {{ t('view.feed.cloud_lookup.recent_activity') }}
        </h3>
        <span
          v-if="historyInitialized"
          class="text-muted-foreground max-w-32 truncate whitespace-nowrap font-mono text-xs"
          :data-testid="`cloud-lookup-history-count-${userId}`">
          {{ t('view.feed.cloud_lookup.history_loaded', { count: historyEntries.length }) }}
        </span>
        <ChevronDown
          class="text-muted-foreground size-4 shrink-0 transition-transform duration-200"
          :class="{ 'rotate-180': expanded }"
          aria-hidden="true" />
      </div>

      <div v-show="expanded" :id="historyContentId" class="min-w-0 px-3 pb-3">
        <div class="pt-1">
          <p
            v-if="!available"
            class="text-muted-foreground mb-3 text-xs"
            role="status"
            :data-testid="`cloud-lookup-history-unauthorized-${userId}`">
            {{ t('view.feed.cloud_lookup.license_required_description') }}
          </p>

        <section
          v-if="previousNames.length"
          class="mb-3 flex min-w-0 flex-col gap-2 rounded-md bg-muted/30 p-3"
          :aria-label="t('view.feed.cloud_lookup.previous_names_title')"
          :data-testid="`cloud-lookup-previous-names-${userId}`">
          <h4 class="text-xs font-medium">
            {{ t('view.feed.cloud_lookup.previous_names_title') }}
          </h4>
          <p class="text-muted-foreground text-xs">
            {{ t('view.feed.cloud_lookup.previous_names_description') }}
          </p>
          <ul class="flex flex-col gap-2">
            <li v-for="name in previousNames" :key="name.display_name" class="min-w-0 text-xs">
              <span class="block break-words font-medium">{{ name.display_name }}</span>
              <span class="text-muted-foreground break-words font-mono">
                {{ formatPreviousNamePeriod(name) }}
              </span>
              <span class="text-muted-foreground block">
                {{
                  t('view.feed.cloud_lookup.previous_name_observations', {
                    count: name.observations || 0
                  })
                }}
              </span>
            </li>
          </ul>
        </section>

        <p
          v-if="historyArchive === 'offline'"
          class="text-muted-foreground mb-3 text-xs"
          role="status">
          {{ t('view.feed.cloud_lookup.archive_offline') }}
        </p>
        <p
          v-if="historyLoading && historyEntries.length === 0"
          class="text-muted-foreground flex items-center gap-2 text-sm"
          role="status"
          :data-testid="`cloud-lookup-history-loading-${userId}`">
          <LoaderCircle class="size-4 animate-spin" />
          {{ t('view.feed.cloud_lookup.history_loading') }}
        </p>
        <p
          v-else-if="historyInitialized && historyEntries.length === 0"
          class="text-muted-foreground text-sm"
          :data-testid="`cloud-lookup-history-empty-${userId}`">
          {{ t('view.feed.cloud_lookup.history_empty') }}
        </p>
        <ol v-if="historySegments.length" class="flex min-w-0 flex-col gap-2">
          <li
            v-for="segment in historySegments"
            :key="segment.key"
            class="flex min-w-0 flex-col gap-2 rounded-md border p-3"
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
            <div class="text-xs">
              <span class="text-muted-foreground">{{ t('view.feed.cloud_lookup.recorded') }}</span>
              <time
                class="ml-2 font-mono tabular-nums"
                :datetime="segment.at"
                data-testid="cloud-lookup-history-latest-recorded">
                {{ formatTime(segment.at) || '—' }}
              </time>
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
                  class="min-w-0 rounded-md bg-muted/30 p-2"
                  data-testid="cloud-lookup-history-observation">
                  <dl class="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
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
                      <dd class="break-all font-mono">{{ accessRegion(entry) }}</dd>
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
                    <div v-if="entry.raw?.client" class="min-w-0">
                      <dt class="text-muted-foreground">
                        {{ t('view.feed.cloud_lookup.client') }}
                      </dt>
                      <dd class="break-all font-mono">{{ entry.raw.client }}</dd>
                    </div>
                  </dl>
                  <details
                    v-if="structuredDetails(entry).length"
                    class="mt-2 min-w-0"
                    data-testid="cloud-lookup-history-details">
                    <summary class="text-muted-foreground cursor-pointer">
                      {{ t('view.feed.cloud_lookup.details') }}
                    </summary>
                    <dl class="mt-2 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                      <div
                        v-for="detail in structuredDetails(entry)"
                        :key="detail.key"
                        class="min-w-0">
                        <dt class="text-muted-foreground">{{ detail.label }}</dt>
                        <dd class="break-all" :data-testid="`cloud-lookup-detail-${detail.key}`">
                          {{ detail.value }}
                        </dd>
                      </div>
                    </dl>
                  </details>
                </li>
              </ol>
            </details>
          </li>
        </ol>

        <div
          v-if="historyErrorKind"
          class="mt-3 flex flex-col items-start gap-2 rounded-md border border-destructive/40 p-3"
          role="alert"
          :data-testid="`cloud-lookup-history-error-${userId}`">
          <p class="text-sm">{{ historyErrorMessage }}</p>
          <Button
            variant="outline"
            size="sm"
            :disabled="historyLoading || loadingMore"
            @click.stop="retryHistory">
            {{ t('view.feed.cloud_lookup.retry') }}
          </Button>
        </div>
        <Button
          v-if="showLoadMore"
          variant="outline"
          size="sm"
          class="mt-3"
          :disabled="loadingMore || historyLoading"
          :data-testid="`cloud-lookup-load-more-${userId}`"
          @click.stop="loadMoreHistory">
          <LoaderCircle v-if="loadingMore" class="size-4 animate-spin" />
          {{
            loadingMore
              ? t('view.feed.cloud_lookup.history_loading_more')
              : t('view.feed.cloud_lookup.load_more')
          }}
        </Button>
        </div>
      </div>
    </div>

    <div class="border-t" :data-testid="`cloud-lookup-companions-section-${userId}`">
      <div
        class="x-hover-list hover:bg-muted flex min-w-0 cursor-pointer items-center gap-2 px-3 py-2.5"
        role="button"
        tabindex="0"
        :aria-expanded="companionsExpanded"
        :aria-controls="companionsContentId"
        :aria-label="t('view.feed.cloud_lookup.companions_title')"
        :data-testid="`cloud-lookup-companions-toggle-${userId}`"
        @click="toggleCompanions"
        @keydown.enter.prevent="toggleCompanions"
        @keydown.space.prevent="toggleCompanions">
        <Users class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
        <h3 class="min-w-0 flex-1 truncate text-sm font-medium">
          {{ t('view.feed.cloud_lookup.companions_title') }}
        </h3>
        <ChevronDown
          class="text-muted-foreground size-4 shrink-0 transition-transform duration-200"
          :class="{ 'rotate-180': companionsExpanded }"
          aria-hidden="true" />
      </div>

      <div v-show="companionsExpanded" :id="companionsContentId" class="min-w-0 px-3 pb-3">
        <p
          v-if="!available"
          class="text-muted-foreground mb-3 text-xs"
          role="status"
          :data-testid="`cloud-lookup-companions-unauthorized-${userId}`">
          {{ t('view.feed.cloud_lookup.license_required_description') }}
        </p>
        <p
          v-if="companionsLoading"
          class="text-muted-foreground flex items-center gap-2 text-sm"
          role="status"
          :data-testid="`cloud-lookup-companions-loading-${userId}`">
          <LoaderCircle class="size-4 animate-spin" />
          {{ t('view.feed.cloud_lookup.companions_loading') }}
        </p>
        <template v-else-if="companionsInitialized && !companionsIsolationBlocked">
          <p
            v-if="companions.length === 0"
            class="text-muted-foreground text-sm"
            :data-testid="`cloud-lookup-companions-empty-${userId}`">
            {{ t('view.feed.cloud_lookup.companions_empty') }}
          </p>
          <ol v-else class="flex min-w-0 flex-col gap-2">
            <li
              v-for="companion in companions"
              :key="companion.other_id"
              class="min-w-0 rounded-md border p-2"
              :data-testid="`cloud-lookup-companions-entry-${companion.other_id}`">
              <details class="group min-w-0 text-xs">
                <summary class="flex min-w-0 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
                  <button
                    type="button"
                    class="size-7 shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    :aria-label="t('view.feed.cloud_lookup.open_profile', { name: companionName(companion) })"
                    :data-testid="`cloud-lookup-companions-avatar-${companion.other_id}`"
                    @click.stop.prevent="openCompanion(companion)">
                    <Avatar class="size-full">
                      <AvatarImage v-if="companion.avatar_url" :src="companion.avatar_url" loading="lazy" />
                      <AvatarFallback>{{ companionInitial(companion) }}</AvatarFallback>
                    </Avatar>
                  </button>
                  <button
                    type="button"
                    class="min-w-0 flex-1 truncate text-left font-medium hover:underline"
                    :data-testid="`cloud-lookup-companions-name-${companion.other_id}`"
                    @click.stop.prevent="openCompanion(companion)">
                    {{ companionName(companion) }}
                  </button>
                  <span class="text-muted-foreground shrink-0">
                    {{ t('view.feed.cloud_lookup.companions_co_seen', { count: companion.co_seen_count || 0 }) }}
                  </span>
                  <time
                    class="text-muted-foreground shrink-0 font-mono tabular-nums"
                    :datetime="companion.last_seen || undefined"
                    :data-testid="`cloud-lookup-companions-last-seen-${companion.other_id}`">
                    {{
                      t('view.feed.cloud_lookup.companions_last_seen', {
                        time: formatTime(companion.last_seen) || '—'
                      })
                    }}
                  </time>
                  <ChevronRight
                    class="text-muted-foreground size-4 shrink-0 transition-transform duration-200 group-open:rotate-90"
                    aria-hidden="true" />
                </summary>
                <dl class="mt-2 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                  <div class="min-w-0">
                    <dt class="text-muted-foreground">{{ t('view.feed.cloud_lookup.instance') }}</dt>
                    <dd
                      class="break-all font-mono"
                      :data-testid="`cloud-lookup-companions-instance-${companion.other_id}`">
                      {{ companion.instance_id || '—' }}
                    </dd>
                  </div>
                  <div class="min-w-0">
                    <dt class="text-muted-foreground">
                      {{
                        t('view.feed.cloud_lookup.companions_first_seen', {
                          time: formatTime(companion.first_seen) || '—'
                        })
                      }}
                    </dt>
                  </div>
                </dl>
              </details>
            </li>
          </ol>
        </template>
        <div
          v-if="companionsErrorKind"
          class="mt-3 flex flex-col items-start gap-2 rounded-md border border-destructive/40 p-3"
          role="alert"
          :data-testid="`cloud-lookup-companions-error-${userId}`">
          <p class="text-sm">{{ t('view.feed.cloud_lookup.companions_error') }}</p>
          <Button
            variant="outline"
            size="sm"
            :disabled="companionsLoading"
            :data-testid="`cloud-lookup-companions-retry-${userId}`"
            @click.stop="retryCompanions">
            {{ t('view.feed.cloud_lookup.retry') }}
          </Button>
        </div>
      </div>
    </div>
  </Item>
</template>

<script setup>
  import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue';
  import { storeToRefs } from 'pinia';
  import { useI18n } from 'vue-i18n';
  import { toast } from 'vue-sonner';
  import dayjs from 'dayjs';
  import {
    ChevronDown,
    ChevronRight,
    Cloud,
    History,
    LoaderCircle,
    User,
    Users,
    X
  } from 'lucide-vue-next';

  import Location from '../../components/Location.vue';
  import { Avatar, AvatarFallback, AvatarImage } from '../../components/ui/avatar';
  import { Button } from '../../components/ui/button';
  import {
    Item,
    ItemActions,
    ItemContent,
    ItemDescription,
    ItemMedia,
    ItemTitle
  } from '../../components/ui/item';
  import { useUserDisplay } from '../../composables/useUserDisplay';
  import { showUserDialog } from '../../coordinators/userCoordinator';
  import {
    createSearch,
    getLicenseInfo,
    getSearchStatus,
    getUserConnections,
    getUserHistory
  } from '../../services/dlcxApi';
  import { normalizeDlcxHistory } from '../../services/dlcxHistory';
  import { getIsolatedUserIds } from '../../services/dlcxUserCardData';
  import { languageClass } from '../../shared/utils';
  import { useAppearanceSettingsStore, useModalStore, useUserStore } from '../../stores';

  const PAGE_SIZE = 200;
  const POLL_INTERVAL_MS = 2000;
  const POLL_RETRY_BASE_MS = 1000;
  const MAX_POLL_RETRIES = 3;

  const props = defineProps({
    userId: { type: String, required: true },
    available: { type: Boolean, default: false }
  });
  const emit = defineEmits(['remove']);

  const { t } = useI18n();
  const modalStore = useModalStore();
  const userStore = useUserStore();
  const appearanceStore = useAppearanceSettingsStore();
  const { randomUserColours } = storeToRefs(appearanceStore);
  const { userImage } = useUserDisplay();

  const expanded = ref(false);
  const historyEntries = ref([]);
  const historySegments = computed(() => normalizeDlcxHistory(historyEntries.value));
  const historyUser = ref(null);
  const previousNameEntries = ref([]);
  const historyArchive = ref('');
  const historyHasMore = ref(false);
  const historyNextCursor = ref(null);
  const historyPageCount = ref(0);
  const historyInitialized = ref(false);
  const historyLoading = ref(false);
  const loadingMore = ref(false);
  const historyErrorKind = ref('');
  const historyFailedOperation = ref('');
  const queryState = ref('idle');
  const searchId = ref('');
  const searchErrorKind = ref('');
  const quotaLoading = ref(false);
  const searchCanResume = ref(false);
  const companionsExpanded = ref(false);
  const companions = ref([]);
  const companionsInitialized = ref(false);
  const companionsLoading = ref(false);
  const companionsErrorKind = ref('');
  const companionsIsolationBlocked = ref(false);
  let companionsVersion = 0;
  let pollRetryAttempt = 0;
  let pollInFlight = false;
  let historyVersion = 0;
  let searchVersion = 0;
  let pollTimer = null;
  let canonicalRefreshPending = false;
  let pageActive = true;

  const historyContentId = `cloud-lookup-history-${props.userId}`;
  const companionsContentId = `cloud-lookup-companions-${props.userId}`;
  const cachedUser = computed(() => userStore.cachedUsers?.get(props.userId));
  const displayName = computed(
    () =>
      historyUser.value?.display_name ||
      historyUser.value?.displayName ||
      cachedUser.value?.displayName ||
      props.userId
  );
  const profileAvatar = computed(
    () =>
      historyUser.value?.avatar_url ||
      historyUser.value?.avatar ||
      (cachedUser.value ? userImage(cachedUser.value, true) : '')
  );
  const previousNames = computed(() => {
    const current = displayName.value.trim().toLowerCase();
    const seen = new Set(current ? [current] : []);
    const names = [];
    for (const entry of previousNameEntries.value) {
      const name = String(entry?.display_name || '').trim();
      const key = name.toLowerCase();
      if (!name || seen.has(key)) continue;
      seen.add(key);
      names.push({ ...entry, display_name: name });
    }
    return names;
  });
  const isRunning = computed(() => ['pending', 'partial'].includes(queryState.value));
  const canContinueSearch = computed(
    () => Boolean(searchId.value) && searchCanResume.value && queryState.value === 'error'
  );
  const showLoadMore = computed(
    () => historyInitialized.value && historyHasMore.value && !historyErrorKind.value
  );
  const searchErrorMessage = computed(() => {
    if (searchErrorKind.value === 'noQuota') return t('view.feed.cloud_lookup.no_quota');
    if (searchErrorKind.value === 'quotaUnavailable') {
      return t('view.feed.cloud_lookup.quota_unavailable');
    }
    if (searchErrorKind.value === 'createQuota') return t('view.feed.cloud_lookup.backfill_quota');
    if (searchErrorKind.value === 'createBusy') return t('view.feed.cloud_lookup.backfill_busy');
    if (searchErrorKind.value === 'createFailed')
      return t('view.feed.cloud_lookup.backfill_failed');
    if (searchErrorKind.value === 'searchFailed') return t('view.feed.cloud_lookup.search_failed');
    if (searchErrorKind.value === 'pollFailed') return t('view.feed.cloud_lookup.poll_failed');
    if (searchErrorKind.value === 'unknownStatus') {
      return t('view.feed.cloud_lookup.search_unknown_status');
    }
    return errorMessage(searchErrorKind.value);
  });
  const historyErrorMessage = computed(() => errorMessage(historyErrorKind.value));

  function mapCreateSearchError(error) {
    const data = error?.data;
    const code = String(data?.code || data?.error || data?.detail || '').toLowerCase();
    if (error?.status === 409 || code.includes('busy') || code.includes('in_progress')) {
      return 'createBusy';
    }
    if (
      error?.status === 429 ||
      code.includes('quota') ||
      code.includes('limit') ||
      code.includes('remaining')
    ) {
      return 'createQuota';
    }
    return 'createFailed';
  }

  function errorMessage(kind) {
    if (kind === 'network') return t('view.feed.cloud_lookup.network_error');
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

  function isHistoryCurrent(version) {
    return pageActive && historyVersion === version;
  }

  function isSearchCurrent(version) {
    return pageActive && searchVersion === version;
  }

  function normalizeNextCursor(cursor) {
    if (cursor?.at == null || cursor?.location == null) return null;
    return { at: String(cursor.at), location: String(cursor.location) };
  }

  function applyPreviousNames(payload) {
    if (!Object.prototype.hasOwnProperty.call(payload || {}, 'previous_names')) return;
    previousNameEntries.value = Array.isArray(payload.previous_names) ? payload.previous_names : [];
  }

  function applySearchResult(result, replaceRows) {
    if (!result) return;
    if (result.user != null) historyUser.value = result.user;
    applyPreviousNames(result);
    if (replaceRows && Array.isArray(result.history)) {
      historyEntries.value = result.history.slice();
      historyInitialized.value = true;
    }
    if (typeof result.archive === 'string') historyArchive.value = result.archive;
  }

  function rowKey(entry) {
    return `${entry?.at || entry?.detected_at || ''}\0${entry?.location || ''}`;
  }

  function mergeRows(primary, secondary) {
    const seen = new Set();
    return primary.concat(secondary).filter((entry) => {
      const key = rowKey(entry);
      if (seen.has(key)) return false;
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

  function applyHistoryPayload(payload, append = false, mergeLoadedPages = false) {
    const rows = payload.history;
    historyEntries.value = mergeLoadedPages
      ? mergeRows(rows, historyEntries.value)
      : append
        ? mergeRows(historyEntries.value, rows)
        : rows.slice();
    if (payload.user != null) historyUser.value = payload.user;
    applyPreviousNames(payload);
    if (typeof payload.archive === 'string') historyArchive.value = payload.archive;
    if (!mergeLoadedPages) {
      historyNextCursor.value = normalizeNextCursor(payload.next_cursor);
      historyHasMore.value =
        payload.has_more === true && (historyNextCursor.value !== null || rows.length >= PAGE_SIZE);
      historyPageCount.value = append ? historyPageCount.value + 1 : 1;
    }
    historyInitialized.value = true;
    historyErrorKind.value = '';
    historyFailedOperation.value = '';
  }

  async function loadInitialHistory() {
    if (!props.available || historyLoading.value || loadingMore.value) return;
    const version = historyVersion;
    const mergeLoadedPages = historyPageCount.value > 1;
    historyLoading.value = true;
    historyErrorKind.value = '';
    try {
      const payload = await getUserHistory(props.userId, PAGE_SIZE, 0);
      if (!isHistoryCurrent(version)) return;
      applyHistoryPayload(requireHistoryRows(payload), false, mergeLoadedPages);
    } catch (error) {
      if (!isHistoryCurrent(version)) return;
      historyFailedOperation.value = 'initial';
      historyErrorKind.value = error?.kind || 'server';
    } finally {
      if (isHistoryCurrent(version)) {
        historyLoading.value = false;
        if (canonicalRefreshPending) requestCanonicalHistory();
      }
    }
  }

  async function loadMoreHistory() {
    if (
      !props.available ||
      !historyInitialized.value ||
      !historyHasMore.value ||
      historyLoading.value ||
      loadingMore.value
    ) {
      return;
    }
    const version = historyVersion;
    const page = historyNextCursor.value || historyEntries.value.length;
    loadingMore.value = true;
    historyErrorKind.value = '';
    try {
      const payload = await getUserHistory(props.userId, PAGE_SIZE, page);
      if (!isHistoryCurrent(version)) return;
      applyHistoryPayload(requireHistoryRows(payload), true);
    } catch (error) {
      if (!isHistoryCurrent(version)) return;
      historyFailedOperation.value = 'more';
      historyErrorKind.value = error?.kind || 'server';
    } finally {
      if (isHistoryCurrent(version)) {
        loadingMore.value = false;
        if (canonicalRefreshPending) requestCanonicalHistory();
      }
    }
  }

  function retryHistory() {
    if (historyFailedOperation.value === 'more' && historyInitialized.value) {
      void loadMoreHistory();
    } else {
      void loadInitialHistory();
    }
  }

  function requestCanonicalHistory() {
    if (historyLoading.value || loadingMore.value) {
      canonicalRefreshPending = true;
      return;
    }
    canonicalRefreshPending = false;
    void loadInitialHistory();
  }

  function toggleHistory() {
    expanded.value = !expanded.value;
    if (expanded.value && props.available && !historyInitialized.value && !historyLoading.value) {
      void loadInitialHistory();
    }
  }

  function isCompanionsCurrent(version) {
    return pageActive && companionsVersion === version;
  }

  async function loadCompanions() {
    if (!props.available || companionsLoading.value) return;
    const version = companionsVersion;
    companionsLoading.value = true;
    companionsErrorKind.value = '';
    try {
      // fail-closed: 隔离名单不可知 (null) 时完全不渲染同行数据
      const isolatedIds = await getIsolatedUserIds();
      if (!isCompanionsCurrent(version)) return;
      if (isolatedIds === null) {
        companions.value = [];
        companionsIsolationBlocked.value = true;
        companionsInitialized.value = true;
        return;
      }
      const payload = await getUserConnections(props.userId, 200);
      if (!isCompanionsCurrent(version)) return;
      const rows = Array.isArray(payload?.results) ? payload.results : [];
      companionsIsolationBlocked.value = false;
      companions.value = rows
        .filter(
          (row) => row?.other_id && !isolatedIds.has(String(row.other_id).trim().toLowerCase())
        )
        .slice()
        .sort((a, b) => (Number(b.co_seen_count) || 0) - (Number(a.co_seen_count) || 0));
      companionsInitialized.value = true;
    } catch (error) {
      if (!isCompanionsCurrent(version)) return;
      companionsErrorKind.value = error?.kind || 'server';
    } finally {
      if (isCompanionsCurrent(version)) companionsLoading.value = false;
    }
  }

  function retryCompanions() {
    void loadCompanions();
  }

  function toggleCompanions() {
    companionsExpanded.value = !companionsExpanded.value;
    if (
      companionsExpanded.value &&
      props.available &&
      !companionsInitialized.value &&
      !companionsLoading.value
    ) {
      void loadCompanions();
    }
  }

  function companionName(companion) {
    return String(companion?.display_name || '').trim() || companion?.other_id || '';
  }

  function companionInitial(companion) {
    return companionName(companion).charAt(0).toUpperCase() || '?';
  }

  function openCompanion(companion) {
    if (companion?.other_id) showUserDialog(companion.other_id);
  }

  async function confirmRemove() {
    const name = displayName.value;
    try {
      const { ok } = await modalStore.confirm({
        title: t('view.feed.cloud_lookup.remove_confirm_title'),
        description: t('view.feed.cloud_lookup.remove_confirm_description', { name }),
        confirmText: t('view.feed.cloud_lookup.remove_target', { name }),
        destructive: true
      });
      if (!ok) return;
    } catch {
      return;
    }
    emit('remove', props.userId);
  }

  function resumeActiveSearch() {
    if (!props.available || !searchId.value || !searchCanResume.value) return;
    const version = ++searchVersion;
    clearPollTimer();
    searchErrorKind.value = '';
    pollRetryAttempt = 0;
    pollInFlight = false;
    queryState.value = 'pending';
    void pollSearch(version);
  }

  function schedulePoll(version, delay = POLL_INTERVAL_MS) {
    clearPollTimer();
    pollTimer = setTimeout(() => {
      pollTimer = null;
      void pollSearch(version);
    }, delay);
  }

  function handleStatus(version, payload) {
    if (!isSearchCurrent(version)) return;
    pollRetryAttempt = 0;
    if (payload?.status === 'partial') {
      applySearchResult(payload.result, historyEntries.value.length === 0);
      queryState.value = 'partial';
      schedulePoll(version);
      return;
    }
    if (payload?.status === 'done') {
      searchCanResume.value = false;
      queryState.value = 'done';
      clearPollTimer();
      requestCanonicalHistory();
      return;
    }
    if (payload?.status === 'error') {
      searchCanResume.value = false;
      applySearchResult(payload.result, historyEntries.value.length === 0);
      queryState.value = 'error';
      searchErrorKind.value = 'searchFailed';
      clearPollTimer();
      return;
    }
    if (['pending', 'running'].includes(payload?.status)) {
      queryState.value = 'pending';
      schedulePoll(version);
      return;
    }
    searchCanResume.value = false;
    queryState.value = 'error';
    searchErrorKind.value = 'unknownStatus';
    clearPollTimer();
  }

  function isRetryableSearchError(error) {
    return error?.kind === 'network' || Number(error?.status) >= 500;
  }

  async function pollSearch(version) {
    if (!isSearchCurrent(version) || !searchId.value || pollInFlight) return;
    pollInFlight = true;
    try {
      const payload = await getSearchStatus(searchId.value);
      if (!isSearchCurrent(version)) return;
      handleStatus(version, payload);
    } catch (error) {
      if (!isSearchCurrent(version)) return;
      if (pollRetryAttempt < MAX_POLL_RETRIES && isRetryableSearchError(error)) {
        pollRetryAttempt++;
        queryState.value = 'pending';
        schedulePoll(version, POLL_RETRY_BASE_MS * 2 ** (pollRetryAttempt - 1));
        return;
      }
      clearPollTimer();
      queryState.value = 'error';
      searchErrorKind.value = 'pollFailed';
    } finally {
      pollInFlight = false;
    }
  }

  async function startSearch() {
    if (!props.available || quotaLoading.value || isRunning.value) return;
    const version = ++searchVersion;
    clearPollTimer();
    searchId.value = '';
    searchCanResume.value = false;
    pollRetryAttempt = 0;
    searchErrorKind.value = '';
    quotaLoading.value = true;
    try {
      const license = await getLicenseInfo();
      if (!isSearchCurrent(version)) return;
      const remaining = license?.search_remaining;
      if (
        remaining === null ||
        remaining === undefined ||
        remaining === '' ||
        !Number.isFinite(Number(remaining))
      ) {
        searchErrorKind.value = 'quotaUnavailable';
        return;
      }
      if (Number(remaining) <= 0) {
        searchErrorKind.value = 'noQuota';
        return;
      }
      const { ok, reason } = await modalStore.confirm({
        title: t('view.feed.cloud_lookup.backfill_confirm_title'),
        description: t('view.feed.cloud_lookup.backfill_confirm_description', {
          name: displayName.value,
          count: Number(remaining)
        })
      });
      if (reason === 'replaced') {
        toast.info(t('view.feed.cloud_lookup.confirm_replaced'));
        return;
      }
      if (!ok || !isSearchCurrent(version)) return;
      searchId.value = '';
      searchCanResume.value = true;
      let payload;
      try {
        payload = await createSearch(props.userId);
      } catch (error) {
        if (!isSearchCurrent(version)) {
          searchCanResume.value = false;
          return;
        }
        queryState.value = 'error';
        searchErrorKind.value = mapCreateSearchError(error);
        return;
      }
      if (!isSearchCurrent(version)) {
        // Preserve a confirmed search across deactivation; activation resumes polling.
        if (payload?.search_id && searchCanResume.value) {
          searchId.value = String(payload.search_id);
          queryState.value = 'pending';
          if (pageActive && props.available) resumeActiveSearch();
        } else if (!payload?.search_id) {
          searchCanResume.value = false;
          queryState.value = 'error';
          searchErrorKind.value = 'createFailed';
        }
        return;
      }
      if (!payload?.search_id) {
        searchCanResume.value = false;
        queryState.value = 'error';
        searchErrorKind.value = 'createFailed';
        return;
      }
      searchId.value = String(payload.search_id);
      queryState.value = 'pending';
      schedulePoll(version);
    } catch {
      if (!isSearchCurrent(version)) return;
      clearPollTimer();
      queryState.value = 'error';
      searchErrorKind.value = 'quotaUnavailable';
    } finally {
      if (isSearchCurrent(version)) quotaLoading.value = false;
    }
  }

  function continueSearch() {
    if (!canContinueSearch.value) return;
    resumeActiveSearch();
  }

  function cancelSearch() {
    searchVersion++;
    clearPollTimer();
    quotaLoading.value = false;
    searchCanResume.value = false;
    queryState.value = 'cancelled';
  }

  function recordedAt(entry) {
    return entry?.at || entry?.detected_at || '';
  }

  function entryLocation(entry) {
    return (
      entry?.location ||
      entry?.instance_id ||
      entry?.world_id ||
      entry?.worldId ||
      (typeof entry?.world === 'object' ? entry?.world?.id : entry?.world) ||
      ''
    );
  }

  function accessRegion(entry) {
    return (
      entry?.raw?.access_region || entry?.raw?.region || entry?.access_region || entry?.region || ''
    );
  }

  function rawValue(entry, ...keys) {
    for (const source of [entry, entry?.raw]) {
      for (const key of keys) {
        const value = source?.[key];
        if (value !== null && value !== undefined && value !== '') return value;
      }
    }
    return null;
  }

  function formatDetailValue(value) {
    if (Array.isArray(value) && value.every((item) => item === null || typeof item !== 'object')) {
      return value.join(', ');
    }
    if (typeof value === 'boolean') {
      return t(value ? 'view.feed.cloud_lookup.yes' : 'view.feed.cloud_lookup.no');
    }
    if (value && typeof value === 'object') {
      const seen = new WeakSet();
      try {
        return JSON.stringify(value, (key, nested) => {
          if (typeof nested === 'bigint') return String(nested);
          if (nested && typeof nested === 'object') {
            if (seen.has(nested)) return '[Circular]';
            seen.add(nested);
          }
          return nested;
        });
      } catch {
        return '[Unserializable value]';
      }
    }
    return String(value);
  }

  function structuredDetails(entry) {
    const fields = [
      ['nickname', ['display_name', 'displayName', 'nickname']],
      ['statusDescription', ['statusDescription', 'status_description']],
      ['inVR', ['inVR', 'in_vr']],
      ['avatarId', ['avatarId', 'avatar_id']],
      ['iconUrl', ['iconUrl', 'icon_url']],
      ['tags', ['tags']],
      ['userId', ['userId', 'user_id', 'usr_id']]
    ];
    return fields
      .map(([key, aliases]) => ({ key, value: rawValue(entry, ...aliases) }))
      .filter((detail) => detail.value !== null)
      .map((detail) => ({
        ...detail,
        label: t(`view.feed.cloud_lookup.detail_${detail.key}`),
        value: formatDetailValue(detail.value)
      }));
  }

  function formatTime(value) {
    if (value == null || value === '') return '';
    const parsed = dayjs(value);
    return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm') : '';
  }

  function formatPreviousNamePeriod(name) {
    const start = formatTime(name?.first_seen);
    const end = formatTime(name?.last_seen);
    if (!start && !end) return '—';
    return t('view.feed.cloud_lookup.previous_name_period', {
      start: start || '—',
      end: end || '—'
    });
  }

  function openProfile() {
    showUserDialog(props.userId);
  }

  watch(
    () => props.available,
    (available) => {
      if (!available) {
        historyVersion++;
        searchVersion++;
        companionsVersion++;
        clearPollTimer();
        canonicalRefreshPending = false;
        historyLoading.value = false;
        loadingMore.value = false;
        quotaLoading.value = false;
        companionsLoading.value = false;
        return;
      }
      if (pageActive) {
        if (expanded.value) void loadInitialHistory();
        if (companionsExpanded.value && companionsInitialized.value) void loadCompanions();
        resumeActiveSearch();
      }
    }
  );

  onActivated(() => {
    pageActive = true;
    if (!props.available) return;
    if (expanded.value || historyInitialized.value) void loadInitialHistory();
    if (companionsExpanded.value && companionsInitialized.value) void loadCompanions();
    resumeActiveSearch();
  });

  onDeactivated(() => {
    pageActive = false;
    historyVersion++;
    searchVersion++;
    companionsVersion++;
    clearPollTimer();
    canonicalRefreshPending = false;
    historyLoading.value = false;
    loadingMore.value = false;
    quotaLoading.value = false;
    companionsLoading.value = false;
  });

  onBeforeUnmount(() => {
    pageActive = false;
    historyVersion++;
    searchVersion++;
    companionsVersion++;
    clearPollTimer();
  });
</script>
