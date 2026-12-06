<script setup lang="ts">
import { computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Spec } from 'generative-frame/spec'
import GenerativePanel from '@/views/agent/assistant/GenerativePanel.vue'
import { ASSISTANT_HOST } from '@/views/agent/assistant/types'
import { isObject, parseUiSpec } from '@/views/agent/assistant/generative'

const props = defineProps<{ requestId: string; questions: unknown; answers?:unknown; answered?: boolean; expired?: boolean; historical?:boolean }>()
const { t } = useI18n()
const host = inject(ASSISTANT_HOST)
const questions = computed(() => Array.isArray(props.questions) ? props.questions.filter(isObject).slice(0,4) : [])
const answers=computed(()=>isObject(props.answers) ? props.answers : {})
const spec = computed(() => {
  const elements: Spec['elements'] = { form:{type:'Form',props:{gap:4},children:[],on:{submit:{action:'respond',params:{values:{$event:''}}}}} }
  questions.value.forEach((question,index) => {
    const id = 'q' + index
    const label = typeof question.question === 'string' ? question.question : ''
    const options = Array.isArray(question.options) ? question.options.filter(isObject).filter((item) => typeof item.label === 'string').slice(0,4) : []
    elements[id] = options.length ? {
      type:question.multi_select ? 'CheckboxGroup' : 'RadioGroup',
      props:{name:id,label,options:options.map((item)=>({label:item.label,value:item.label,...(typeof item.description === 'string'?{description:item.description}:{})}))},
    } : {type:'Input',props:{name:id,label,required:true,multiline:true,maxLength:4096}}
    elements.form!.children!.push(id)
    if (options.length) {
      elements[id + '_free'] = {type:'Input',props:{name:id + '_free',label:t('agent.assistantUi.otherAnswer'),maxLength:4096}}
      elements.form!.children!.push(id + '_free')
    }
  })
  elements.submit = {type:'Button',props:{label:t('agent.assistantUi.submit'),submit:true,buttonStyle:'primary'}}
  elements.form!.children!.push('submit')
  return questions.value.length ? parseUiSpec({root:'form',elements}) : null
})

/** 回答只送往当前连接会话的提问命令。 */
async function answer(params: Record<string, unknown>): Promise<unknown> {
  if(props.historical) return
  if (!isObject(params.values)) throw new Error(t('agent.assistantUi.formRequired'))
  const values = params.values
  const answers = Object.fromEntries(questions.value.map((question,index) => {
    const free = values['q'+index+'_free']
    const selected = values['q'+index]
    const value = typeof free === 'string' && free.trim() ? free.trim() : Array.isArray(selected) ? selected.join('、') : typeof selected === 'string' ? selected.trim() : ''
    return [String(question.id || ''),value]
  }))
  if (Object.values(answers).some((value)=>!value)) throw new Error(t('agent.assistantUi.formRequired'))
  if(!host) throw new Error(t('agent.assistantUi.formSubmitFailed'))
  return await host.answer(props.requestId,answers)
}
</script>
<template>
  <section v-if="answered" class="aui-question-receipt" role="status"><strong>{{ t('agent.assistantUi.submitted') }}</strong><dl><div v-for="question in questions" :key="String(question.id)"><dt>{{ question.question }}</dt><dd>{{ answers[String(question.id)] }}</dd></div></dl></section>
  <p v-else-if="expired" class="aui:text-muted-foreground aui:text-sm">{{ t('agent.assistantUi.expired') }}</p>
  <GenerativePanel v-else-if="spec" :spec="spec" :call-id="requestId" :answered="answered" :readonly="historical" allow-while-running :on-response="answer" />
  <p v-else class="aui:text-muted-foreground aui:text-sm">{{ t('agent.assistantUi.uiInvalid') }}</p>
</template>
<style scoped>
.aui-question-receipt { margin-block:12px; padding:14px 16px; border:1px solid var(--aui-border); border-radius:14px; font-size:12px; }
.aui-question-receipt > strong { color:var(--aui-muted-foreground); font-weight:500; }.aui-question-receipt dl { margin-top:10px; }.aui-question-receipt dl > div + div { margin-top:10px; }.aui-question-receipt dt { color:var(--aui-muted-foreground); }.aui-question-receipt dd { margin:4px 0 0; color:var(--aui-foreground); white-space:pre-wrap; overflow-wrap:anywhere; }
</style>
