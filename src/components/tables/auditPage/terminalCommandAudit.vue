<script setup lang="ts">
import {ref,computed,watch,onMounted,onBeforeUnmount} from 'vue'
import NotData from '@/components/emptyState/notData.vue'
import terminalApi from '@/shared/api/audit/terminal_command_audit'
import {displayBrowserDateTime} from '@/shared/time/datetime'
import TerminalSessionReplay from '@/components/audit/TerminalSessionReplay.vue'
import TerminalAuditLive from '@/components/audit/TerminalAuditLive.vue'
import {TerminalAuditStream} from '@/shared/realtime/terminalAuditStream'
import {authenticationRevision} from '@/shared/auth/tokenStorage'

interface Item {
  key:string;name:string;node_type:'node_select'|'user_select'|'select_session'
  node_uuid:string;user_id?:string;session_uuid?:string;status?:string;children?:Item[]
}
const panel=ref<HTMLElement|null>(null)
const data=ref<Item[]>([])
const open=ref<string[]>([])
const active=ref<string[]>([])
const showReplay=ref(false)
const replayNodeUuid=ref('')
const replaySessionUuid=ref('')
const liveKey=ref('')
let stream:TerminalAuditStream|null=null
let mountObserver:IntersectionObserver|null=null
let visible=true
let destroyed=false
let generation=0
let refreshBusy=false
let refreshQueued=false
const refreshingNodes=new Set<string>()
function normalize(row:any):Item|null {
  const type=row?.node_type
  if(type==='node_select' && typeof row.id==='string')return {key:'node:'+row.id,name:row.name,node_type:type,node_uuid:row.id,children:[]}
  const id=row?.id
  if(type==='user_select' && id?.node_uuid && id?.user_id!=null)return {key:`user:${id.node_uuid}:${id.user_id}`,name:row.name,
    node_type:type,node_uuid:id.node_uuid,user_id:String(id.user_id),children:[]}
  if(type==='select_session' && id?.node_uuid && id?.session_uuid && id?.user_id!=null)return {key:`session:${id.node_uuid}:${id.user_id}:${id.session_uuid}`,
    name:displayBrowserDateTime(row.name,row.name||'-'),node_type:type,node_uuid:id.node_uuid,
    user_id:String(id.user_id),session_uuid:id.session_uuid,status:row.status}
  return null
}
const normalizeRows=(rows:unknown):Item[]=>Array.isArray(rows)?rows.map(normalize).filter((row):row is Item=>!!row):[]
function locate(items:Item[],key:string):Item|undefined {
  for(const item of items){if(item.key===key)return item;const found=locate(item.children??[],key);if(found)return found}
}
const selected=computed(()=>active.value.length?locate(data.value,active.value[0]):undefined)
watch(()=>selected.value?.key,()=>{liveKey.value=selected.value?.status==='active'?selected.value.key:'';showReplay.value=false})
watch(()=>selected.value?.status, status=>{if(status==='active' && selected.value)liveKey.value=selected.value.key})
function merge(old:Item[],fresh:Item[]) {
  const prior=new Map(old.map(item=>[item.key,item]))
  return fresh.map(item=>item.children?{...item,children:prior.get(item.key)?.children??[]}:item)
}
function clearAudit(){
  generation++;data.value=[];open.value=[];active.value=[];liveKey.value='';showReplay.value=false
  replayNodeUuid.value='';replaySessionUuid.value=''
}
function isDenied(error:any){return [401,403,404].includes(error?.response?.status)}
async function loadTerminalRecord(raw:any, expected=generation) {
  const item:Item=raw?.raw??raw
  if(!item?.key || item.node_type==='select_session')return true
  try{
    const result=item.node_type==='node_select'
      ? await terminalApi.load_node_terminal_user_list(item.node_uuid)
      : await terminalApi.load_user_terminal_session_list(item.node_uuid,item.user_id!)
    if(expected!==generation || destroyed)return false
    const target=locate(data.value,item.key)
    if(target)target.children=merge(target.children??[],normalizeRows(result?.data))
    return true
  }catch(error){if(expected===generation&&isDenied(error))clearAudit();return false}
}
async function refreshTree(){
  if(destroyed||!visible)return
  if(refreshBusy){refreshQueued=true;return}
  refreshBusy=true
  const expected=generation
  try{
    const rows=await terminalApi.load_node_list()
    if(expected!==generation||destroyed)return
    data.value=merge(data.value,normalizeRows(rows))
    for(const node of data.value){
      if(expected!==generation||destroyed)return
      if(open.value.includes(node.key)){
        await loadTerminalRecord(node,expected)
        for(const user of node.children??[])if(open.value.includes(user.key))await loadTerminalRecord(user,expected)
      }
    }
    if(active.value.length&&!selected.value){active.value=[];showReplay.value=false}
  }catch(error){if(expected===generation&&isDenied(error))clearAudit()}
  finally {refreshBusy=false;if(refreshQueued){refreshQueued=false;void refreshTree()}}
}
async function refreshNode(nodeUuid:string){
  if(refreshingNodes.has(nodeUuid)){refreshQueued=true;return}
  if(refreshBusy){refreshQueued=true;return}
  const node=data.value.find(item=>item.node_uuid===nodeUuid)
  if(!node || !open.value.includes(node.key))return
  refreshingNodes.add(nodeUuid)
  const expected=generation
  try{
    await loadTerminalRecord(node,expected)
    if(expected!==generation)return
    for(const user of node.children??[])if(open.value.includes(user.key))await loadTerminalRecord(user,expected)
    if(active.value.length&&!selected.value){active.value=[];showReplay.value=false}
  }finally{
    refreshingNodes.delete(nodeUuid)
    if(refreshQueued){refreshQueued=false;void refreshTree()}
  }
}
function downloadSession(){if(selected.value?.session_uuid)void terminalApi.open_download_session_window(selected.value.node_uuid,selected.value.session_uuid)}
function replaySession(){if(selected.value?.session_uuid){replayNodeUuid.value=selected.value.node_uuid;replaySessionUuid.value=selected.value.session_uuid;showReplay.value=true}}
function closeReplay(){showReplay.value=false;replayNodeUuid.value='';replaySessionUuid.value=''}
function revoked(){stream?.stop();clearAudit()}
function syncVisible(){
  if(document.hidden||!visible){stream?.stop();return}
  stream?.start()
}
onMounted(()=>{
  stream=new TerminalAuditStream(()=>({mode:'tree'}),(event,payload)=>{
    if(event==='revoked'){revoked();return}
    if(event==='reauthorizing'){clearAudit();return}
    if(event==='scope_changed'){clearAudit();void refreshTree();return}
    if(event==='changed'&&typeof payload.node_uuid==='string'){void refreshNode(payload.node_uuid);return}
    if(event==='ready'||event==='sync')void refreshTree()
  },()=>{})
  if(panel.value&&typeof IntersectionObserver!=='undefined'){
    mountObserver=new IntersectionObserver(([entry])=>{
      visible=!!entry?.isIntersecting
      if(!visible){stream?.stop();liveKey.value=''}
      else {if(selected.value?.status==='active')liveKey.value=selected.value.key;syncVisible()}
    })
    mountObserver.observe(panel.value)
  }
  document.addEventListener('visibilitychange',syncVisible)
  void refreshTree();syncVisible()
})
watch(authenticationRevision,()=>{stream?.stop();clearAudit();if(!destroyed&&visible){void refreshTree();syncVisible()}},{flush:'sync'})
onBeforeUnmount(()=>{destroyed=true;generation++;stream?.stop();mountObserver?.disconnect();document.removeEventListener('visibilitychange',syncVisible)})
</script>

<template>
  <div ref="panel" class="audit-split-panel" data-testid="terminal-command-audit-panel">
    <aside class="audit-split-panel__sidebar">
      <v-treeview
        v-if="data.length > 0"
        v-model:activated="active"
        v-model:opened="open"
        :items="data"
        :load-children="async item => { await loadTerminalRecord(item) }"
        density="compact"
        item-title="name"
        item-value="key"
        activatable
        open-on-click
        transition
        slim
      >
        <template v-slot:prepend="{ item }">
          <v-icon v-if="item?.node_type === 'node_select'">
            mdi-server
          </v-icon>
          <v-icon v-if="item?.node_type === 'user_select'">
            mdi-account
          </v-icon>
          <v-icon v-if="item?.node_type === 'select_session'">
            mdi-console
          </v-icon>
        </template>
        <template v-slot:append="{ item }">
          <span v-if="item?.node_type === 'select_session' && item.status==='active'" class="text-success text-caption">进行中</span>
        </template>
      </v-treeview>
      <div v-else class="audit-split-panel__sidebar-empty">
        <not-data illustration="no-audit-events" />
      </div>
    </aside>
    <section class="audit-split-panel__main">
      <div class="audit-split-panel__body">
        <div v-if="showReplay" class="audit-replay-embed">
          <div class="audit-replay-header">
            <v-btn icon size="small" variant="text" @click="closeReplay">
              <v-icon>mdi-arrow-left</v-icon>
            </v-btn>
            <span class="text-caption text-medium-emphasis">终端录像回放</span>
          </div>
          <TerminalSessionReplay
            :node-uuid="replayNodeUuid"
            :session-uuid="replaySessionUuid"
          />
        </div>
        <div v-else-if="selected?.session_uuid && liveKey===selected.key" class="audit-live-body">
          <TerminalAuditLive :key="selected.key" :node-uuid="selected.node_uuid" :session-uuid="selected.session_uuid"
            @revoked="revoked" @ended="refreshNode(selected.node_uuid)" />
          <div v-if="selected.status==='closed'" class="d-flex justify-end gap-4 mt-3">
            <v-btn color="primary" prepend-icon="mdi-play" @click="replaySession">录像回放</v-btn>
            <v-btn variant="outlined" prepend-icon="mdi-download" @click="downloadSession">下载录制</v-btn>
          </div>
        </div>
        <div v-else-if="selected?.session_uuid" class="audit-split-panel__actions">
          <v-icon size="64" color="primary">mdi-play-circle-outline</v-icon>
          <div class="d-flex flex-wrap justify-center gap-4">
            <v-btn color="primary" prepend-icon="mdi-play" @click="replaySession">录像回放</v-btn>
            <v-btn variant="outlined" prepend-icon="mdi-download" @click="downloadSession">下载录制</v-btn>
          </div>
        </div>
        <div v-else class="audit-split-panel__placeholder text-medium-emphasis">{{ $t('audit.empty.selectSession') }}</div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.audit-split-panel {
  display: grid;
  grid-template-columns: minmax(250px, 320px) minmax(0, 1fr);
  min-height: 420px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: var(--sm-radius, 8px);
  overflow: hidden;
  background: rgb(var(--v-theme-surface));
}

.audit-split-panel__sidebar {
  display: flex;
  flex-direction: column;
  min-width: 0;
  max-height: 620px;
  padding: 12px;
  border-inline-end: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  overflow: auto;
}

.audit-split-panel__sidebar-empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 280px;
}

.audit-split-panel__main {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.audit-split-panel__body {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 320px;
  padding: 24px;
}

.audit-split-panel__placeholder {
  font-size: 0.9375rem;
}

.audit-live-body { width:100%; min-width:0; }

.audit-split-panel__actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
}

.gap-4 {
  gap: 12px;
}

.audit-replay-embed {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.audit-replay-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  flex-shrink: 0;
}

@media (max-width: 960px) {
  .audit-split-panel {
    grid-template-columns: 1fr;
  }

  .audit-split-panel__sidebar {
    max-height: 280px;
    border-inline-end: none;
    border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  }
}
</style>
