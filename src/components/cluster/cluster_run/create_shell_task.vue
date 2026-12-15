<template>
  <v-card class="command-runner-card" elevation="0">
    <div class="command-runner-card__header">
      <div>
        <h2>{{ t('cluster.execution.runner') }}</h2>
      </div>
      <!-- 目标节点可能是 Linux 或 Windows，命令语法不同，这里允许切换。 -->
      <v-select
        v-model="commandLanguage"
        :items="commandLanguageItems"
        item-title="title"
        item-value="value"
        :aria-label="t('cluster.execution.fields.commandLanguage')"
        density="compact"
        variant="outlined"
        hide-details
        class="command-runner-card__language"
      />
    </div>

    <v-card-text class="command-runner-card__body">
      <div class="runner-fields">
        <div class="runner-fields__item">
          <select-node-group variant="outlined" density="comfortable" class="mb-3"
            v-model="group"
            ref="group_selectRef"
            required
            :label="t('cluster.execution.fields.cluster')"
            hide-details="auto"
            :error-messages="groupErrors"
            @update:model-value="groupErrors = []"
          />
        </div>
        <div class="runner-fields__item">
          <v-text-field variant="outlined" density="comfortable" class="mb-3"
            :label="t('cluster.execution.fields.execPath')"
            max-length="512"
            v-model="base_path"
            hide-details
            prepend-inner-icon="mdi-folder-outline"
          />
        </div>
      </div>

      <div class="template-trigger">
        <v-btn
          variant="tonal"
          size="small"
          prepend-icon="mdi-file-document-outline"
          @click="templateDialog = true"
        >
          {{ t('cluster.execution.template.selectFromTemplate') }}
        </v-btn>
        <v-chip
          v-if="activeTemplateName"
          size="small"
          color="primary"
          variant="outlined"
          closable
          @click:close="clearTemplate"
        >
          {{ activeTemplateName }}
        </v-chip>
      </div>

      <v-expansion-panels variant="accordion" class="var-panel">
        <v-expansion-panel elevation="0">
          <v-expansion-panel-title>
            <div class="var-panel__title">
              <v-icon size="16">mdi-variable</v-icon>
              <span>{{ t('cluster.execution.variables.title') }}</span>
              <v-chip size="x-small" variant="tonal" color="info" class="ml-2">
                {{ t('cluster.execution.variables.clickToInsert') }}
              </v-chip>
            </div>
          </v-expansion-panel-title>
          <v-expansion-panel-text>
            <div v-for="group in variableGroups" :key="group.label" class="var-group">
              <div class="var-group__label">{{ group.label }}</div>
              <div class="var-group__items">
                <v-tooltip v-for="v in group.items" :key="v.key" :text="v.desc" location="top">
                  <template v-slot:activator="{ props }">
                    <v-chip
                      v-bind="props"
                      size="small"
                      variant="outlined"
                      color="primary"
                      class="var-chip"
                      @click="insertVariable(v.key)"
                    >
                      <code>{{ v.key }}</code>
                    </v-chip>
                  </template>
                </v-tooltip>
              </div>
            </div>
            <div class="var-panel__hint">
              <v-icon size="14">mdi-information-outline</v-icon>
              {{ t('cluster.execution.variables.hint') }}
            </div>
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>

      <cluster-command
        ref="shell_inputRef"
        class="shell_input"
        v-model="shell"
        :lang="commandLanguage"
        :min-height="300"
        :max-height="520"
        :template-params="templateParamNames"
      />
      <div v-if="shellErrors.length" class="text-error text-caption mt-n2">
        {{ shellErrors[0] }}
      </div>

      <div v-if="templateParams.length > 0" class="template-params">
        <div class="template-params__title">
          <v-icon size="16" color="primary">mdi-form-textbox</v-icon>
          <span>{{ t('cluster.execution.template.params') }}</span>
        </div>
        <div class="template-params__grid">
          <div v-for="param in templateParams" :key="param.name" class="template-params__item">
            <v-text-field
              v-if="param.type === 'string' || param.type === 'path'"
              v-model="templateParamValues[param.name]"
              :label="param.name"
              :required="Boolean(param.required)"
              :hint="param.default !== undefined ? t('cluster.execution.template.defaultHint', { value: param.default }) : undefined"
              :placeholder="String(param.default ?? '')"
              :rules="param.required ? [(v: string) => !!v || t('cluster.execution.template.required')] : []"
              class="mb-3"
              density="comfortable"
              variant="outlined"
              hide-details="auto"
            >
              <template v-slot:append>
                <v-chip size="x-small" variant="tonal" color="info">
                  {{ param.type }}
                </v-chip>
              </template>
            </v-text-field>

            <v-text-field
              v-else-if="param.type === 'int' || param.type === 'float'"
              v-model.number="templateParamValues[param.name]"
              :label="param.name"
              :required="Boolean(param.required)"
              type="number"
              :hint="param.default !== undefined ? t('cluster.execution.template.defaultHint', { value: param.default }) : undefined"
              :placeholder="String(param.default ?? '')"
              :rules="param.required ? [(v: any) => v !== '' && v !== null && v !== undefined || t('cluster.execution.template.required')] : []"
              class="mb-3"
              density="comfortable"
              variant="outlined"
              hide-details="auto"
            >
              <template v-slot:append>
                <v-chip size="x-small" variant="tonal" color="info">
                  {{ param.type }}
                </v-chip>
              </template>
            </v-text-field>

            <v-switch
              v-else-if="param.type === 'bool'"
              v-model="templateParamValues[param.name]"
              :label="param.name"
              :hint="param.default !== undefined ? t('cluster.execution.template.defaultHint', { value: param.default }) : undefined"
              density="compact"
              inset
              color="primary"
              hide-details
            />
          </div>
        </div>
      </div>

      <v-expansion-panels variant="accordion" class="strategy-panel">
        <v-expansion-panel elevation="0">
          <v-expansion-panel-title>
            <div class="strategy-panel__title">
              <v-icon size="18">mdi-tune-variant</v-icon>
              <span>{{ t('cluster.execution.strategy.title') }}</span>
            </div>
          </v-expansion-panel-title>
          <v-expansion-panel-text>
            <ExecutionStrategyPanel
              :model-value="strategy"
              @update:model-value="applyStrategy"
            />
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
    </v-card-text>

    <v-card-actions class="command-runner-card__actions">
      <v-btn
        variant="text"
        prepend-icon="mdi-broom"
        :disabled="disabledSubmit"
        @click="reset"
      >
        {{ t('common.actions.clear') }}
      </v-btn>
      <v-spacer/>
      <v-btn
        color="primary"
        variant="flat"
        prepend-icon="mdi-play"
        :disabled="disabledSubmit"
        @click="submit"
      >
        {{ t('cluster.execution.execute') }}
      </v-btn>
    </v-card-actions>

    <v-dialog v-model="templateDialog" width="calc(100vw - 24px)" max-width="720" scrollable>
      <v-card>
        <v-card-title class="template-dialog__title">
          <v-icon size="20" color="primary">mdi-file-document-outline</v-icon>
          <span>{{ t('cluster.execution.template.templateList') }}</span>
          <v-spacer />
          <v-btn icon="mdi-close" size="small" variant="text" rounded="lg" :aria-label="t('common.actions.close')" @click="templateDialog = false" />
        </v-card-title>
        <v-card-text class="template-dialog__content">
          <v-data-table
            :headers="templateHeaders"
            :items="templates"
            :loading="templateLoading"
            :no-data-text="t('cluster.execution.template.noTemplates')"
            hover
            @click:row="onSelectTemplate"
          >
            <template v-slot:item.params_count="{ item }">
              <v-chip size="small" variant="tonal" color="info">
                {{ item.params_count ?? 0 }}
              </v-chip>
            </template>
          </v-data-table>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="templateDialog = false">
            {{ t('common.actions.close') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>

<script setup lang="ts">
import ClusterCommand from "@/components/cluster/form/ClusterCommand.vue";
import SelectNodeGroup from "@/components/input/selectNodeGroup.vue";
import ExecutionStrategyPanel, {
  DEFAULT_EXECUTION_STRATEGY,
  type ExecutionStrategy,
} from "@/components/cluster/cluster_run/ExecutionStrategyPanel.vue";
import { playbookApi } from "@/shared/api/playbook";
import { ref, reactive, computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";

interface TemplateParam {
  name: string
  type: string
  default?: string | number | boolean | null
  required?: boolean
  description?: string
}

interface TemplateItem {
  uuid: string
  name: string
  description?: string
  params_schema?: TemplateParam[]
  params_count?: number
  creator?: string
  body?: string
}

const { t } = useI18n()

const variableGroups = computed(() => [
  {
    label: t('cluster.execution.variables.groupNode'),
    items: [
      { key: '${node.uuid}', desc: t('cluster.execution.variables.nodeUuid') },
      { key: '${node.name}', desc: t('cluster.execution.variables.nodeName') },
      { key: '${node.hostname}', desc: t('cluster.execution.variables.nodeHostname') },
      { key: '${node.system}', desc: t('cluster.execution.variables.nodeSystem') },
      { key: '${node.arch}', desc: t('cluster.execution.variables.nodeArch') },
    ]
  },
  {
    label: t('cluster.execution.variables.groupGroup'),
    items: [
      { key: '${group.name}', desc: t('cluster.execution.variables.groupName') },
      { key: '${group.id}', desc: t('cluster.execution.variables.groupId') },
    ]
  },
  {
    label: t('cluster.execution.variables.groupTask'),
    items: [
      { key: '${task.uuid}', desc: t('cluster.execution.variables.taskUuid') },
    ]
  },
  {
    label: t('cluster.execution.variables.groupSystem'),
    items: [
      { key: '${timestamp}', desc: t('cluster.execution.variables.timestamp') },
      { key: '${date}', desc: t('cluster.execution.variables.date') },
      { key: '${datetime}', desc: t('cluster.execution.variables.datetime') },
    ]
  },
])

function insertVariable(varKey: string) {
  shell_inputRef.value?.insertText(varKey)
}

const props = defineProps({
  disabledSubmit: {
    type: Boolean,
    default: false
  }
})
const shell_inputRef = ref()
const group_selectRef = ref()
const emit = defineEmits(['onSubmit'])

const group = defineModel<string | undefined>('group', { default: undefined })
const base_path = defineModel<string | null>('base_path', { default: '' })
const shell = defineModel<string>('shell', { default: '' })
/**
 * 命令语法。
 *
 * 集群里的节点可能是 Linux 或 Windows，两者命令语法不兼容，因此允许用户
 * 显式选择；选择结果只影响编辑器的语法高亮与补全，以及是否发起后端
 * POSIX 命令合法性校验。
 */
const commandLanguage = ref<'sh' | 'bat' | 'powershell'>('sh')
/** 命令语法选项。 */
const commandLanguageItems = computed(() => [
  { title: 'Shell', value: 'sh' },
  { title: 'CMD', value: 'bat' },
  { title: 'PowerShell', value: 'powershell' },
])
const groupErrors = ref<string[]>([])
const shellErrors = ref<string[]>([])

const templateDialog = ref(false)
const templateLoading = ref(false)
const templates = ref<TemplateItem[]>([])
const activeTemplateName = ref<string | null>(null)
const templateParams = ref<TemplateParam[]>([])
/** 供编辑器 ${param} 补全使用的参数名列表。 */
const templateParamNames = computed(() => templateParams.value.map((param) => param.name).filter(Boolean))
const templateParamValues = reactive<Record<string, any>>({})

const templateHeaders = computed(() => [
  { title: t('cluster.execution.template.name'), key: 'name', sortable: true },
  { title: t('cluster.execution.template.description'), key: 'description', sortable: false },
  { title: t('cluster.execution.template.paramCount'), key: 'params_count', sortable: false, width: '100' },
  { title: t('cluster.execution.template.creator'), key: 'creator', sortable: false },
])

// 执行策略由共享可视化面板维护，字段与后端 DEFAULT_STRATEGY 严格对齐
const cloneExecutionStrategy = (): ExecutionStrategy => ({
  ...DEFAULT_EXECUTION_STRATEGY,
  circuit_breaker: { ...DEFAULT_EXECUTION_STRATEGY.circuit_breaker },
})

const strategy = ref<ExecutionStrategy>(cloneExecutionStrategy())

const applyStrategy = (value: ExecutionStrategy) => {
  strategy.value = value
}

function fetchTemplates() {
  templateLoading.value = true
  playbookApi.getTemplates().then((r: any) => {
    const data = r.data
    templates.value = Array.isArray(data?.list) ? data.list : []
  }).catch(() => {
    templates.value = []
  }).finally(() => {
    templateLoading.value = false
  })
}

function onSelectTemplate(_event: any, { item }: { item: any }) {
  const tpl: TemplateItem = item.raw ?? item
  activeTemplateName.value = tpl.name
  if (tpl.body) {
    shell.value = tpl.body
    shell_inputRef.value?.setShell(tpl.body)
  }
  templateParams.value = tpl.params_schema ?? []
  Object.keys(templateParamValues).forEach(k => delete templateParamValues[k])
  templateParams.value.forEach(p => {
    templateParamValues[p.name] = p.default ?? (p.type === 'bool' ? false : '')
  })
  templateDialog.value = false
}

function clearTemplate() {
  activeTemplateName.value = null
  templateParams.value = []
  Object.keys(templateParamValues).forEach(k => delete templateParamValues[k])
}

/** 全默认时不下发策略，让后端沿用 DEFAULT_STRATEGY。 */
function isStrategyDefault(): boolean {
  const current = strategy.value
  const fallback = DEFAULT_EXECUTION_STRATEGY
  return (
    current.batch_size === fallback.batch_size &&
    current.canary_count === fallback.canary_count &&
    current.timeout_per_node === fallback.timeout_per_node &&
    current.max_retries === fallback.max_retries &&
    current.stop_on_failure === fallback.stop_on_failure &&
    current.circuit_breaker.max_failures === fallback.circuit_breaker.max_failures &&
    current.circuit_breaker.failure_rate === fallback.circuit_breaker.failure_rate &&
    current.circuit_breaker.min_sample === fallback.circuit_breaker.min_sample
  )
}

/** 只下发后端 validate_strategy 认识的键，避免策略被静默丢弃。 */
function getStrategyPayload(): Record<string, any> | null {
  if (isStrategyDefault()) return null
  return JSON.parse(JSON.stringify(strategy.value))
}

function getTemplatePayload(): Record<string, any> | null {
  if (!activeTemplateName.value) return null
  const params: Record<string, any> = {}
  templateParams.value.forEach(p => {
    const val = templateParamValues[p.name]
    if (val !== undefined && val !== '') {
      params[p.name] = val
    }
  })
  return { template_name: activeTemplateName.value, params }
}

const submit = () => {
  groupErrors.value = []
  shellErrors.value = []
  if (!group.value) {
    groupErrors.value = [t('cluster.execution.messages.groupRequired')]
    return
  }
  if (shell.value.length < 1) {
    shellErrors.value = [t('cluster.execution.messages.shellRequired')]
    return
  }
  const payload: Record<string, any> = {
    node_group: group.value,
    base_path: base_path.value,
    shell: shell.value,
  }
  const strategyPayload = getStrategyPayload()
  if (strategyPayload) payload.strategy = strategyPayload
  const templatePayload = getTemplatePayload()
  if (templatePayload) payload.template = templatePayload
  emit('onSubmit', payload)
}

const reset = () => {
  group.value = undefined
  base_path.value = null
  shell.value = ''
  groupErrors.value = []
  shellErrors.value = []
  shell_inputRef.value.clearShell()
  group_selectRef.value.reset()
  clearTemplate()
  strategy.value = cloneExecutionStrategy()
}

const setData = (data: { group?: string | null; base_path: string | null; shell: string }) => {
  group.value = data.group || undefined
  base_path.value = data.base_path
  shell.value = data.shell
  shell_inputRef.value.setShell(data.shell)
  group_selectRef.value.setSelect(data.group || undefined)
}

onMounted(() => {
  fetchTemplates()
})

defineExpose({
  reset,
  setData
})
</script>

<style scoped>
.command-runner-card {
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: var(--sm-radius);
  box-shadow: var(--sm-shadow);
}

.command-runner-card__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 18px 14px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
}

.command-runner-card__eyebrow {
  display: block;
  color: var(--sm-muted);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.2;
}

.command-runner-card__header h2 {
  margin: 4px 0 0;
  color: rgb(var(--v-theme-on-surface));
  font-size: 18px;
  font-weight: 800;
  letter-spacing: 0;
  line-height: 1.25;
}

.command-runner-card__body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px 18px 18px;
}

.runner-fields {
  display: grid;
  grid-template-columns: 1fr;
  gap: 12px;
}

.runner-fields__item {
  min-width: 0;
}

/*
 * 高度完全由 ClusterCommand/CodeEditor 的 min/max 决定。
 * 这里若再设一次 clamp 高度，会与编辑器内部高度叠加，在下方留下空白。
 */
.shell_input {
  width: 100%;
}

/* 变量提示面板 */
.var-panel {
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: 8px;
  overflow: hidden;
}

.var-panel__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 700;
}

.var-group {
  margin-bottom: 12px;
}

.var-group:last-of-type {
  margin-bottom: 8px;
}

.var-group__label {
  font-size: 12px;
  font-weight: 700;
  color: var(--sm-muted);
  margin-bottom: 6px;
}

.var-group__items {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.var-chip {
  cursor: pointer;
  font-family: monospace;
  font-size: 12px;
  transition: transform var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)), opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.var-chip:hover {
  background: rgba(var(--v-theme-primary), 0.12);
  transform: translateY(-1px);
}

.var-chip code {
  font-size: 11px;
}

.var-panel__hint {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--sm-muted);
  padding-top: 8px;
  border-top: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
}

/* 模板触发按钮行 */
.template-trigger {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

/* 模板参数区 */
.template-params {
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: 8px;
  padding: 14px;
  background: rgba(var(--v-theme-surface-variant), 0.18);
}

.template-params__title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 12px;
  font-size: 12px;
  font-weight: 800;
  color: var(--sm-muted);
}

.template-params__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
}

/* 策略面板 */
.strategy-panel {
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: 8px;
  overflow: hidden;
}

.strategy-panel__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 700;
}

.strategy-fields {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 4px 0;
}

.strategy-fields__item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.strategy-fields__item--switch {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.strategy-fields__item--switch .strategy-fields__label {
  flex-shrink: 0;
}

.strategy-fields__label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}

.strategy-fields__control {
  display: flex;
  align-items: center;
  gap: 12px;
}

.strategy-fields__hint {
  font-size: 12px;
  color: var(--sm-muted);
}

/* 模板对话框 */
.template-dialog__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 700;
}

.template-dialog__content {
  padding: 0 !important;
  max-height: 55vh;
}

.command-runner-card__actions {
  padding: 12px 18px 18px;
  border-top: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  background: rgba(var(--v-theme-surface-variant), 0.38);
}

.command-runner-card__actions :deep(.v-btn) {
  border-radius: 7px;
}

@media screen and (max-width: 1120px) {
  .runner-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media screen and (max-width: 680px) {
  .runner-fields {
    grid-template-columns: 1fr;
  }

  .template-params__grid {
    grid-template-columns: 1fr;
  }

  .command-runner-card__actions {
    align-items: stretch;
    flex-direction: column-reverse;
  }

  .command-runner-card__actions :deep(.v-btn) {
    width: 100%;
  }
}
</style>
