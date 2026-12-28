<script setup lang="ts">
import AppEmptyState from './AppEmptyState.vue'

defineProps<{
  columns: readonly { key?: string | null }[]
  loading: boolean
  empty: boolean
  rows: number
  icon?: string
  illustration?: string
  title?: string
}>()
</script>

<template>
  <Transition name="table-state">
    <tbody v-if="empty && loading" key="loading" class="table-state" aria-busy="true" :aria-label="$t('common.feedback.loading')">
      <tr v-for="row in rows" :key="row" aria-hidden="true">
        <td v-for="(column, index) in columns" :key="column.key ?? index">
          <div
            class="tenon-skeleton-block table-state__line"
            :class="{ 'table-state__check': column.key === 'data-table-select' }"
          />
        </td>
      </tr>
    </tbody>
    <tbody v-else-if="empty" key="empty" class="table-state">
      <tr>
        <td :colspan="columns.length">
          <AppEmptyState :illustration="illustration" :icon="icon" :title="title" compact />
        </td>
      </tr>
    </tbody>
  </Transition>
</template>

<style scoped>
.table-state__line {
  height: 12px;
  width: 65%;
}

td:first-child .table-state__line {
  width: 80%;
}

td:last-child .table-state__line {
  width: 42%;
}

.table-state .table-state__line.table-state__check {
  width: 18px;
  height: 18px;
  margin-inline: auto;
}

.table-state-enter-active,
.table-state-leave-active {
  transition: opacity var(--tenon-motion-duration-short) var(--tenon-motion-ease-standard);
}

.table-state-leave-active {
  position: absolute;
  display: table;
  width: 100%;
  pointer-events: none;
}

.table-state-enter-from,
.table-state-leave-to {
  opacity: 0;
}
</style>
