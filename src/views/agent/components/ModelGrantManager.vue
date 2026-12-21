<template>
  <section class="aui-settings-panel" data-test="model-grant-manager">
    <header class="aui-settings-page-header"><h2>{{ t('agent.config.grants.title') }}</h2></header>
    <p class="aui-settings-muted">{{ t('agent.config.grants.description') }}</p>
    <div v-if="loading" role="status" class="aui-settings-muted">{{ t('agent.config.common.loading') }}</div>
    <template v-else>
      <p v-if="!catalog.list.length" class="aui-settings-empty">{{ t('agent.config.grants.emptyTitle') }}</p>
      <div v-else class="aui-settings-resource-list">
        <article v-for="grant in catalog.list" :key="grant.id" class="aui-settings-resource-row">
          <div class="aui-settings-resource-main">
            <strong>{{ grant.role_name }}</strong>
            <span class="aui-settings-resource-description">{{ grantLabel(grant) }}</span>
          </div>
          <div class="aui-settings-resource-actions">
            <button type="button" class="aui-settings-text-button" :disabled="saving" @click="requestDelete(grant)">{{ t('agent.config.actions.delete') }}</button>
          </div>
        </article>
      </div>
      <form v-if="canManage" class="aui-settings-form-fields" data-test="model-grant-form" @submit.prevent="submit">
        <div class="aui-settings-two-columns">
          <label class="aui-settings-field"><span>{{ t('agent.config.grants.roleLabel') }}</span>
            <select v-model="form.role_id" required data-test="model-grant-role">
              <option value="" disabled>{{ t('agent.config.grants.selectRole') }}</option>
              <option v-for="role in catalog.roles" :key="role.id" :value="role.id">{{ role.name }}</option>
            </select>
          </label>
          <label class="aui-settings-field"><span>{{ t('agent.config.grants.providerLabel') }}</span>
            <select v-model="form.provider_key" required data-test="model-grant-provider">
              <option value="" disabled>{{ t('agent.config.grants.selectProvider') }}</option>
              <option v-for="provider in catalog.providers" :key="provider.provider_key" :value="provider.provider_key">{{ provider.display_name || provider.provider_key }}</option>
            </select>
          </label>
        </div>
        <label class="aui-settings-field"><span>{{ t('agent.config.grants.modelLabel') }}</span>
          <select v-model="form.model_name" data-test="model-grant-model">
            <option value="">{{ t('agent.config.grants.allModels') }}</option>
            <option v-for="model in providerModels" :key="model" :value="model">{{ model }}</option>
          </select>
        </label>
        <footer class="aui-settings-form-actions">
          <span v-if="error" role="alert" class="aui-settings-field-error">{{ error }}</span>
          <button type="submit" class="aui-settings-primary" :disabled="saving || !form.role_id || !form.provider_key">{{ t(saving ? 'agent.settings.saving' : 'agent.config.actions.create') }}</button>
        </footer>
      </form>
    </template>
    <AgentDangerConfirmDialog v-model="deleteOpen" :title="t('agent.config.grants.deleteTitle')" :text="deleteText" :cancel-text="t('agent.config.actions.cancel')" :confirm-text="t('agent.config.actions.delete')" :loading="saving" @cancel="deleteOpen=false" @confirm="confirmDelete" />
  </section>
</template>

<script setup lang="ts">
/**
 * 供应商/模型使用授权管理面板。
 *
 * 授权是角色级的：管理员把「某角色 → 某供应商（或其中某个模型）」的
 * 使用权授予出去；授权表非空后，未被覆盖的用户在选择器里看不到对应
 * 条目，运行时也会被拒绝。凭据与端点信息不在本面板出现。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import notify from '@/scripts/utils/message'
import {
  createAgentModelGrant,
  deleteAgentModelGrant,
  listAgentModelGrants,
  type AgentModelGrantCatalog,
  type AgentModelGrantRecord,
} from '../services/agentConfigApi.ts'
import { createAgentApiClient } from '../services/apiClient'
import AgentDangerConfirmDialog from './AgentDangerConfirmDialog.vue'

const props = withDefaults(defineProps<{ apiBase: string; canManage?: boolean }>(), { canManage: false })
const { t } = useI18n()

const catalog = ref<AgentModelGrantCatalog>({ list: [], roles: [], providers: [] })
const modelCatalog = ref<Record<string, string[]>>({})
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const deleteOpen = ref(false)
const pendingDelete = ref<AgentModelGrantRecord | null>(null)
const form = ref({ role_id: '', provider_key: '', model_name: '' })

/** 精确授权的模型候选来自供应商目录，而不是从既有授权反推。 */
const providerModels = computed(() => modelCatalog.value[form.value.provider_key] ?? [])

watch(() => form.value.provider_key, () => {
  form.value.model_name = ''
})

const deleteText = computed(() => {
  const grant = pendingDelete.value
  if (!grant) return ''
  const model = grant.model_name || t('agent.config.grants.allModels')
  return t('agent.config.grants.deleteText', { role: grant.role_name, provider: grant.provider_key, model })
})

function grantLabel(grant: AgentModelGrantRecord): string {
  const model = grant.model_name || t('agent.config.grants.allModels')
  return t('agent.config.grants.rowLabel', { provider: grant.provider_key, model })
}

/** 读取授权清单与角色/供应商候选。 */
async function fetchGrants(): Promise<void> {
  loading.value = true
  try {
    catalog.value = await listAgentModelGrants(props.apiBase, t('agent.config.grants.loadFailed'))
    error.value = ''
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : t('agent.config.grants.loadFailed')
    notify.showError(null, error.value)
  } finally {
    loading.value = false
  }
}

/** 模型目录按当前（管理员）账号拉取——管理员不受授权限制，返回全部条目。 */
async function fetchModelCatalog(): Promise<void> {
  try {
    const catalogResponse = await createAgentApiClient(props.apiBase).listModels()
    const grouped: Record<string, string[]> = {}
    for (const item of catalogResponse.models) {
      const key = String(item.provider_key || '')
      if (!key) continue
      grouped[key] = [...(grouped[key] ?? []), String(item.model_name || '')].filter(Boolean)
    }
    modelCatalog.value = grouped
  } catch {
    // 目录拉取失败只影响精确授权候选，保留整供应商授权能力。
  }
}

/** 供应商被删除或停用后清理表单里已失效的选择。 */
function pruneFormSelection(): void {
  if (!form.value.provider_key) return
  const providerExists = catalog.value.providers.some(
    (provider) => provider.provider_key === form.value.provider_key,
  )
  if (!providerExists) {
    form.value = { role_id: form.value.role_id, provider_key: '', model_name: '' }
    return
  }
  if (form.value.model_name && !providerModels.value.includes(form.value.model_name)) {
    form.value.model_name = ''
  }
}

/** 供应商配置变化后刷新授权清单与候选目录。 */
async function reload(): Promise<void> {
  await Promise.all([fetchGrants(), fetchModelCatalog()])
  pruneFormSelection()
}

async function submit(): Promise<void> {
  if (saving.value || !form.value.role_id || !form.value.provider_key) return
  saving.value = true
  try {
    await createAgentModelGrant(props.apiBase, {
      role_id: form.value.role_id,
      provider_key: form.value.provider_key,
      model_name: form.value.model_name,
      idempotency_key: crypto.randomUUID(),
    }, t('agent.config.grants.saveFailed'))
    notify.showSuccess(null, t('agent.config.grants.saved'))
    form.value = { role_id: form.value.role_id, provider_key: '', model_name: '' }
    error.value = ''
    await fetchGrants()
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : t('agent.config.grants.saveFailed')
    notify.showError(null, error.value)
  } finally {
    saving.value = false
  }
}

function requestDelete(grant: AgentModelGrantRecord): void {
  pendingDelete.value = grant
  deleteOpen.value = true
}

async function confirmDelete(): Promise<void> {
  const grant = pendingDelete.value
  if (!grant || saving.value) return
  saving.value = true
  try {
    await deleteAgentModelGrant(props.apiBase, grant.id, t('agent.config.grants.deleteFailed'))
    notify.showSuccess(null, t('agent.config.grants.deleted'))
    deleteOpen.value = false
    pendingDelete.value = null
    await fetchGrants()
  } catch (reason) {
    notify.showError(null, reason instanceof Error ? reason.message : t('agent.config.grants.deleteFailed'))
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void reload()
})

defineExpose({ reload })
</script>
