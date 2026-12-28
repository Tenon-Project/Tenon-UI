<template>
  <section class="aui-settings-panel" data-test="skill-manager">
    <template v-if="!formOpen">
      <header class="aui-settings-page-header"><h2>{{ t('agent.config.skills.title') }}</h2></header>
      <div v-if="canManageGlobal" class="aui-settings-toolbar"><label class="aui-settings-scope"><span class="aui:sr-only">{{ t('agent.settings.scope') }}</span><select v-model="activeScope" name="skill-scope" :disabled="loading || saving"><option value="user">{{ t('agent.settings.userScope') }}</option><option value="global">{{ t('agent.settings.systemScope') }}</option></select></label></div>
      <div class="aui-settings-list-actions"><span>{{ t('agent.settings.configuredCount',{count:skills.length}) }}</span><button type="button" class="aui-icon-button" :disabled="loading || saving || toolsLoading" :aria-label="t('agent.config.actions.refresh')" @click="refresh"><i class="mdi mdi-refresh" aria-hidden="true" /></button><button type="button" class="aui-settings-text-button" :disabled="loading || saving || installSaving" @click="installOpen = true">{{ t('agent.config.actions.install', '从来源安装') }}</button><button type="button" class="aui-settings-primary" :disabled="loading || saving || toolsLoading || toolsFailed" @click="openCreate">{{ t('agent.config.actions.create') }}</button></div>
      <p v-if="loading" role="status" class="aui-settings-muted">{{ t('agent.config.common.loading') }}</p>
      <p v-else-if="!skills.length" class="aui-settings-empty text-center">
        <StateIllustration name="no-plugins" :width="140" class="mb-3" />
        {{ t('agent.config.skills.emptyTitle') }}
      </p>
      <div v-else class="aui-settings-resource-list">
        <article v-for="skill in skills" :key="skill.id || skill.skill_key" class="aui-settings-resource-row">
          <div class="aui-settings-resource-main"><strong>{{ skill.display_name || skill.skill_key }}</strong><span v-if="skill.description" class="aui-settings-resource-description">{{ skill.description }}</span><span class="aui-settings-resource-meta"><span>{{ normalizedTools(skill.allowed_tools).length ? t('agent.settings.toolCount',{count:normalizedTools(skill.allowed_tools).length}) : t('agent.config.skills.allTools') }}</span><span>{{ t(skill.enabled ? 'agent.config.common.enabled' : 'agent.config.common.disabled') }}</span></span></div>
          <div class="aui-settings-resource-actions"><button type="button" class="aui-settings-text-button" :disabled="saving || toolsLoading || toolsFailed || !canEditSkill(skill)" @click="openEdit(skill)">{{ t('agent.config.actions.edit') }}</button><button type="button" class="aui-settings-text-button" :disabled="saving || !canEditSkill(skill)" @click="requestDelete(skill)">{{ t('agent.config.actions.delete') }}</button></div>
        </article>
      </div>
    </template>
    <SkillFormDialog v-if="formOpen" v-model="formOpen" :editing="Boolean(editingId)" :saving="saving" :form="form" :i18n-text="i18nText" :allowed-tools-text="allowedToolsText" :tools="toolOptions" @update:allowed-tools-text="updateAllowedToolsText" @update:form="updateForm" @cancel="closeFormDialog" @save="saveSkill" />
    <AgentDangerConfirmDialog v-model="deleteOpen" :title="t('agent.config.skills.deleteTitle')" :text="t('agent.config.skills.deleteText',{name:pendingDelete?.display_name || pendingDelete?.skill_key || ''})" :cancel-text="t('agent.config.actions.cancel')" :confirm-text="t('agent.config.actions.delete')" :loading="saving" @cancel="closeDeleteDialog" @confirm="deleteSkill" />
    <AgentExtensionInstallDialog v-model="installOpen" :api-base="apiBase" kind="skill" :saving="installSaving" @update:saving="installSaving = $event" @installed="fetchSkills" />
  </section>
</template>

<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
import { onMounted, onBeforeUnmount,ref,watch } from 'vue'
import {createAgentApiClient} from '@/views/agent/services/apiClient'
import { useI18n } from 'vue-i18n'
import notify from '@/scripts/utils/message'
import {
  deleteAgentSkill,
  listAgentSkills,
  saveAgentSkill,
} from '../services/agentConfigApi.ts'
import AgentDangerConfirmDialog from './AgentDangerConfirmDialog.vue'
import AgentExtensionInstallDialog from './AgentExtensionInstallDialog.vue'
import SkillFormDialog, { type SkillFormModel } from './SkillFormDialog.vue'

interface Props {
  apiBase: string
  canManageGlobal?: boolean
}

interface SkillRecord extends SkillFormModel {
  id?: number
  skill_key: string
  display_name: string
  description: string
  prompt_template: string
  allowed_tools: string[]
  is_system?: boolean
  enabled: boolean
  metadata?: Record<string, unknown>
  scope?: 'user' | 'global' | string
  owner_user_id?: number
  /** 乐观锁版本；更新与删除都必须回传。 */
  version?: number
}

const props = withDefaults(defineProps<Props>(), {
  canManageGlobal: false,
})
const { t } = useI18n()
const emit=defineEmits<{dirty:[value:boolean];busy:[value:boolean]}>()
const toolOptions=ref<Array<{name:string;description:string}>>([])
const toolsLoading=ref(false)
const toolsFailed=ref(false)
let listGeneration=0
let disposed=false
let creationKey=''

const skills = ref<SkillRecord[]>([])
const loading = ref(false)
const saving = ref(false)
const formOpen = ref(false)
const deleteOpen = ref(false)
const editingId = ref<number | null>(null)
// 乐观锁版本：更新与删除都必须回传后端记录的 version，否则会被拒（400）。
const editingVersion = ref<number>(1)
const pendingDelete = ref<SkillRecord | null>(null)
const allowedToolsText = ref('')
const activeScope = ref<'user' | 'global'>('user')
const installOpen = ref(false)
const installSaving = ref(false)
const message = ref<{ text: string; type: 'success' | 'error' | 'info' }>({ text: '', type: 'info' })
watch(message,({text,type})=>{if(!text) return;if(type==='success') void notify.showSuccess(null,text);else if(type==='error') void notify.showError(null,text);else void notify.showInfo(null,text)})
const form = ref<SkillRecord>({
  skill_key: '',
  display_name: '',
  description: '',
  prompt_template: '',
  allowed_tools: [],
  enabled: true,
  metadata: {},
})

// 运行时 i18n 合并失败时使用中文兜底，避免配置页出现 agent.* 原始 key。
function i18nText(key: string, fallback: string, params?: Record<string, unknown>) {
  const translated = t(key, params || {})
  const value = typeof translated === 'string' ? translated : String(translated ?? '')
  const text = value && value !== key ? value : fallback
  if (!params) return text
  return Object.entries(params).reduce(
    (result, [name, paramValue]) => result.replace(new RegExp(`\\{${name}\\}`, 'g'), String(paramValue ?? '')),
    text,
  )
}

function normalizedTools(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : []
}

function parseList(value: string) {
  return value
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function scopeLabel(scope?: string) {
  return scope === 'global'
    ? i18nText('agent.config.common.global', '全局')
    : i18nText('agent.config.common.personal', '我的')
}

function canEditSkill(skill: SkillRecord) {
  if (skill.is_system) return false
  return skill.scope==='user' || props.canManageGlobal
}

function resetForm() {
  creationKey=crypto.randomUUID()
  editingId.value = null
  allowedToolsText.value = ''
  form.value = {
    skill_key: '',
    display_name: '',
    description: '',
    prompt_template: '',
    allowed_tools: [],
    enabled: true,
    metadata: {},
    scope: activeScope.value,
  }
}

function openCreate() {
  resetForm()
  formOpen.value = true
}

function openEdit(skill: SkillRecord) {
  editingId.value = skill.id || null
  editingVersion.value = Number(skill.version || 1)
  form.value = {
    skill_key: skill.skill_key || '',
    display_name: skill.display_name || '',
    description: skill.description || '',
    prompt_template: skill.prompt_template || '',
    allowed_tools: normalizedTools(skill.allowed_tools),
    enabled: Boolean(skill.enabled),
    metadata: skill.metadata || {},
    scope: skill.scope || activeScope.value,
  }
  allowedToolsText.value = form.value.allowed_tools.join('\n')
  formOpen.value = true
}

function closeFormDialog() {
  if (saving.value) return
  formOpen.value = false
}

function updateForm(nextForm: SkillFormModel) {
  form.value = {
    ...form.value,
    ...nextForm,
  }
}

function updateAllowedToolsText(nextValue: string) {
  allowedToolsText.value = nextValue
}

function payloadForSave() {
  const payload: Record<string, unknown> = {
    scope: activeScope.value,
    display_name: form.value.display_name,
    description: form.value.description,
    prompt_template: form.value.prompt_template,
    allowed_tools: parseList(allowedToolsText.value),
    enabled: form.value.enabled,
  }
  if (!editingId.value) {
    payload.skill_key = form.value.skill_key
    payload.idempotency_key=creationKey
  } else {
    // 更新必须带乐观锁版本，否则后端直接 400。
    payload.expected_version = editingVersion.value
  }
  return payload
}

async function fetchSkills() {
  const generation=++listGeneration
  loading.value = true
  try {
    const rows = await listAgentSkills(
      props.apiBase,
      activeScope.value,
      i18nText('agent.config.skills.loadFailed', 'Skill 加载失败'),
    )
    if(!disposed && generation===listGeneration) skills.value=rows
  } catch (error) {
    if(disposed || generation!==listGeneration) return
    console.error('Failed to fetch skills:', error)
    message.value = { text: error instanceof Error ? error.message : i18nText('agent.config.skills.loadFailed', 'Skill 加载失败'), type: 'error' }
  } finally {
    if(!disposed && generation===listGeneration) loading.value = false
  }
}

async function refresh():Promise<void> {
  toolsLoading.value=true;toolsFailed.value=false
  const listing=fetchSkills()
  try {const result=await createAgentApiClient(props.apiBase).listTools(undefined,'configuration');if(!disposed) toolOptions.value=result.list || []}
  catch(error) {if(!disposed) {toolsFailed.value=true;message.value={text:i18nText('agent.settings.loadFailed','无法加载配置，请重试。'),type:'error'}}}
  finally {if(!disposed) toolsLoading.value=false}
  await listing
}

async function saveSkill() {
  // 防重入：表单 submit 与保存按钮都会触发本函数，双击也会。
  if (saving.value || activeScope.value==='global' && !props.canManageGlobal) return
  saving.value = true
  try {
    await saveAgentSkill(
      props.apiBase,
      editingId.value,
      payloadForSave(),
      i18nText('agent.config.skills.saveFailed', 'Skill 保存失败'),
    )
    formOpen.value = false
    message.value = { text: i18nText('agent.config.skills.saved', 'Skill 已保存'), type: 'success' }
    await fetchSkills()
  } catch (error) {
    console.error('Failed to save skill:', error)
    message.value = { text: error instanceof Error ? error.message : i18nText('agent.config.skills.saveFailed', 'Skill 保存失败'), type: 'error' }
  } finally {
    saving.value = false
  }
}

function requestDelete(skill: SkillRecord) {
  pendingDelete.value = skill
  deleteOpen.value = true
}

function closeDeleteDialog() {
  deleteOpen.value = false
  pendingDelete.value = null
}

async function deleteSkill() {
  if (!pendingDelete.value?.id) return
  saving.value = true
  try {
    await deleteAgentSkill(
      props.apiBase,
      pendingDelete.value.id,
      Number(pendingDelete.value.version || 1),
      i18nText('agent.config.skills.deleteFailed', 'Skill 删除失败'),
    )
    deleteOpen.value = false
    pendingDelete.value = null
    message.value = { text: i18nText('agent.config.skills.deleted', 'Skill 已删除'), type: 'success' }
    await fetchSkills()
  } catch (error) {
    console.error('Failed to delete skill:', error)
    message.value = { text: error instanceof Error ? error.message : i18nText('agent.config.skills.deleteFailed', 'Skill 删除失败'), type: 'error' }
  } finally {
    saving.value = false
  }
}

const baseline=ref('')
watch(formOpen,open=>{if(open) baseline.value=JSON.stringify([form.value,allowedToolsText.value])},{flush:'sync'})
watch(()=>formOpen.value && JSON.stringify([form.value,allowedToolsText.value])!==baseline.value,value=>emit('dirty',value))
watch(saving,value=>emit('busy',value))
watch(activeScope,()=>{skills.value=[];void fetchSkills()})
watch(()=>props.canManageGlobal,allowed=>{if(!allowed) activeScope.value='user'})
onBeforeUnmount(()=>{disposed=true;listGeneration++;emit('dirty',false);emit('busy',false)})
onMounted(()=>void refresh())
</script>
