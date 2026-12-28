<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import permissionApi from '@/shared/api/permission'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import { usePermissionContextLookup } from '@/composables/usePermissionContextLookup'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import UserSelector from '@/components/users/UserSelector.vue'
import PermissionContextPicker from '@/components/permission/PermissionContextPicker.vue'
import type { PermissionCatalogItem, PermissionCheckResult, PermissionGroupSummary } from '@/types/permission'

const props = withDefaults(defineProps<{
  catalog: PermissionCatalogItem[]
  allGroups?: PermissionGroupSummary[]
}>(), {
  allGroups: () => [],
})

const { locale, t, te } = useI18n()
const { formatContextBadge } = usePermissionContextLookup()

interface PermissionOption {
  code: string
  label: string
  riskLevel: string
  searchText: string
}

const userId = ref<number | null>(null)
const permissionInput = ref<string | PermissionOption | null>(null)
const permMenuOpen = ref(false)
const ctxKey = ref('')
const ctxValue = ref('')
const checking = ref(false)
const result = ref<PermissionCheckResult | null>(null)

const groupNameByKey = computed(() => {
  const map = new Map<string, string>()
  for (const g of props.allGroups) {
    const label = g.nameKey && te(g.nameKey) ? t(g.nameKey) : g.name
    map.set(g.key, label)
  }
  return map
})

function resolveChainStepLabel(step: string): string {
  return groupNameByKey.value.get(step) || step
}

function handlePermissionSelect(): void {
  permMenuOpen.value = false
}

function filterPermissionOption(_value: string, queryText: string, item?: { raw?: PermissionOption }): boolean {
  const query = String(queryText || '').trim().toLowerCase()
  if (!query) return true
  const raw = item?.raw
  if (!raw) return String(_value || '').toLowerCase().includes(query)
  return raw.searchText.toLowerCase().includes(query)
}

function resolveItemLabel(item: PermissionCatalogItem): string {
  const loc = String(locale.value)
  if (item.source === 'plugin' && item.labelI18n) {
    return item.labelI18n[loc] || item.labelI18n['zh-CN'] || item.labelI18n.en || Object.values(item.labelI18n)[0] || item.code
  }
  if (item.labelKey && te(item.labelKey)) return t(item.labelKey)
  return item.labelKey || item.code
}

const permissionOptions = computed<PermissionOption[]>(() => props.catalog.map((item) => ({
  code: item.code,
  label: resolveItemLabel(item),
  riskLevel: String(item.riskLevel || 'read'),
  searchText: `${item.code} ${resolveItemLabel(item)}`,
})))

const resolvedPermissionCode = computed(() => {
  const raw = permissionInput.value
  if (!raw) return ''
  if (typeof raw === 'string') return raw.trim()
  return String(raw.code || '').trim()
})

const resultPermissionLabel = computed(() => {
  if (!result.value) return ''
  const item = props.catalog.find((c) => c.code === result.value?.code)
  return item ? resolveItemLabel(item) : result.value.code
})

function riskColor(risk: string): string {
  if (risk === 'danger') return 'error'
  if (risk === 'admin') return 'warning'
  if (risk === 'write') return 'info'
  return 'success'
}

async function runCheck(): Promise<void> {
  permMenuOpen.value = false
  const code = resolvedPermissionCode.value
  if (!userId.value || !code) {
    message.showWarning(null, t('permissionManagement.inspector.selectRequired'))
    return
  }
  if (ctxKey.value && !ctxValue.value.trim()) {
    message.showWarning(null, t('permissionManagement.validation.contextValueRequired'))
    return
  }
  checking.value = true
  try {
    const contexts: Record<string, string> = {}
    if (ctxKey.value && ctxValue.value.trim()) {
      contexts[ctxKey.value] = ctxValue.value.trim()
    }
    result.value = await permissionApi.checkPermission(userId.value, code, contexts)
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    checking.value = false
  }
}
</script>

<template>
  <div class="inspector-panel">
    <v-form class="inspector-panel__form" @submit.prevent="runCheck">
      <v-row dense align="center">
        <v-col cols="12" md="3">
          <UserSelector
            v-model="userId"
            :label="t('permissionManagement.inspector.selectUser')"
            density="compact"
            hide-details
          />
        </v-col>
        <v-col cols="12" md="4">
          <v-combobox
            v-model="permissionInput"
            v-model:menu="permMenuOpen"
            :items="permissionOptions"
            :custom-filter="filterPermissionOption"
            item-title="label"
            item-value="code"
            :label="t('permissionManagement.inspector.selectPermission')"
            density="compact"
            variant="outlined"
            clearable
            hide-details
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            @update:model-value="handlePermissionSelect"
          >
            <template #item="{ props: itemProps, item }">
              <v-list-item v-bind="itemProps" :title="item.raw?.label" :subtitle="item.raw?.code">
                <template #append>
                  <v-chip size="x-small" :color="riskColor(String(item.raw?.riskLevel || 'read'))" variant="tonal">
                    {{ te(`permissionManagement.risk.${item.raw?.riskLevel}`) ? t(`permissionManagement.risk.${item.raw?.riskLevel}`) : item.raw?.riskLevel }}
                  </v-chip>
                </template>
              </v-list-item>
            </template>
          </v-combobox>
        </v-col>
        <v-col cols="12" sm="5" md="2">
          <v-select
            v-model="ctxKey"
            :items="[
              { title: t('permissionManagement.contexts.global'), value: '' },
              { title: t('permissionManagement.contexts.nodeGroup'), value: 'node_group' },
              { title: t('permissionManagement.contexts.node'), value: 'node' },
            ]"
            :label="t('permissionManagement.fields.contexts')"
            density="compact"
            variant="outlined"
            hide-details
          />
        </v-col>
        <v-col cols="12" sm="5" md="2">
          <PermissionContextPicker
            v-model="ctxValue"
            :context-key="ctxKey"
            density="compact"
          />
        </v-col>
        <v-col cols="12" sm="2" md="1">
          <v-btn type="submit" color="primary" variant="flat" block :loading="checking">
            {{ t('permissionManagement.inspector.check') }}
          </v-btn>
        </v-col>
      </v-row>
    </v-form>

    <div v-if="result" class="inspector-result">
      <div class="inspector-result__verdict" :class="result.allowed ? 'inspector-result__verdict--allow' : 'inspector-result__verdict--deny'">
        <div class="d-flex flex-wrap align-center ga-3">
          <v-chip
            :color="result.allowed ? 'success' : 'error'"
            variant="flat"
            :prepend-icon="result.allowed ? 'mdi-check-circle-outline' : 'mdi-close-circle-outline'"
          >
            {{ result.allowed ? t('permissionManagement.inspector.verdictAllowed') : t('permissionManagement.inspector.verdictDenied') }}
          </v-chip>
          <span class="font-weight-bold text-body-1">{{ result.userName }}</span>
          <div class="d-flex align-center ga-2 flex-wrap">
            <span class="text-body-2 font-weight-medium">{{ resultPermissionLabel }}</span>
            <code class="text-caption text-medium-emphasis">{{ result.code }}</code>
          </div>
        </div>
        <div class="d-flex flex-wrap align-center ga-2 mt-2">
          <v-chip size="small" variant="tonal">
            {{ t(`permissionManagement.inspector.reason.${result.reason}`) }}
          </v-chip>
          <template v-if="Object.keys(result.queryContexts || {}).length > 0">
            <span class="text-caption text-medium-emphasis">{{ t('permissionManagement.inspector.queryContext') }}:</span>
            <v-chip
              v-for="(val, key) in result.queryContexts"
              :key="key"
              size="x-small"
              color="secondary"
              variant="tonal"
              :title="`${key}=${val}`"
            >
              {{ formatContextBadge(String(key), String(val), t) }}
            </v-chip>
          </template>
        </div>
      </div>

      <div v-if="result.matchedRule" class="mt-4">
        <div class="text-subtitle-2 font-weight-bold mb-2">{{ t('permissionManagement.inspector.matchedRule') }}</div>
        <v-alert :type="result.matchedRule.value ? 'success' : 'error'" variant="tonal" density="compact">
          <div class="d-flex flex-wrap align-center ga-2">
            <code>{{ result.matchedRule.node }}</code>
            <span class="text-body-2">
              ({{ result.matchedRule.sourceType === 'user'
                ? t('permissionManagement.inspector.userDirect')
                : `${result.matchedRule.sourceGroupName} · w:${result.matchedRule.weight}` }})
            </span>
          </div>
          <div v-if="result.matchedRule.inheritanceChain.length > 0" class="d-flex flex-wrap align-center ga-1 mt-2">
            <span class="text-caption mr-1">{{ t('permissionManagement.inspector.inheritanceChain') }}:</span>
            <template v-for="(step, idx) in result.matchedRule.inheritanceChain" :key="`${step}-${idx}`">
              <v-chip size="x-small" variant="tonal" :title="step">{{ resolveChainStepLabel(step) }}</v-chip>
              <v-icon v-if="idx < result.matchedRule.inheritanceChain.length - 1" size="14">mdi-arrow-right</v-icon>
            </template>
          </div>
        </v-alert>
      </div>

      <div v-if="result.overriddenRules.length > 0" class="mt-4">
        <div class="text-subtitle-2 font-weight-bold mb-2">{{ t('permissionManagement.inspector.overriddenRules') }}</div>
        <v-table density="compact">
          <thead>
            <tr>
              <th scope="col">{{ t('permissionManagement.fields.nodeExpression') }}</th>
              <th scope="col">{{ t('permissionManagement.fields.effect') }}</th>
              <th scope="col">{{ t('permissionManagement.inspector.source') }}</th>
              <th scope="col">{{ t('permissionManagement.fields.weight') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(rule, idx) in result.overriddenRules" :key="idx">
              <td><code>{{ rule.node }}</code></td>
              <td>
                <v-chip size="x-small" :color="rule.value ? 'success' : 'error'" variant="tonal">
                  {{ rule.value ? t('permissionManagement.triState.allow') : t('permissionManagement.triState.deny') }}
                </v-chip>
              </td>
              <td>{{ rule.sourceType === 'user' ? t('permissionManagement.inspector.userDirect') : rule.sourceGroupName }}</td>
              <td><v-chip size="x-small" variant="tonal">{{ rule.weight }}</v-chip></td>
            </tr>
          </tbody>
        </v-table>
      </div>
    </div>

    <AppEmptyState
      v-else
      icon="mdi-shield-search"
      :title="t('permissionManagement.inspector.emptyTitle')"
      :description="t('permissionManagement.inspector.emptyDesc')"
    />
  </div>
</template>

<style scoped>
.inspector-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.inspector-panel__form {
  padding: 14px;
  border-radius: var(--sm-radius, 8px);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.14));
  background: rgba(var(--v-theme-surface-variant), 0.25);
}

.inspector-result {
  padding: 16px;
  border-radius: var(--sm-radius, 8px);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.14));
}

.inspector-result__verdict {
  padding: 12px 14px;
  border-radius: var(--sm-radius, 8px);
}

.inspector-result__verdict--allow {
  background: rgba(var(--v-theme-success), 0.08);
}

.inspector-result__verdict--deny {
  background: rgba(var(--v-theme-error), 0.08);
}
</style>
