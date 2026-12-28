<script setup lang="ts">
import Dashboard_layout from "@/layouts/dashboard/dashboard_layout.vue"
import HostSlot from "@/shared/plugin-sdk/HostSlot.vue"
import { useSessionUserStore } from "@/shared/session/user"

const sessionUser = useSessionUserStore()
</script>

<template>
  <section class="dashboard-page">
    <dashboard_layout/>
    <host-slot v-if="sessionUser.id != null" :key="sessionUser.id" slot-id="dashboard.sections" class="dashboard-page__plugin-sections" />
  </section>
</template>

<style scoped>
.dashboard-page {
  min-height: 100%;
  background: rgb(var(--v-theme-background));
}

.dashboard-page__plugin-sections {
  display: block;
  padding: 0 16px 24px;
}
</style>
