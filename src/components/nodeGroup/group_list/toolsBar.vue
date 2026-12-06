<script lang="ts">
import { defineComponent } from 'vue'
export default defineComponent({
  name: "node_group_tools_bar",
   emits: ['action:search', 'action:create_group'],
  props: {
    search: {
      type: String,
      required: true
    }
  },
})
</script>

<template>
  <div class="toolsBar toolsBar--flat">
    <v-btn
      id="addUser"
      color="success"
      @click="$emit('action:create_group')"
      v-permission="'cluster.group.edit'"
    >
      {{ $t('cluster.group.create') }}
    </v-btn>
    <v-text-field
      id="searchUser"
      class="search"
      density="compact"
      :label="$t('cluster.group.searchByName')"
      variant="solo-filled"
      single-line
      hide-details
      :model-value="search"
      @input="$emit('action:search', $event.target.value)"
    >
    </v-text-field>
  </div>
</template>

<style scoped>

</style>
