<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router'

const props = withDefaults(defineProps<{
  online?: boolean
  showInstallLink?: boolean
}>(), {
  online: true,
  showInstallLink: true,
})

const route = useRoute()
const router = useRouter()

function goInstall() {
  void router.replace({
    query: {
      ...route.query,
      panel: 'install',
    },
  })
}
</script>

<template>
  <v-alert
    v-if="!props.online"
    data-testid="node-offline-banner"
    type="warning"
    variant="tonal"
    density="compact"
    class="node-offline-banner mb-3"
  >
    <div class="d-flex align-center justify-space-between flex-wrap ga-2">
      <div>
        <span class="font-weight-bold mr-2">{{ $t('node.control.offlineBanner.title') }}</span>
        <span class="text-caption">{{ $t('node.control.offlineBanner.hint') }}</span>
      </div>
      <v-btn
        v-if="showInstallLink"
        size="x-small"
        variant="tonal"
        color="warning"
        prepend-icon="mdi-cloud-download-outline"
        @click="goInstall"
      >
        {{ $t('node.control.offlineBanner.goInstall') }}
      </v-btn>
    </div>
  </v-alert>
</template>

<style scoped>
.node-offline-banner {
  border-radius: 10px;
}
</style>
