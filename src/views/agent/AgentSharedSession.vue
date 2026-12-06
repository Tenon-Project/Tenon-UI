<script setup lang="ts">
import {computed,onBeforeUnmount,ref,watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useTheme} from 'vuetify'
import {useRoute} from 'vue-router'
import MarkdownContent from '@/components/agent/assistant-ui/markdown-content.vue'
import {createAgentApiClient} from '@/views/agent/services/apiClient'
import {agentApiPath} from '@/shared/api/paths'
import {getApiMessage} from '@/scripts/utils/apiMessage'
import type {SharedSessionPage} from '@/views/agent/types/sessionActions'
import '@/components/agent/assistant-ui/styles.css'
const route=useRoute()
const {t,locale}=useI18n()
const theme=useTheme()
const api=createAgentApiClient(agentApiPath())
const page=ref<SharedSessionPage | null>(null)
const loading=ref(false)
const error=ref('')
let generation=0
let disposed=false
const shareId=computed(()=>String(route.params.shareId || ''))
const token=computed(()=>{try {return decodeURIComponent(route.hash.slice(1))} catch {return ''}})
const expiry=computed(()=>page.value ? new Intl.DateTimeFormat(locale.value,{dateStyle:'medium',timeStyle:'short'}).format(new Date(page.value.expires_at)):'')
/** 分享只读取静态消息，不创建聊天运行时或工具动作。 */
async function load(more=false):Promise<void> {
  if(loading.value || more && !page.value?.has_more) return
  const scope=generation;loading.value=true;error.value=''
  try {
    const result=await api.readSessionShare(shareId.value,token.value,more ? page.value?.next_seq || 0:0)
    if(disposed || scope!==generation) return
    page.value=more && page.value ? {...result,messages:[...page.value.messages,...result.messages]}:result
  } catch(reason) {if(!disposed && scope===generation) {if(!more) page.value=null;error.value=getApiMessage(reason,t('agent.sessions.invalidShare'))}}
  finally {if(!disposed && scope===generation) loading.value=false}
}
watch(()=>[shareId.value,token.value],()=>{generation++;page.value=null;loading.value=false;void load()},{immediate:true})
onBeforeUnmount(()=>{disposed=true;generation++})
</script>
<template>
  <article class="aui-root aui-shared-session" :class="{'aui-dark':theme.current.value.dark}">
    <header><span>{{ t('agent.sessions.sharedTitle') }}</span><h1>{{ page?.title || t('agent.assistantUi.newThread') }}</h1><p v-if="expiry">{{ t('agent.sessions.sharedExpiry',{date:expiry}) }}</p></header>
    <p v-if="error" role="alert" class="aui-shared-error">{{ error }} <button type="button" class="aui-text-button" @click="load(Boolean(page))">{{ t('agent.assistantUi.retryLoad') }}</button></p>
    <p v-if="loading && !page" role="status">{{ t('agent.assistantUi.loading') }}</p>
    <template v-if="page"><p v-if="!page.messages.length" class="aui-shared-empty">{{ t('agent.sessions.emptyShared') }}</p><section v-for="message in page.messages" :key="message.seq" class="aui-shared-message" :class="{'is-user':message.role==='user'}"><MarkdownContent :text="message.content" /></section><button v-if="page.has_more" type="button" class="aui-text-button aui-shared-more" :disabled="loading" @click="load(true)">{{ t(loading ? 'agent.assistantUi.loading':'agent.sessions.loadMessages') }}</button></template>
  </article>
</template>
<style scoped>
.aui-shared-session { width:min(760px,100%); min-width:0; margin:24px auto; padding:24px clamp(16px,3vw,28px) 48px; background:var(--aui-background); color:var(--aui-foreground); border:1px solid var(--aui-border); border-radius:var(--sm-radius,8px); }.aui-shared-session header { padding-bottom:24px; margin-bottom:32px; border-block-end:1px solid var(--aui-border); }.aui-shared-session header>span,.aui-shared-session header p { color:var(--aui-muted-foreground); font-size:12px; }.aui-shared-session h1 { font-size:24px; font-weight:600; margin-block:12px; overflow-wrap:anywhere; }.aui-shared-message { min-width:0; margin-block:32px; }.aui-shared-message.is-user { width:fit-content; max-width:90%; margin-inline-start:auto; padding:10px 16px; border-radius:18px; background:var(--aui-muted); }.aui-shared-error { color:var(--aui-destructive); }.aui-shared-error button { margin-inline-start:8px; }.aui-shared-empty { color:var(--aui-muted-foreground); padding-block:32px; }.aui-shared-more { display:block; margin:24px auto 0; }
@media (max-width:600px) { .aui-shared-session { margin-block:12px; padding:16px 14px 36px; } }
</style>
