<script setup lang="ts">
import AppEmptyState from '@/components/common/AppEmptyState.vue'
</script>

<template>
  <AppEmptyState
    icon="mdi-magnify"
    :title="$t('common.feedback.noData')"
    :description="$t('common.feedback.noRelatedData')"
    compact
  />
</template>
