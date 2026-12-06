<template>
  <v-select variant="outlined" density="comfortable" class="mb-3 node-result-select" hide-details
    v-model="resultUUID"
    :items="nodes"
    item-title="nodeName"
    item-value="resultUuid"
    :label="t('cluster.execution.fields.node')"
    prepend-inner-icon="mdi-server"
  >
        <template v-slot:item="{props,item}">
      <v-list-item v-bind="props" :disabled="!isSuccess(item)">
        <template #append>
          <v-chip
            v-if="!isSuccess(item)"
            size="x-small"
            color="error"
            variant="tonal"
          >
            {{ t('cluster.execution.result.noResult') }}
          </v-chip>
        </template>
      </v-list-item>
    </template>
  </v-select>
</template>

<script setup lang="ts">
import {useI18n} from "vue-i18n";

const {t} = useI18n()
interface NodeResultOption {
  success: boolean
  resultUuid: string
  nodeName: string
}

const resultUUID = defineModel<string>({default: ''})
defineProps<{
  nodes: NodeResultOption[]
}>()
const isSuccess = (item: unknown) => Boolean((item as NodeResultOption | undefined)?.success)
</script>


<style scoped>
.node-result-select {
  width: 100%;
}
</style>
