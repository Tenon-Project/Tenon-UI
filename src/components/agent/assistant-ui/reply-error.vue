<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ActionBarPrimitiveReload, useAuiState } from '@assistant-ui/vue'
import { replyErrorKey } from '@/views/agent/assistant/replyError'

const props=withDefaults(defineProps<{message:string;retryable?:boolean}>(),{retryable:true})
const {t}=useI18n()
const detail=computed(()=>props.message.slice(0,16000))
const hasDetail=computed(()=>props.message.trim().length>0)
const summary=computed(()=>{
  const key=replyErrorKey(props.message)
  // 未知错误不直接展示原始文本：有详情时引导展开，无详情时只给简短结论。
  if(key === 'replyUnknownError' && !hasDetail.value) return t('agent.assistantUi.replyUnknownErrorBrief')
  return t('agent.assistantUi.'+key)
})
const canRetry=useAuiState((state)=>!state.thread.isRunning && !state.thread.isDisabled && state.message.id === state.thread.messages.at(-1)?.id)
</script>
<template>
  <section class="aui-reply-error" role="alert" data-test="assistant-reply-error">
    <div class="aui-reply-error__heading"><i class="mdi mdi-alert-circle-outline" aria-hidden="true" /><strong>{{ t('agent.assistantUi.replyFailed') }}</strong></div>
    <p>{{ summary }}</p>
    <div class="aui-reply-error__actions">
      <details v-if="hasDetail"><summary>{{ t('agent.assistantUi.errorDetails') }}</summary><pre>{{ detail }}</pre></details>
      <ActionBarPrimitiveReload v-if="retryable && canRetry" class="aui-secondary-button">{{ t('agent.assistantUi.retry') }}</ActionBarPrimitiveReload>
    </div>
  </section>
</template>
<style scoped>
.aui-reply-error { width:100%; min-width:0; margin-block:8px; padding:14px 16px; border:1px solid color-mix(in srgb,var(--aui-destructive) 30%,var(--aui-border)); border-radius:12px; background:color-mix(in srgb,var(--aui-destructive) 4%,var(--aui-background)); font-size:13px; line-height:1.6; }
.aui-reply-error__heading { display:flex; align-items:center; gap:8px; color:var(--aui-destructive); }.aui-reply-error__heading .mdi { font-size:17px; }.aui-reply-error__heading strong { font-size:13px; font-weight:600; }
.aui-reply-error > p { margin:6px 0 12px; color:var(--aui-foreground); overflow-wrap:anywhere; }
.aui-reply-error__actions { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }.aui-reply-error__actions details { flex:1; min-width:0; }.aui-reply-error__actions summary { width:fit-content; color:var(--aui-muted-foreground); font-size:12px; cursor:pointer; }
.aui-reply-error__actions pre { max-height:240px; overflow:auto; margin:10px 0 0; padding:10px; border:1px solid var(--aui-border); border-radius:7px; background:var(--aui-muted); color:var(--aui-muted-foreground); font:11px/1.6 ui-monospace,monospace; white-space:pre-wrap; overflow-wrap:anywhere; }
.aui-reply-error__actions .aui-secondary-button { flex-shrink:0; min-height:28px; padding:4px 12px; font-size:12px; }
</style>
