<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,ref,watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useTheme} from 'vuetify'
import {useRouter} from 'vue-router'
import {createAgentApiClient} from '@/views/agent/services/apiClient'
import {useUserStore} from '@/store/userInfo'
import notify from '@/scripts/utils/message'
import {getApiMessage} from '@/scripts/utils/apiMessage'
import type {AgentSession} from '@/views/agent/types/session'
import type {SessionActionRequest,SessionMenuRequest,SessionShare,SessionServerAction} from '@/views/agent/types/sessionActions'

const props=defineProps<{apiBase:string;request:SessionMenuRequest | null}>()
const emit=defineEmits<{close:[];updated:[session:AgentSession];deleted:[id:string];select:[id:string];busy:[value:boolean]}>()
const {t,locale}=useI18n()
const theme=useTheme()
const router=useRouter()
const api=computed(()=>createAgentApiClient(props.apiBase))
const dialog=ref<HTMLDialogElement>()
const session=ref<AgentSession | null>(null)
const title=ref('')
const days=ref(7)
const shares=ref<SessionShare[]>([])
const loading=ref(false)
const saving=ref(false)
const error=ref('')
const busy=computed(()=>loading.value || saving.value)
let generation=0
let disposed=false
let creationId=''
let directPayload:SessionActionRequest | null=null
const kind=computed(()=>props.request?.action)
const dialogTitle=computed(()=>t('agent.sessions.'+(kind.value==='rename' ? 'renameTitle':kind.value==='share' ? 'shareTitle':kind.value==='fork' ? 'fork':'delete')))
watch(busy,value=>emit('busy',value))

/** 结束交互时丢弃迟到读取，不取消已提交到服务端的写入。 */
function finish():void {generation++;dialog.value?.close();session.value=null;error.value='';loading.value=false;saving.value=false;emit('close')}
function cancel():void {if(!saving.value) finish()}
function shareLink(share:SessionShare):string {return new URL(router.resolve({name:'agent-share',params:{shareId:share.id},hash:'#'+encodeURIComponent(share.token)}).href,window.location.origin).href}
function expires(value:string):string {return new Intl.DateTimeFormat(locale.value,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value))}
function expired(share:SessionShare):boolean {return Date.parse(share.expires_at)<=Date.now()}
async function copy(value:string):Promise<void> {if(!navigator.clipboard?.writeText) throw new Error(t('agent.sessions.copyFailed'));await navigator.clipboard.writeText(value)}

watch(()=>props.request,async request=>{
  const scope=++generation
  error.value='';session.value=null;shares.value=[];creationId=crypto.randomUUID();directPayload=null
  dialog.value?.close()
  if(!request) {loading.value=false;return}
  if(request.action==='copy-id') {
    try {await copy(request.id);if(scope===generation) void notify.showSuccess(null,t('agent.sessions.idCopied'))}
    catch(reason) {if(scope===generation) void notify.showError(null,getApiMessage(reason,t('agent.sessions.copyFailed')))}
    finally {if(scope===generation) finish()}
    return
  }
  loading.value=true
  try {
    const record=await api.value.getSession(request.id)
    if(disposed || scope!==generation) return
    session.value=record;title.value=record.title
    if(['rename','delete','share'].includes(request.action)) {
      await nextTick();if(scope!==generation || disposed) return;dialog.value?.showModal()
      if(request.action==='share') {const result=await api.value.listSessionShares(record.id);if(scope===generation && !disposed) shares.value=result.list}
    } else {
      saving.value=true
      const suffix=t('agent.sessions.fork')
      const forkTitle=Array.from(record.title || t('agent.assistantUi.newThread')).slice(0,196-Array.from(suffix).length).join('')+' · '+suffix
      directPayload={action:request.action as SessionServerAction,expected_version:record.version || 1,...(request.action==='fork' ? {client_request_id:creationId,title:forkTitle}: {})}
      const result=await api.value.sessionAction(record.id,directPayload)
      if(scope!==generation || disposed) return
      emit('updated',result)
      if(request.action==='fork') emit('select',result.id)
      void notify.showSuccess(null,t('agent.sessions.actionDone'))
      finish()
    }
  } catch(reason) {if(scope===generation && !disposed) {error.value=getApiMessage(reason,t('agent.sessions.actionFailed'));if(request.action==='fork' && session.value) {await nextTick();if(scope===generation && !disposed) dialog.value?.showModal()} else if(!dialog.value?.open) {void notify.showError(null,error.value);finish()}}}
  finally {if(scope===generation && !disposed) {loading.value=false;saving.value=false}}
},{immediate:true})

/** 对话框失败保留输入和幂等标识，重试不会创建第二个分享。 */
async function submit():Promise<void> {
  const record=session.value
  if(!record || busy.value) return
  const scope=generation
  saving.value=true;error.value=''
  try {
    if(kind.value==='rename') {
      const result=await api.value.sessionAction(record.id,{action:'rename',title:title.value.trim(),expected_version:record.version || 1})
      if(scope!==generation || disposed) return
      emit('updated',result);finish();void notify.showSuccess(null,t('agent.sessions.actionDone'))
    } else if(kind.value==='delete') {
      await api.value.deleteSession(record)
      if(scope!==generation || disposed) return
      emit('deleted',record.id);finish();void notify.showSuccess(null,t('agent.sessions.actionDone'))
    } else if(kind.value==='share') {
      const result=await api.value.createSessionShare(record.id,{client_request_id:creationId,expected_version:record.version || 1,expires_in_days:days.value})
      if(scope!==generation || disposed) return
      shares.value=[result,...shares.value.filter(share=>share.id!==result.id)]
      creationId=crypto.randomUUID();void notify.showSuccess(null,t('agent.sessions.shareCreated'))
    } else if(kind.value==='fork' && directPayload) {
      const result=await api.value.sessionAction(record.id,directPayload)
      if(scope!==generation || disposed) return
      emit('updated',result);emit('select',result.id);finish();void notify.showSuccess(null,t('agent.sessions.actionDone'))
    }
  } catch(reason) {if(scope===generation && !disposed) error.value=getApiMessage(reason,t('agent.sessions.actionFailed'))}
  finally {if(scope===generation && !disposed) saving.value=false}
}

async function revoke(share:SessionShare):Promise<void> {
  if(busy.value) return
  const scope=generation;saving.value=true;error.value=''
  try {await api.value.revokeSessionShare(share.id);if(scope===generation && !disposed) {shares.value=shares.value.map(item=>item.id===share.id ? {...item,revoked:true}:item);void notify.showSuccess(null,t('agent.sessions.revoked'))}}
  catch(reason) {if(scope===generation && !disposed) error.value=getApiMessage(reason,t('agent.sessions.actionFailed'))}
  finally {if(scope===generation && !disposed) saving.value=false}
}
async function copyShare(share:SessionShare):Promise<void> {try {await copy(shareLink(share));void notify.showSuccess(null,t('agent.sessions.shareLinkCopied'))} catch(reason) {void notify.showError(null,getApiMessage(reason,t('agent.sessions.copyFailed')))}}
watch(days,()=>{if(!saving.value) creationId=crypto.randomUUID()})
watch(()=>useUserStore().id,finish)
onBeforeUnmount(()=>{disposed=true;generation++;dialog.value?.close();emit('busy',false)})
</script>
<template>
  <dialog ref="dialog" class="aui-root aui-session-dialog" :class="{'aui-dark':theme.current.value.dark}" :aria-label="dialogTitle" @cancel.prevent="cancel">
    <form :aria-busy="busy" @submit.prevent="submit">
      <h2>{{ dialogTitle }}</h2>
      <template v-if="kind==='rename'"><label class="aui-session-field"><span>{{ t('agent.sessions.newTitle') }}</span><input v-model="title" name="session-title" autofocus required maxlength="200" :disabled="busy"></label></template>
      <p v-else-if="kind==='delete'">{{ t('agent.sessions.deleteDescription',{title:session?.title || t('agent.assistantUi.newThread')}) }}</p>
      <template v-else-if="kind==='share'">
        <p>{{ t('agent.sessions.shareNotice') }}</p>
        <label class="aui-session-field"><span>{{ t('agent.sessions.expires') }}</span><select v-model.number="days" name="share-expiry" :disabled="busy"><option v-for="value in [1,7,30]" :key="value" :value="value">{{ t('agent.sessions.expiryDays',{days:value}) }}</option></select></label>
        <p v-if="loading" role="status">{{ t('agent.assistantUi.loading') }}</p>
        <ul v-if="shares.length" class="aui-session-shares"><li v-for="share in shares" :key="share.id"><div><time>{{ expires(share.expires_at) }}</time><span v-if="share.revoked">{{ t('agent.sessions.revoked') }}</span><span v-else-if="expired(share)">{{ t('agent.sessions.expired') }}</span></div><div><button v-if="!share.revoked && !expired(share)" type="button" class="aui-text-button" :disabled="busy" @click="copyShare(share)">{{ t('agent.sessions.copyLink') }}</button><button v-if="!share.revoked" type="button" class="aui-text-button" :disabled="busy" @click="revoke(share)">{{ t('agent.sessions.revoke') }}</button></div></li></ul>
      </template>
      <p v-if="error" role="alert" class="aui-session-error">{{ error }}</p>
      <footer><button type="button" class="aui-secondary-button" :disabled="saving" @click="cancel">{{ t(kind==='share' ? 'agent.assistantUi.close':'agent.assistantUi.cancel') }}</button><button type="submit" class="aui-primary-button" :class="{'is-danger':kind==='delete'}" :disabled="busy">{{ t(saving ? 'agent.settings.saving':kind==='share' ? 'agent.sessions.createShare':kind==='delete' ? 'agent.assistantUi.delete':kind==='fork' ? 'agent.sessions.fork':'agent.settings.save') }}</button></footer>
    </form>
  </dialog>
</template>
<style>
.aui-session-dialog { margin:auto; width:min(480px,calc(100dvw - 32px)); max-height:85dvh; overflow:auto; padding:24px; border:1px solid var(--aui-border); border-radius:16px; background:var(--aui-popover); color:var(--aui-foreground); box-shadow:0 16px 64px #0005; }.aui-session-dialog:modal { overscroll-behavior:contain; }.aui-session-dialog::backdrop { background:#0007; overflow:hidden; overscroll-behavior:contain; }.aui-session-dialog h2 { font-size:18px; font-weight:600; margin-bottom:18px; }.aui-session-dialog p { margin-block:12px; font-size:13px; line-height:1.7; color:var(--aui-muted-foreground); }.aui-session-field { display:grid; gap:8px; margin-block:18px; font-size:13px; }.aui-session-field:has(input[required]) > span:first-child::after { content:' *'; color:#ef4444; font-weight:600; }.aui-session-field input,.aui-session-field select { min-width:0; width:100%; border:1px solid var(--aui-border); border-radius:8px; padding:8px 10px; background:var(--aui-muted); color:var(--aui-foreground); font:inherit; }.aui-session-field select { appearance:auto; }.aui-session-dialog footer { display:flex; justify-content:flex-end; gap:8px; margin-top:22px; }.aui-session-dialog .aui-primary-button { color:var(--aui-primary-foreground); }.aui-session-dialog .aui-primary-button.is-danger { color:white; background:var(--aui-destructive); }.aui-session-dialog .aui-session-error { color:var(--aui-destructive); }.aui-session-shares { display:grid; list-style:none; padding:0; margin-block:18px; }.aui-session-shares li { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; border-block-end:1px solid var(--aui-border); padding-block:9px; }.aui-session-shares li>div { display:flex; gap:8px; align-items:center; font-size:12px; }.aui-session-shares time { color:var(--aui-muted-foreground); }
</style>
