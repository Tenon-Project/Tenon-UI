<script setup lang="ts">
import {ref,onMounted,onBeforeUnmount} from 'vue'
import {Terminal} from '@xterm/xterm'
import {FitAddon} from 'xterm-addon-fit'
import '@xterm/xterm/css/xterm.css'
import {TerminalAuditStream} from '@/shared/realtime/terminalAuditStream'
const props=defineProps<{nodeUuid:string;sessionUuid:string}>()
const emit=defineEmits<{revoked:[];ended:[]}>()
const mount=ref<HTMLElement|null>(null)
const status=ref('连接中')
const contentVisible=ref(false)
let terminal:Terminal|null=null
let stream:TerminalAuditStream|null=null
let fit:FitAddon|null=null
let observer:ResizeObserver|null=null
let offset=0
let ended=false
let revoked=false
function clearTerminal(){terminal?.reset();terminal?.clear();offset=0}
function visibility(){
  if(document.hidden || revoked){contentVisible.value=false;stream?.stop()}
  else if(!ended){contentVisible.value=false;stream?.start()}
}
onMounted(()=>{
  terminal=new Terminal({disableStdin:true,scrollback:5000,cursorBlink:false,convertEol:false,fontSize:13})
  terminal.parser.registerOscHandler(52,()=>true)
  fit=new FitAddon();terminal.loadAddon(fit)
  if(!mount.value)return
  terminal.open(mount.value);fit.fit()
  observer=new ResizeObserver(()=>{if(mount.value?.clientWidth)fit?.fit()});observer.observe(mount.value)
  stream=new TerminalAuditStream(()=>({mode:'session',node_uuid:props.nodeUuid,session_uuid:props.sessionUuid,offset}),
    (event,data)=>{
      if(event==='revoked'){revoked=true;contentVisible.value=false;clearTerminal();status.value='权限已撤销';emit('revoked');return}
      if(event==='reauthorizing'){contentVisible.value=false;clearTerminal();status.value='重新验证中';return}
      if(event==='disconnected'){contentVisible.value=false;status.value='重新连接中';return}
      if(event==='reset'){clearTerminal();return}
      if(event==='unavailable'){status.value='录像暂不可用';return}
      if(event==='closed'){ended=true;status.value='已结束';emit('ended');return}
      if(event==='ready') {contentVisible.value=true;status.value='实时记录';requestAnimationFrame(()=>fit?.fit());return}
      if(event!=='cast')return
      const next=data.next_offset
      if(typeof next!=='number' || !Number.isSafeInteger(next) || next<=offset || data.offset!==offset || typeof data.lines!=='string'){
        stream?.stop();status.value='记录位置异常';clearTerminal();return
      }
      const outputs:string[]=[]
      try{
        for(const line of data.lines.split('\n')){
          if(!line)continue
          const record=JSON.parse(line)
          if(Array.isArray(record) && record[1]==='o' && typeof record[2]==='string')outputs.push(record[2])
        }
      }catch{stream?.stop();status.value='记录格式异常';clearTerminal();return}
      offset=next
      if(outputs.length)terminal?.write(outputs.join(''))
      status.value=data.status==='closed'?'已结束':'实时记录'
    },()=>{contentVisible.value=false;status.value='连接中断'})
  document.addEventListener('visibilitychange',visibility)
  visibility()
})
onBeforeUnmount(()=>{
  document.removeEventListener('visibilitychange',visibility)
  stream?.stop();observer?.disconnect();terminal?.dispose();terminal=null
})
</script>
<template>
  <div class="terminal-audit-live" data-testid="terminal-audit-live">
    <div class="text-caption text-medium-emphasis pa-2" aria-live="polite">{{ status }}</div>
    <div ref="mount" class="terminal-audit-live__screen" :style="{visibility:contentVisible ? 'visible' : 'hidden'}" />
  </div>
</template>
<style scoped>
.terminal-audit-live { width:100%; min-width:0; }
.terminal-audit-live__screen { width:100%; height:400px; background:#000; padding:8px; overflow:hidden; }
</style>
