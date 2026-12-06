<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTheme } from 'vuetify'
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent } from 'reka-ui'
import type { AgentContextStatus, AgentContextBreakdownItem } from '@/views/agent/types/session'

const props=defineProps<{status:AgentContextStatus | null;canCompact?:boolean;compacting?:boolean}>()
defineEmits<{compact:[]}>()
const {t,locale}=useI18n()
const theme=useTheme()
const open=ref(false)
const pinned=ref(false)
const keyboardOpen=ref(false)
let closeTimer:ReturnType<typeof setTimeout> | undefined
const hasUsage=computed(()=>typeof props.status?.usage_ratio === 'number' && Number.isFinite(props.status.usage_ratio) || typeof props.status?.current_tokens === 'number' && Number.isFinite(props.status.current_tokens) && typeof props.status.window_tokens === 'number' && props.status.window_tokens>0)
const ratio=computed(()=>{
  const value=props.status?.usage_ratio ?? ((props.status?.current_tokens || 0)/Math.max(1,props.status?.window_tokens || 0))
  return Number.isFinite(value) ? Math.max(0,Math.min(1,value)) : 0
})
const labels:Record<string,string>={messages:'messages',system_tools:'systemTools',tools:'systemTools',system_prompt:'systemPrompt',skills:'skills',other:'other'}
const rows=computed(()=>{
  const status=props.status
  const total=Number(status?.current_tokens || 0)
  const source:AgentContextBreakdownItem[]=Array.isArray(status?.breakdown) ? status.breakdown : status?.breakdown ? Object.entries(status.breakdown).map(([key,value])=>typeof value === 'number' ? {key,tokens:value} : {...value,key}) : []
  const fallback:[string,number | undefined][]=[['messages',status?.messages_tokens],['system_tools',status?.system_tools_tokens],['system_prompt',status?.system_prompt_tokens],['skills',status?.skills_tokens],['other',status?.other_tokens]]
  if(!source.length) for(const [key,tokens] of fallback) if(typeof tokens === 'number' && tokens>0) source.push({key,tokens})
  return source.slice(0,7).map((item,index)=>({key:item.key || String(index),label:item.label || (item.key && labels[item.key] ? t('agent.workspace.capacity.'+labels[item.key]) : item.key || ''),ratio:Math.max(0,Math.min(1,item.ratio ?? (item.percent !== undefined ? item.percent/100 : (item.tokens || 0)/Math.max(total,1))))})).sort((left,right)=>right.ratio-left.ratio)
})
const cacheRatio=computed(()=>typeof props.status?.cache_hit_ratio === 'number' && Number.isFinite(props.status.cache_hit_ratio) ? Math.max(0,Math.min(1,props.status.cache_hit_ratio)) : null)
/** 在中文中按万显示，其它语言使用标准紧凑计数。 */
function count(value:number | undefined):string {
  if(value === undefined || !Number.isFinite(value)) return '—'
  if(locale.value.startsWith('zh') && value>=10000) return t('agent.workspace.capacity.tenThousand',{value:Number((value/10000).toFixed(1))})
  return new Intl.NumberFormat(locale.value,{notation:'compact',maximumFractionDigits:1}).format(value)
}
/** 鼠标可从触发器移到面板，不会立即关闭。 */
function enter():void {clearTimeout(closeTimer);open.value=true}
/** 延迟收起非模态信息面板。 */
function leave():void {if(!pinned.value) closeTimer=setTimeout(()=>{open.value=false},180)}
/** 点击固定面板，再次点击关闭，避免悬停打开与默认切换相互抵消。 */
function pin(event:MouseEvent):void {
  event.preventDefault()
  event.stopImmediatePropagation()
  clearTimeout(closeTimer)
  keyboardOpen.value=event.detail === 0
  pinned.value=!pinned.value
  open.value=pinned.value
}
/** 键盘打开可操作面板时交给弹层管理焦点，悬停只展示信息。 */
function focusPanel(event:Event):void {if(!keyboardOpen.value || !props.canCompact) event.preventDefault()}
watch(open,(value)=>{if(!value) pinned.value=false})
onBeforeUnmount(()=>clearTimeout(closeTimer))
</script>
<template>
  <PopoverRoot v-if="status && hasUsage" v-model:open="open">
    <PopoverTrigger class="aui-context-usage" :aria-label="t('agent.workspace.capacity.open')" data-test="context-capacity-trigger" @pointerenter="enter" @pointerleave="leave" @click.capture="pin"><span :style="{background:'conic-gradient(currentColor '+ratio*100+'%, var(--aui-border) 0)'}" /></PopoverTrigger>
    <PopoverPortal>
      <PopoverContent class="aui-portal aui-context-usage__panel" :class="{'aui-dark':theme.current.value.dark}" side="top" align="end" :side-offset="12" :collision-padding="12" data-test="context-capacity-popover" @pointerenter="enter" @pointerleave="leave" @open-auto-focus="focusPanel">
        <header class="aui-context-usage__header"><strong>{{ t('agent.workspace.capacity.title') }}</strong><span>{{ count(status.current_tokens) }}/{{ count(status.window_tokens) }}（{{ (ratio*100).toFixed(1) }}%）</span></header>
        <div class="aui-context-usage__bar"><span :style="{width:ratio*100+'%'}" /></div>
        <dl class="aui-context-usage__list"><div v-for="(item,index) in rows" :key="item.key"><dt><i :style="{opacity:Math.max(.35,1-index*.15)}" />{{ item.label }}</dt><dd>{{ (item.ratio*100).toFixed(1) }}%</dd></div></dl>
        <footer v-if="cacheRatio !== null" class="aui-context-usage__footer"><span>{{ t('agent.assistantUi.cacheHitRatio') }}</span><strong>{{ (cacheRatio*100).toFixed(1) }}%</strong></footer>
        <button v-if="canCompact" type="button" class="aui-text-button" :disabled="compacting" @click="$emit('compact')">{{ t('agent.workspace.capacity.compactNow') }}</button>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
<style scoped>
.aui-context-usage { display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; width:26px; height:28px; padding:0; border-radius:7px; background:transparent; color:var(--aui-muted-foreground); }
.aui-context-usage:hover { background:var(--aui-muted); }
.aui-context-usage > span { display:block; width:14px; height:14px; border-radius:50%; mask:radial-gradient(circle,transparent 4px,#000 4.5px); }
:global(.aui-context-usage__panel.aui-portal) { z-index:3700; width:min(320px,calc(100vw - 24px)); padding:14px 12px; border:1px solid var(--aui-border); border-radius:12px; background:var(--aui-popover); color:var(--aui-foreground); box-shadow:0 10px 24px #0004; }
.aui-context-usage__header,.aui-context-usage__footer { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.aui-context-usage__header strong { font-size:13px; font-weight:600; }
.aui-context-usage__header span,.aui-context-usage__footer { color:var(--aui-muted-foreground); font-size:11px; }
.aui-context-usage__bar { height:7px; margin-block:14px; overflow:hidden; border-radius:99px; background:var(--aui-border); }
.aui-context-usage__bar > span { display:block; height:100%; border-radius:inherit; background:var(--aui-primary); }
.aui-context-usage__list { margin:0; }
.aui-context-usage__list > div { display:flex; justify-content:space-between; gap:10px; padding-block:4px; font-size:12px; }
.aui-context-usage__list dt { display:flex; align-items:center; gap:8px; color:var(--aui-muted-foreground); }
.aui-context-usage__list dt i { width:8px; height:8px; border-radius:50%; background:var(--aui-primary); }
.aui-context-usage__list dd { margin:0; font-variant-numeric:tabular-nums; font-weight:500; }
.aui-context-usage__footer { margin-top:12px; padding-top:12px; border-top:1px solid var(--aui-border); }
.aui-context-usage__footer strong { color:var(--aui-foreground); }
</style>
