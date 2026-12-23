<template>
  <v-menu v-model="open" :location="menuItem && !smAndDown ? 'start' : 'bottom end'" max-width="calc(100vw - 24px)" :close-on-content-click="false">
    <template #activator="{ props }">
      <v-list-item
        v-if="menuItem"
        v-bind="props"
        role="menuitem"
        :title="t('guard.inboxBell.label')"
        :prepend-icon="total > 0 ? 'mdi-shield-alert-outline' : 'mdi-shield-check-outline'"
        data-test="guard-inbox-bell"
        @click="load"
      >
        <template #append>
          <v-chip v-if="total > 0" size="x-small" color="error" variant="tonal" data-test="guard-menu-pending">{{ total }}</v-chip>
          <v-icon icon="mdi-chevron-right" />
        </template>
      </v-list-item>
      <v-btn
        v-else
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

    <v-card width="380" max-width="calc(100vw - 24px)" elevation="8" rounded="lg">
      <div class="d-flex align-center px-4 py-3">
        <div class="text-body-2 font-weight-bold">{{ t('guard.inboxBell.title') }}</div>
        <v-spacer />
        <v-btn variant="text" size="small" density="compact" :to="{ name: 'guardCenter' }" @click="closeInbox">
          {{ t('guard.inboxBell.viewAll') }}
        </v-btn>
      </div>
      <v-divider class="my-0" />
      <v-list v-if="items.length" density="compact" class="py-1">
        <GuardCompactRow
          v-for="item in items"
          :key="item.id"
          :item="item"
          :kind-label="kindLabel(item.kind_id, item.kind_labels)"
          @select="closeInbox"
        />
      </v-list>
      <div v-else class="px-4 py-6 text-center text-medium-emphasis">
        {{ t('guard.inboxBell.empty') }}
      </div>
    </v-card>
  </v-menu>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDisplay } from 'vuetify'
import { guardRequests, type GuardRequestItem } from '@/shared/api/guard'
import { hasPermission } from '@/shared/session/user'
import { useGuardRealtime } from '@/views/guard/composables/useGuardRealtime'
import GuardCompactRow from '@/features/guard-cards/surfaces/GuardCompactRow.vue'
import { resolveGuardKindLabel } from '@/features/guard-cards/core/kindLabel'

defineProps<{ menuItem?: boolean }>()
const { smAndDown } = useDisplay()
const emit = defineEmits<{ pending: [count: number]; selected: [] }>()

const { t, locale, te, tm, rt } = useI18n()
const open = ref(false)
const total = ref(0)
const items = ref<GuardRequestItem[]>([])

const canView = computed(() => hasPermission('guard.center.access'))
watch(total, count => emit('pending', count), { immediate: true })
watch(canView, allowed => {
  if (allowed) void load()
  else { total.value = 0; items.value = []; open.value = false }
})

function closeInbox() {
  open.value = false
  emit('selected')
}

function kindLabel(kindId: string, labels?: Record<string, string>): string {
  return resolveGuardKindLabel(kindId, labels, { t, locale, te, tm, rt })
}

function scheduleRefresh(): void {
  void load()
}

async function load(): Promise<void> {
  if (!canView.value) return
  try {
    const page = await guardRequests({ box: 'inbox', page: 1, pageSize: 5 })
    if (!canView.value) return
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
