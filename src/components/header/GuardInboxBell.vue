<template>
  <v-menu v-model="open" location="bottom end" :close-on-content-click="false">
    <template #activator="{ props }">
      <v-btn
        v-bind="props"
        icon
        variant="text"
        :aria-label="t('guard.inboxBell.label')"
        data-test="guard-inbox-bell"
        @click="load"
      >
        <v-badge
          :content="total"
          :model-value="total > 0"
          color="error"
          offset-x="2"
          offset-y="2"
        >
          <v-icon :icon="total > 0 ? 'mdi-shield-alert-outline' : 'mdi-shield-check-outline'" />
        </v-badge>
      </v-btn>
    </template>

    <v-card width="360" max-width="calc(100vw - 24px)" elevation="8" rounded="lg">
      <div class="d-flex align-center px-4 py-3">
        <div class="text-subtitle-1 font-weight-bold">{{ t('guard.inboxBell.title') }}</div>
        <v-spacer />
        <v-btn variant="text" size="small" :to="{ name: 'guardCenter' }">
          {{ t('guard.inboxBell.viewAll') }}
        </v-btn>
      </div>
      <v-divider />
      <v-list v-if="items.length" density="compact">
        <v-list-item
          v-for="item in items"
          :key="item.id"
          :title="item.summary || item.kind_id"
          :subtitle="`${kindLabel(item.kind_id)} · ${t(`guard.risk.${item.risk}`)}`"
          :to="{ name: 'guardCenter' }"
        />
      </v-list>
      <div v-else class="px-4 py-6 text-center text-medium-emphasis">
        {{ t('guard.inboxBell.empty') }}
      </div>
    </v-card>
  </v-menu>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { guardRequests, type GuardRequestItem } from '@/shared/api/guard'
import { hasPermission } from '@/shared/session/user'
import { useGuardRealtime } from '@/views/guard/composables/useGuardRealtime'

const { t } = useI18n()
const open = ref(false)
const total = ref(0)
const items = ref<GuardRequestItem[]>([])

const canView = computed(() => hasPermission('guard.center.access'))

function kindLabel(kindId: string): string {
  const key = `guard.kindLabels.${kindId}`
  return t(key) === key ? kindId : t(key)
}

function scheduleRefresh(): void {
  void load()
}

async function load(): Promise<void> {
  if (!canView.value) return
  try {
    const page = await guardRequests({ box: 'inbox', page: 1, pageSize: 5 })
    total.value = page.total
    items.value = page.items
  } catch {
    // 角标失败不打断主界面；下一次打开菜单会重试。
  }
}

useGuardRealtime(scheduleRefresh, () => canView.value)

onMounted(() => {
  void load()
})
</script>
