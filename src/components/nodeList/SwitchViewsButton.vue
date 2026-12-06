<template>
  <v-btn
    icon
    variant="tonal"
    color="primary"
    class="switch-view-button"
    :title="$t('node.list.actions.switchViewMode')"
    @click="updateDisplayMode()"
  >
    <v-icon
      :icon="currentDisplayMode !== 'AdvancedView' ? 'mdi:mdi-table' : 'mdi:mdi-view-grid-outline'"
    />
  </v-btn>
</template>

<script setup lang="ts">

import {ref} from "vue";
import {useWebsiteSettingStore} from "@/store/webSiteSetting";

const emit = defineEmits(['switch_display_mode'])
const webSiteSettingStore = useWebsiteSettingStore()
const currentDisplayMode = ref(webSiteSettingStore.viewMode.nodeList || '')
const updateDisplayMode = () => {
  currentDisplayMode.value = webSiteSettingStore.updateViewMode('nodeList') || currentDisplayMode.value
  emit('switch_display_mode', currentDisplayMode.value)
}
</script>


<style scoped>
.switch-view-button {
  border-radius: 8px;
}

</style>
