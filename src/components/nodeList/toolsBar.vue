<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'

import {useWebsiteSettingStore} from "@/store/webSiteSetting";

export default defineComponent({
  name: "toolsBar",
  emits: ['action:search', 'action:addNode', 'action:switch_display_mode'],
  props: {
    search: {
      type: String,
      required: true
    }
  },
  data() {
    return {
      webSiteSettingStore: null,
      currentDisplayMode: null
    }
  },
  created() {
    this.webSiteSettingStore = useWebsiteSettingStore()
    this.currentDisplayMode = this.webSiteSettingStore.viewMode.nodeList
  },
  methods: {
    updateDisplayMode() {
      this.currentDisplayMode = this.webSiteSettingStore.updateViewMode('nodeList')
      this.$emit('action:switch_display_mode', this.currentDisplayMode)
    }
  }
})
</script>

<template>
  <div class="toolsBar">
    <v-btn
      id="addUser"
      color="success"
      @click="$emit('action:addNode')"
      v-permission="'node.create'"
    >
      {{ $t('node.list.add') }}
    </v-btn>
    <v-text-field
      id="searchUser"
      class="search"
      density="compact"
      :label="$t('node.list.searchByName')"
      variant="solo-filled"
      single-line
      hide-details
      clearable
      :model-value="search"
      @input="$emit('action:search', $event.target.value)"
      @click:clear="$emit('action:search', '')"
    >
    </v-text-field>
    <v-btn icon :title="$t('node.list.actions.switchViewMode')">
      <v-icon icon="mdi:mdi-dots-vertical" v-if="currentDisplayMode !== 'AdvancedView'" @click="updateDisplayMode()"></v-icon>
      <v-icon icon="mdi:mdi-grid" v-else @click="updateDisplayMode()"></v-icon>
    </v-btn>
  </div>

</template>

<style scoped>

</style>
