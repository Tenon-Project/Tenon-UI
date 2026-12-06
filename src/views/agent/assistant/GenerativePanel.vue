<script setup lang="ts">
import { computed, inject, ref, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { SpecRenderer } from 'generative-frame/spec/vue'
import { ASSISTANT_HOST } from '@/views/agent/assistant/types'
import { catalog, components, parseUiSpec, isObject } from '@/views/agent/assistant/generative'
import '@/components/agent/assistant-ui/generative.css'

const props = defineProps<{ spec: unknown; callId: string; runId?:string; answered?: boolean; expired?:boolean; readonly?:boolean; receiptMessageId?:string; allowWhileRunning?: boolean; onResponse?: (params: Record<string, unknown>) => Promise<unknown> }>()
const host = inject(ASSISTANT_HOST)
const { t, locale } = useI18n()
const spec = computed(() => parseUiSpec(props.spec))
const error = ref(false)
const committed = ref(false)
const pending = ref(false)
const failure = ref('')
const responseText=ref('')
let disposed=false
const answered = computed(() => committed.value || props.answered)
const receiptText=computed(()=>{const event=host?.state().events.find((item)=>item.eventId === 'message:'+props.receiptMessageId);return responseText.value || (event?.kind === 'user_message' ? event.content : '')})
watch(()=>[props.callId,props.runId],()=>{committed.value=false;pending.value=false;failure.value='';responseText.value='';error.value=false})
watch(()=>props.answered,(value,previous)=>{if(previous && !value) {committed.value=false;responseText.value='';failure.value=''}})
onBeforeUnmount(()=>{disposed=true})

/** 表单只形成用户回答，不把模型提供的动作作为宿主调用执行。 */
async function respond(params: Record<string, unknown>, context:{elementId?:string;trigger?:string}): Promise<void> {
  if (props.readonly || !host || answered.value || pending.value || host.state().disabled || (host.state().busy && !props.allowWhileRunning) || !host.state().session) return
  pending.value=true
  failure.value=''
  try {
    let result:unknown
    if(props.onResponse) result=await props.onResponse(params)
    else {
      if(!props.runId || !context.elementId || !['press','submit','confirm','cancel'].includes(context.trigger || '')) throw new Error(t('agent.assistantUi.formSubmitFailed'))
      result=await host.respondUi({run_id:props.runId,tool_call_id:props.callId,element_id:context.elementId,event:context.trigger as 'press'|'submit'|'confirm'|'cancel',values:params.values})
    }
    if(!disposed) {committed.value=true;if(isObject(result) && typeof result.content === 'string') responseText.value=result.content}
  } catch(error) {if(!disposed) failure.value=error instanceof Error ? error.message : t('agent.assistantUi.formSubmitFailed')}
  finally {if(!disposed) pending.value=false}
}
</script>

<template>
  <div class="aui-generated" data-test="generative-ui">
    <p v-if="readonly" class="aui-generated__receipt">{{ t('agent.sessions.historyRecord') }}</p>
    <p v-if="expired" class="aui-generated__receipt" role="status">{{ t('agent.assistantUi.uiExpired') }}</p>
    <div v-else-if="answered" class="aui-generated__receipt" role="status"><strong>{{ t('agent.assistantUi.submitted') }}</strong><p v-if="receiptText">{{ receiptText }}</p></div>
    <fieldset v-else-if="spec && !error" :disabled="readonly || pending || host?.state().disabled || (host?.state().busy && !allowWhileRunning)" class="aui-generated__surface" :aria-busy="pending">
      <legend class="aui:sr-only">{{ t('agent.assistantUi.formResponse') }}</legend>
      <SpecRenderer :key="callId" :spec="spec" :catalog="catalog" :components="components" :handlers="{ respond }" :locale="locale" @error="error = true" />
    </fieldset>
    <p v-else role="status" class="aui-generated__error">{{ t('agent.assistantUi.uiInvalid') }}</p>
    <p v-if="pending" class="aui-generated__receipt" role="status">{{ t('agent.assistantUi.formSubmitting') }}</p>
    <p v-if="failure" class="aui-generated__failure" role="alert">{{ failure }}</p>
  </div>
</template>

<style scoped>
.aui-generated { width:100%; min-width:0; margin-block:12px; }
.aui-generated__surface { width:100%; min-width:0; margin:0; padding:0; border:0; }
.aui-generated__error,.aui-generated__receipt { padding-top:8px; color:var(--aui-muted-foreground); font-size:12px; }
.aui-generated__receipt p { margin-top:6px; white-space:pre-wrap; overflow-wrap:anywhere; }
.aui-generated__failure { margin-top:8px; color:var(--aui-destructive); font-size:12px; }
.aui-generated :deep([data-aui=row]) { flex-wrap:wrap; }
.aui-generated :deep([data-aui=table]) { width:100%; }
.aui-generated :deep([data-aui=chart]) { max-width:100%; overflow:hidden; }
</style>
