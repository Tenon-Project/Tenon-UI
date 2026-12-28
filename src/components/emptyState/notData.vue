<script setup lang="ts">
import AppEmptyState from '@/components/common/AppEmptyState.vue'

defineProps<{ illustration?: string }>()
</script>

<template>
  <AppEmptyState
    :illustration="illustration || 'no-data'"
    :title="$t('common.feedback.noData')"
    :description="$t('common.feedback.noRelatedData')"
    compact
  />
</template>
