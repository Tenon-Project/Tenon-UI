<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref,watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {getApiMessage} from '@/scripts/utils/apiMessage'
import message from '@/scripts/utils/message'
import {DEFAULT_AGENT_PREFERENCES,useAgentPreferences} from '@/views/agent/composables/useAgentPreferences'
import type {AgentUserPreferences} from '@/views/agent/services/agentConfigApi'

const props=defineProps<{apiBase:string}>()
const emit=defineEmits<{dirty:[value:boolean];busy:[value:boolean]}>()
const {t,te}=useI18n()
const store=useAgentPreferences()
const draft=ref<AgentUserPreferences>({...DEFAULT_AGENT_PREFERENCES})
const baseline=ref('')
const loading=ref(false)
const busy=ref(false)
const error=ref('')
/** 是否拿到过服务端数据：未加载成功时不渲染表单，避免把默认值误存为用户设置。 */
const loaded=ref(false)
/** 与后端 `AgentPreferenceSerializer.custom_instructions` 的上限一致。 */
const MAX_CUSTOM_LENGTH=2000
let generation=0
let disposed=false

/** 个性化下拉的取值清单：键名与后端枚举一致，顺序即展示顺序。 */
const FIELD_KEYS=['base_style','warmth','enthusiasm','emoji_usage','visual_answers','headers_lists'] as const
type PersonaField=typeof FIELD_KEYS[number]
const OPTION_VALUES:Record<PersonaField,string[]>={
  base_style:['default','professional','friendly','blunt','whimsical','efficient','sarcastic'],
  warmth:['enhanced','default','reduced'],
  enthusiasm:['enhanced','default','reduced'],
  emoji_usage:['enhanced','default','reduced'],
  visual_answers:['enhanced','default','reduced'],
  headers_lists:['default','concise'],
}
/** 行标签使用短键名，避免 i18n 键与后端字段蛇形命名耦合。 */
const FIELD_LABEL_KEYS:Record<PersonaField,string>={base_style:'baseStyle',warmth:'warmth',enthusiasm:'enthusiasm',emoji_usage:'emojiUsage',visual_answers:'visualAnswers',headers_lists:'headersLists'}

const dirty=computed(()=>JSON.stringify(draft.value)!==baseline.value)
watch(dirty,value=>emit('dirty',value))
watch(busy,value=>emit('busy',value))
/** 自定义指令按码点计数：emoji 等代理对算 1 个字，与文案「字」的语义一致。 */
const customLength=computed(()=>Array.from(draft.value.custom_instructions).length)
// 浏览器 maxlength 与 JS length 都按 UTF-16 code unit 计：第 2000 位恰逢
// 代理对时会把 emoji 截成 lone surrogate，提交后 PostgreSQL 编码直接 500。
// 超限时按码点截断回写，并剔除粘贴硬截可能产生的孤项代理对——从源头
// 消除这种字节形态。
watch(()=>draft.value.custom_instructions,value=>{
  const points=Array.from(value)
  const overflow=points.length>MAX_CUSTOM_LENGTH
  const broken=points.some(point=>/^[\uD800-\uDFFF]$/.test(point))
  if(!overflow && !broken) return
  draft.value.custom_instructions=points.filter(point=>!/^[\uD800-\uDFFF]$/.test(point)).slice(0,MAX_CUSTOM_LENGTH).join('')
})

/** 选项展示名在 labels 命名空间共享；基础风格与档位共用一套档名。 */
function optionLabel(value:string):string {return t('agent.settings.persona.labels.'+value)}
/** 选项描述按「字段_取值」组合键维护；缺键（如各字段的默认档）显示空。 */
function optionDescription(field:PersonaField,value:string):string {
  const key='agent.settings.persona.descriptions.'+field+'_'+value
  return te(key) ? t(key) : ''
}
/** 读取真实偏好：共享 store 已有数据时也重新拉取，避免表单展示陈旧值。 */
async function load():Promise<void> {
  const current=++generation
  loading.value=true;error.value=''
  try {
    await store.load()
    if(disposed || current!==generation) return
    draft.value={...store.preferences.value}
    baseline.value=JSON.stringify(draft.value)
    loaded.value=true
  }
  catch(reason) {if(!disposed && current===generation) error.value=getApiMessage(reason,'agent.settings.loadFailed')}
  finally {if(!disposed && current===generation) loading.value=false}
}
/** 全量保存当前表单，成功后以服务端回包重置基线；失败保留输入。 */
async function save():Promise<void> {
  if(busy.value || !dirty.value) return
  busy.value=true;error.value=''
  try {
    const saved=await store.save({...draft.value})
    if(disposed) return
    draft.value={...saved}
    baseline.value=JSON.stringify(draft.value)
    void message.showSuccess(null,t('agent.settings.saved'))
  }
  catch(reason) {if(!disposed) error.value=getApiMessage(reason,'agent.settings.saveFailed')}
  finally {if(!disposed) busy.value=false}
}
onMounted(()=>void load())
onBeforeUnmount(()=>{disposed=true;generation++;emit('dirty',false)})
</script>
<template>
  <section class="aui-settings-panel" data-test="persona-settings-panel">
    <header class="aui-settings-page-header"><h2>{{ t('agent.settings.persona.title') }}</h2></header>
    <p class="persona-help">{{ t('agent.settings.persona.help') }}</p>
    <p v-if="loading" role="status">{{ t('agent.assistantUi.loading') }}</p>
    <div v-else-if="error && !loaded" class="persona-load-error">
      <p role="alert" class="aui-settings-error">{{ error }}<button type="button" class="aui-settings-text-button" @click="load">{{ t('agent.assistantUi.retryLoad') }}</button></p>
    </div>
    <form v-else class="persona-form" :aria-label="t('agent.settings.persona.title')" :aria-busy="busy" @submit.prevent="save">
      <fieldset :disabled="busy" class="aui-settings-form-fields"><legend class="aui:sr-only">{{ t('agent.settings.persona.title') }}</legend>
        <div v-for="field in FIELD_KEYS" :key="field" class="persona-row">
          <label :for="'persona-'+field" class="persona-row-label">{{ t('agent.settings.persona.'+FIELD_LABEL_KEYS[field]) }}</label>
          <div class="persona-row-control">
            <select :id="'persona-'+field" v-model="draft[field]" :name="field">
              <option v-for="value in OPTION_VALUES[field]" :key="value" :value="value">{{ optionLabel(value) }}</option>
            </select>
            <small v-if="optionDescription(field,draft[field])" class="persona-row-hint">{{ optionDescription(field,draft[field]) }}</small>
          </div>
        </div>
        <div class="persona-row persona-row--top">
          <label for="persona-custom_instructions" class="persona-row-label">{{ t('agent.settings.persona.customInstructions') }}</label>
          <div class="persona-row-control">
            <textarea id="persona-custom_instructions" v-model="draft.custom_instructions" name="custom_instructions" rows="4" :maxlength="MAX_CUSTOM_LENGTH" :placeholder="t('agent.settings.persona.customInstructionsPlaceholder')" />
            <small class="persona-row-hint"><span>{{ t('agent.settings.persona.customInstructionsHint') }}</span><span>{{ t('agent.settings.persona.charCount',{count:customLength,max:MAX_CUSTOM_LENGTH}) }}</span></small>
          </div>
        </div>
        <label class="aui-settings-toggle-row"><span>{{ t('agent.settings.persona.showDock') }}<small>{{ t('agent.settings.persona.showDockDescription') }}</small></span><input v-model="draft.show_dock" type="checkbox" role="switch" name="show_dock"></label>
      </fieldset>
      <footer class="aui-settings-form-actions"><button type="submit" class="aui-settings-primary" :disabled="busy || !dirty">{{ t(busy ? 'agent.settings.saving' : 'agent.settings.save') }}</button></footer>
    </form>
    <p v-if="error && loaded" role="alert" class="aui-settings-error">{{ error }}</p>
  </section>
</template>
<style scoped>
.persona-help {
  margin: 0 0 16px;
  color: var(--aui-muted-foreground);
  font-size: 13px;
}
.persona-row {
  display: grid;
  grid-template-columns: minmax(120px, 1fr) minmax(220px, 1fr);
  align-items: start;
  gap: 8px 24px;
  padding: 10px 0;
  border-block-end: 1px solid var(--aui-border);
}
.persona-row:last-of-type {
  border-block-end: none;
}
.persona-row-label {
  align-self: center;
  font-weight: 600;
  font-size: 13px;
}
.persona-row--top .persona-row-label {
  align-self: start;
  padding-top: 6px;
}
.persona-row-control {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
.persona-row-control select,
.persona-row-control textarea {
  width: 100%;
  min-width: 0;
  padding: 7px 10px;
  border: 1px solid var(--aui-border);
  border-radius: 7px;
  background: var(--aui-muted);
  color: var(--aui-foreground);
  font: inherit;
  line-height: 1.4;
}
.persona-row-control textarea {
  min-height: 90px;
  resize: vertical;
}
.persona-row-hint {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  color: var(--aui-muted-foreground);
  font-size: 12px;
  line-height: 1.5;
}
.persona-row-hint > span {
  min-width: 0;
}
.persona-row-hint + .persona-row-hint {
  margin-top: 2px;
}
.aui-settings-toggle-row small {
  display: block;
  margin-top: 3px;
  color: var(--aui-muted-foreground);
  font-weight: 400;
  font-size: 12px;
}
@media (max-width: 600px) {
  .persona-row {
    grid-template-columns: 1fr;
  }
  .persona-row-label {
    align-self: start;
  }
}
</style>
