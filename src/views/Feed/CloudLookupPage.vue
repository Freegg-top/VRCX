<template>
  <div class="flex h-full min-w-0 flex-col gap-4 overflow-y-auto p-4">
    <div class="min-w-0">
      <h1 class="text-lg font-semibold">{{ t('view.feed.cloud_lookup.header') }}</h1>
      <p class="text-muted-foreground text-sm">
        {{ t('view.feed.cloud_lookup.description') }}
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
          ref="playerInputRef"
          input-id="cloud-lookup-player"
          :model-value="playerInput"
          class="min-w-0 flex-1"
          :placeholder="t('view.feed.cloud_lookup.input_placeholder')"
          data-testid="cloud-lookup-player-input"
          @update:model-value="playerInput = $event"
          @select="addTarget" />
        <Button
          class="min-h-6 w-full shrink-0 sm:w-auto"
          :disabled="!playerInput.trim()"
          data-testid="cloud-lookup-add-target"
          @click="submitTarget">
          <Plus class="size-4" />
          {{ t('view.feed.cloud_lookup.add_target') }}
        </Button>
      </div>
      <p class="text-muted-foreground text-xs">
        {{ t('view.feed.cloud_lookup.input_hint') }}
      </p>
    </section>

    <section
      v-if="cloudLookupTargets.length === 0"
      class="flex flex-col items-center gap-2 rounded-lg border border-dashed p-8 text-center"
      data-testid="cloud-lookup-targets-empty">
      <Cloud class="text-muted-foreground size-6" />
      <h2 class="text-sm font-semibold">{{ t('view.feed.cloud_lookup.targets_empty_title') }}</h2>
      <p class="text-muted-foreground max-w-md text-sm">
        {{ t('view.feed.cloud_lookup.targets_empty_description') }}
      </p>
    </section>

    <div v-else class="flex min-w-0 flex-col gap-2" data-testid="cloud-lookup-targets">
      <CloudLookupTargetCard
        v-for="userId in cloudLookupTargets"
        :key="userId"
        :user-id="userId"
        :available="dlcxAvailable"
        @remove="handleRemoveTarget" />
    </div>
  </div>
</template>

<script setup>
  import { computed, ref } from 'vue';
  import { storeToRefs } from 'pinia';
  import { useRouter } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import { toast } from 'vue-sonner';
  import { Cloud, KeyRound, Plus } from 'lucide-vue-next';

  import { Button } from '../../components/ui/button';
  import { Label } from '../../components/ui/label';
  import { isDLCXLicenseAvailable } from '../../services/dlcxUserCardData';
  import { useDLCXSettingsStore, useUserStore } from '../../stores';
  import PlayerInput from '../Settings/components/PlayerInput.vue';
  import CloudLookupTargetCard from './CloudLookupTargetCard.vue';

  const { t } = useI18n();
  const router = useRouter();
  const dlcxSettingsStore = useDLCXSettingsStore();
  const userStore = useUserStore();
  const { licenseKey, licenseStatus, cloudLookupTargets } = storeToRefs(dlcxSettingsStore);
  const { addCloudLookupTarget, removeCloudLookupTarget } = dlcxSettingsStore;
  const playerInput = ref('');
  const playerInputRef = ref(null);

  const dlcxAvailable = computed(() =>
    isDLCXLicenseAvailable({ licenseKey: licenseKey.value, licenseStatus: licenseStatus.value })
  );

  function addTarget(candidate) {
    if (!candidate?.usrId) return;
    addCloudLookupTarget(candidate.usrId);
    playerInput.value = '';
  }

  function submitTarget() {
    void playerInputRef.value?.submit();
  }

  function openDLCXSettings() {
    router.push({ name: 'settings', query: { tab: 'dlcx' } });
  }

  /**
   * @param {string} userId
   */
  function handleRemoveTarget(userId) {
    const name = userStore.cachedUsers?.get(userId)?.displayName || userId;
    removeCloudLookupTarget(userId);
    toast.success(t('view.feed.cloud_lookup.removed_toast', { name }));
  }
</script>
