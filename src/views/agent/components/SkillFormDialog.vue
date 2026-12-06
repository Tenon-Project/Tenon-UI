<template>
  <section v-if="modelValue" data-test="agent-skill-form-dialog">
    <header class="aui-settings-page-header"><h2>{{ editing ? i18nText('agent.config.skills.edit','编辑 Skill') : i18nText('agent.config.skills.create','新建 Skill') }}</h2></header>
    <form @submit.prevent="$emit('save')">
      <fieldset class="aui-settings-form-fields" :disabled="saving"><legend class="aui:sr-only">{{ i18nText('agent.config.skills.title','技能') }}</legend>
        <div class="aui-settings-two-columns"><label class="aui-settings-field"><span>{{ i18nText('agent.config.skills.name','名称') }}</span><input :value="form.display_name" name="skill-name" maxlength="200" required data-test="agent-skill-name-input" @input="onTextField('display_name',$event)"></label><label class="aui-settings-field"><span>{{ i18nText('agent.config.skills.key','标识') }}</span><input :value="form.skill_key" name="skill-key" :disabled="editing" required maxlength="100" data-test="agent-skill-key-input" autocapitalize="none" autocorrect="off" @input="onTextField('skill_key',$event)"></label></div>
        <label class="aui-settings-field"><span>{{ i18nText('agent.config.skills.description','描述') }}</span><textarea :value="form.description" name="skill-description" rows="3" maxlength="4000" data-test="agent-skill-description-input" @input="onTextField('description',$event)" /></label>
        <label class="aui-settings-field"><span>{{ i18nText('agent.config.skills.prompt','提示词') }}</span><textarea :value="form.prompt_template" name="skill-prompt" rows="10" maxlength="32000" class="aui-settings-code" data-test="agent-skill-prompt-input" @input="onTextField('prompt_template',$event)" /></label>
        <p v-if="unavailableTools.length" role="alert" class="aui-settings-error">{{ i18nText('agent.extensions.unavailableTools','部分工具已不可用，请重新选择。') }} <button type="button" class="aui-settings-text-button" @click="removeUnavailable">{{ i18nText('agent.extensions.removeUnavailable','移除不可用工具') }}</button></p>
        <fieldset class="aui-settings-tools"><legend>{{ i18nText('agent.config.skills.allowedTools','允许工具') }}</legend><p v-if="!selectedTools.length" class="aui-settings-muted">{{ i18nText('agent.config.skills.allTools','全部工具') }}</p><div class="aui-settings-tool-grid"><label v-for="tool in choices" :key="tool.name" :title="tool.description"><input type="checkbox" name="skill-tools" :checked="selectedTools.includes(tool.name)" :value="tool.name" @change="onToolChange(tool.name,$event)"><span>{{ tool.name }}</span></label></div></fieldset>
        <label class="aui-settings-toggle-row"><span>{{ i18nText('agent.config.common.enabled','启用') }}</span><input type="checkbox" name="skill-enabled" role="switch" :checked="form.enabled" data-test="agent-skill-enabled-switch" @change="onEnabledChange($event)"></label>
      </fieldset>
      <footer class="aui-settings-form-actions"><button type="button" class="aui-settings-text-button" :disabled="saving" @click="$emit('cancel')">{{ i18nText('agent.config.actions.cancel','取消') }}</button><button type="submit" class="aui-settings-primary" :disabled="saving">{{ i18nText('agent.config.actions.save','保存') }}</button></footer>
    </form>
  </section>
</template>

<script setup lang="ts">
import {computed} from 'vue'

export interface SkillFormModel {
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
}

const props = defineProps<{
  modelValue: boolean
  editing: boolean
  saving: boolean
  form: SkillFormModel
  tools?:Array<{name:string;description:string}>
  allowedToolsText: string
  i18nText: (key: string, fallback: string, params?: Record<string, unknown>) => string
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'update:form', value: SkillFormModel): void
  (event: 'update:allowedToolsText', value: string): void
  (event: 'cancel'): void
  (event: 'save'): void
}>()

function updateVisible(value: boolean) {
  if (props.saving) return
  emit('update:modelValue', value)
}

function updateField(key: keyof SkillFormModel, value: unknown) {
  emit('update:form', {
    ...props.form,
    [key]: value,
  })
}
function onTextField(key: 'display_name' | 'skill_key' | 'description' | 'prompt_template', event: Event): void {
  const target = event.target as HTMLInputElement | HTMLTextAreaElement | null
  updateField(key, target?.value ?? '')
}
function onEnabledChange(event: Event): void {
  const target = event.target as HTMLInputElement | null
  updateField('enabled', Boolean(target?.checked))
}
function onToolChange(name: string, event: Event): void {
  const target = event.target as HTMLInputElement | null
  toggleTool(name, Boolean(target?.checked))
}
const selectedTools=computed(()=>props.allowedToolsText.split(/[\n,]/).map(item=>item.trim()).filter(Boolean))
const choices=computed(()=>props.tools || [])
const unavailableTools=computed(()=>selectedTools.value.filter(name=>!choices.value.some(tool=>tool.name===name)))
/** 明确操作后移除不可见工具，不自动改变原有范围。 */
function removeUnavailable():void {emit('update:allowedToolsText',selectedTools.value.filter(name=>!unavailableTools.value.includes(name)).join('\n'))}
/** 使用明确选项维护技能工具范围，不要求输入内部标识。 */
function toggleTool(name:string,checked:boolean):void {const next=new Set(selectedTools.value);if(checked) next.add(name);else next.delete(name);emit('update:allowedToolsText',[...next].join('\n'))}
</script>
