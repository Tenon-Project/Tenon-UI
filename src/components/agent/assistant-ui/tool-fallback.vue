<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuiState } from '@assistant-ui/vue'
import { CollapsibleRoot, CollapsibleTrigger, CollapsibleContent } from 'reka-ui'
import GenerativePanel from '@/views/agent/assistant/GenerativePanel.vue'
import QuestionForm from '@/views/agent/assistant/QuestionForm.vue'
import ApprovalCard from '@/views/agent/workspace/ChatWorkspace/MessageTimeline/ApprovalCard.vue'
import ToolCallRenderer from '@/views/agent/components/tools/ToolCallRenderer.vue'
import ArtifactCard from '@/views/agent/workspace/ChatWorkspace/MessageTimeline/ArtifactCard.vue'
import ChangeSummaryCard from '@/views/agent/workspace/ChatWorkspace/MessageTimeline/ChangeSummaryCard.vue'
import { ASSISTANT_HOST } from '@/views/agent/assistant/types'
import { isObject, resultSpec } from '@/views/agent/assistant/generative'
import type { ToolCardAction } from '@/views/agent/types/events'

const { t } = useI18n()
const host = inject(ASSISTANT_HOST)
const part = useAuiState((s) => s.part.type === 'tool-call' ? s.part : null)
const tool = computed(() => host?.findTool(part.value?.toolCallId || ''))
const historical=computed(()=>Boolean(tool.value?.historical))
const sourceEvent=computed(()=>host?.state().events.find((event)=>event.eventId === part.value?.toolCallId))
const approval = computed(() => historical.value ? undefined:host?.findApproval(part.value?.toolCallId || ''))
const open = ref(false)
const result = computed(() => {
  let value: unknown = part.value?.result
  for (let index = 0; index < 3 && isObject(value) && Object.hasOwn(value,'result'); index++) value = value.result
  return value
})
const ui = computed(() => tool.value?.toolName === 'present_ui' && isObject(result.value) && result.value.ui_version === 1 ? result.value.ui_spec : null)
const question = computed(() => {
  if(!tool.value?.toolCallId.startsWith('question:')) return null
  const args = tool.value?.args
  if (args && typeof args.request_id === 'string' && Array.isArray(args.questions)) return args
  return isObject(result.value) && typeof result.value.request_id === 'string' && Array.isArray(result.value.questions) ? result.value : null
})
const structured = computed(() => resultSpec(result.value))
const rendererCall=computed(()=>tool.value && !historical.value ? {
  id:tool.value.eventId,call_id:tool.value.toolCallId,tool_call_id:tool.value.toolCallId,
  tool_name:tool.value.toolName,source_plugin_id:tool.value.sourcePluginId,args:tool.value.args,status:tool.value.status,
  metadata:{args:tool.value.args,result:tool.value.result,error:tool.value.error,risk_level:tool.value.riskLevel,source_plugin_id:tool.value.sourcePluginId,display:tool.value.display},
} : null)
const status = computed(() => approval.value ? 'toolPending' : tool.value?.status === 'failed' || part.value?.isError ? 'toolFailed' : tool.value?.status === 'running' ? 'toolRunning' : 'toolComplete')
const title = computed(() => typeof tool.value?.display?.title === 'string' ? tool.value.display.title : part.value?.toolName || '')
const actions = computed<ToolCardAction[]>(() => {
  if(historical.value) return []
  const raw = tool.value?.display?.actions
  if (!Array.isArray(raw)) return []
  return raw.filter(isObject).filter((item) => typeof item.type === 'string' && typeof item.label === 'string').slice(0,8) as unknown as ToolCardAction[]
})

/** 限制长日志体积，保留可读工具详情。 */
function formatted(value: unknown): string {
  try { return (typeof value === 'string' ? value : JSON.stringify(value,null,2) || '').slice(0,16000) } catch { return '' }
}

/** 工具动作保留原始调用上下文，由宿主动作路由重新校验。 */
function runAction(action: ToolCardAction): void {
  if (host && tool.value && !historical.value && !host.state().disabled) host.toolAction({event:tool.value,action})
}

/** 复用注册卡片生成的动作，最终交给原有宿主授权与审批链路。 */
function rendererAction(action:Record<string,unknown>):void {
  if(typeof action.type === 'string') runAction(action as unknown as ToolCardAction)
}
</script>
<template>
  <ArtifactCard v-if="sourceEvent?.kind === 'artifact'" :event="sourceEvent" />
  <ChangeSummaryCard v-else-if="sourceEvent?.kind === 'file_change'" :event="sourceEvent" />
  <GenerativePanel v-else-if="ui" :key="(part?.toolCallId || '') + ':' + (tool?.uiResponse?.message_id || '') + ':' + Boolean(tool?.uiExpired)" :spec="ui" :call-id="part?.toolCallId || ''" :run-id="tool?.runId" :answered="Boolean(tool?.uiResponse)" :expired="tool?.uiExpired" :readonly="historical" :receipt-message-id="tool?.uiResponse?.message_id" />
  <QuestionForm v-else-if="question" :request-id="String(question.request_id)" :questions="question.questions" :answers="isObject(result) ? result.answers : question.answers" :answered="isObject(result) && result.answered === true" :historical="historical" :expired="question.status === 'expired' || question.status === 'cancelled' || (typeof question.expires_at === 'string' && Date.now() >= Date.parse(question.expires_at))" />
  <div v-else class="aui-tool" :data-status="status">
    <CollapsibleRoot v-model:open="open">
      <CollapsibleTrigger class="aui-tool__trigger">
        <span class="aui-tool__status" :class="{'is-running':!historical && status === 'toolRunning'}"><i class="mdi" :class="historical ? 'mdi-history':status === 'toolRunning' ? 'mdi-loading' : status === 'toolFailed' ? 'mdi-alert-circle-outline' : approval ? 'mdi-shield-check-outline' : 'mdi-check-circle-outline'" aria-hidden="true" /></span>
        <span class="aui-tool__title">{{ title }}</span><span class="aui-tool__label">{{ historical ? t('agent.sessions.historyRecord'):t('agent.assistantUi.' + status) }}</span><i class="mdi mdi-chevron-down" :class="{'aui:rotate-180':open}" aria-hidden="true" />
      </CollapsibleTrigger>
      <CollapsibleContent class="aui-tool__details aui-tool-surface">
        <template v-if="Object.keys(part?.args || {}).length"><h4>{{ t('agent.assistantUi.arguments') }}</h4><pre>{{ formatted(part?.args) }}</pre></template>
        <ToolCallRenderer v-if="rendererCall" :call="rendererCall" @action="rendererAction" />
        <template v-else-if="result !== undefined"><h4>{{ t('agent.assistantUi.result') }}</h4><GenerativePanel v-if="structured" :spec="structured" :call-id="part?.toolCallId || ''" :readonly="historical" /><pre v-else>{{ formatted(result) }}</pre></template>
      </CollapsibleContent>
    </CollapsibleRoot>
    <fieldset v-if="approval" class="aui-tool__approval" :disabled="host?.state().disabled">
      <ApprovalCard :event="approval" @approve="host?.approve($event.event,$event.otpCode,$event.trustSeconds)" @reject="host?.reject($event)" @allow-session="host?.allowSession($event.event,$event.otpCode,$event.grantLifetime,$event.trustSeconds)" />
    </fieldset>
    <div v-if="actions.length" class="aui-tool__actions"><button v-for="action in actions" :key="action.type + action.label" class="aui-secondary-button" :disabled="host?.state().disabled" @click="runAction(action)">{{ action.label }}</button></div>
  </div>
</template>
<style scoped>
.aui-tool { margin-block:8px; width:100%; min-width:0; border:1px solid var(--aui-border); border-radius:10px; overflow:hidden; }
.aui-tool__trigger { display:flex; align-items:center; gap:8px; width:100%; padding:11px 12px; color:var(--aui-muted-foreground); background:transparent; font-size:12px; text-align:start; }
.aui-tool__title { min-width:0; flex:1; overflow:hidden; color:var(--aui-foreground); text-overflow:ellipsis; white-space:nowrap; font-weight:500; }
.aui-tool__label { flex-shrink:0; font-size:11px; }
.aui-tool__status { display:flex; font-size:15px; }
.aui-tool__status.is-running { animation:aui-tool-spin 1.4s linear infinite; }
.aui-tool__details { padding:0 12px 12px; font-size:12px; }
.aui-tool__details h4 { padding-block:8px 4px; color:var(--aui-muted-foreground); font-size:11px; font-weight:500; }
.aui-tool__details pre { max-height:320px; overflow:auto; padding:10px; border-radius:6px; background:var(--aui-muted); white-space:pre-wrap; overflow-wrap:anywhere; font:11px/1.6 ui-monospace,monospace; }
.aui-tool__approval { margin:0; min-width:0; padding:12px; border:0; border-top:1px solid var(--aui-border); }
.aui-tool__approval :deep(.gc-inline-card) { width:100%; max-width:none; border:0; border-radius:0; background:transparent; box-shadow:none; }
.aui-tool__approval :deep(.gc-inline-card__header) { padding:0 0 8px; }
.aui-tool__approval :deep(.gc-inline-card__body) { padding:0 0 10px; }
.aui-tool__approval :deep(.gc-inline-card__actions) { padding:10px 0 0; background:transparent; }
.aui-tool__approval :deep(.timeline-approval-card) { width:100%; max-width:none; padding:0; border:0; border-radius:0; background:transparent; box-shadow:none; gap:12px; }
.aui-tool__approval :deep(.timeline-approval-card__icon) { display:none; }
.aui-tool__approval :deep(.timeline-approval-card__header) { display:block; }
.aui-tool__approval :deep(.timeline-approval-card__heading) { gap:4px; }
.aui-tool__approval :deep(.timeline-approval-card__heading strong) { font-size:14px; font-weight:600; }
.aui-tool__approval :deep(.timeline-approval-card__heading span),
.aui-tool__approval :deep(.timeline-approval-card__warning) { font-size:12px; }
.aui-tool__approval :deep(.timeline-approval-card__summary div) { grid-template-columns:88px minmax(0,1fr); gap:12px; padding:8px 12px; }
.aui-tool__approval :deep(.timeline-approval-card__summary dt),
.aui-tool__approval :deep(.timeline-approval-card__summary dd),
.aui-tool__approval :deep(.timeline-approval-card__args summary) { font-size:12px; }
.aui-tool__approval :deep(.timeline-approval-card__actions) { margin:0; padding:10px 0 0; background:transparent; }
.aui-tool__approval :deep(.v-btn) { border-radius:var(--sm-radius,8px); font-size:12px; letter-spacing:normal; text-transform:none; }
.aui-tool__actions { display:flex; flex-wrap:wrap; align-items:center; gap:8px; padding:0 12px 12px; }
.aui-tool__approval .aui-tool__actions { padding:0; }
@keyframes aui-tool-spin { to { transform:rotate(360deg); } }
</style>

