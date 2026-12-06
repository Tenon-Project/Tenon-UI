<script setup lang="ts">
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {ContextMenuItem,ContextMenuSeparator,DropdownMenuItem,DropdownMenuSeparator} from 'reka-ui'
import type {SessionMenuAction,SessionMenuRequest} from '@/views/agent/types/sessionActions'
const props=defineProps<{id:string;pinned?:boolean;archived?:boolean;running?:boolean;disabled?:boolean;context?:boolean}>()
const emit=defineEmits<{action:[request:SessionMenuRequest]}>()
const {t}=useI18n()
const persisted=computed(()=>/^[1-9]\d*$/.test(props.id))
const items=computed<Array<{action:SessionMenuAction;icon:string;disabled?:boolean}>>(()=>[
  {action:'rename',icon:'mdi-pencil-outline'},
  {action:props.pinned ? 'unpin':'pin',icon:'mdi-pin-outline'},
  {action:'copy-id',icon:'mdi-content-copy'},
  {action:'fork',icon:'mdi-source-fork',disabled:props.running},
  {action:'share',icon:'mdi-share-variant-outline'},
  {action:props.archived ? 'unarchive':'archive',icon:props.archived ? 'mdi-archive-arrow-up-outline':'mdi-archive-outline',disabled:props.running},
  {action:'delete',icon:'mdi-trash-can-outline',disabled:props.running},
])
</script>
<template>
  <template v-for="item in items" :key="item.action">
    <component :is="context ? ContextMenuSeparator:DropdownMenuSeparator" v-if="item.action==='fork' || item.action==='archive' || item.action==='unarchive'" class="aui-session-menu-separator" />
    <component :is="context ? ContextMenuItem:DropdownMenuItem" class="aui-session-menu-item" :class="{'is-destructive':item.action==='delete'}" :disabled="disabled || item.disabled || !persisted" @select="emit('action',{id,action:item.action})"><i class="mdi" :class="item.icon" aria-hidden="true" /><span>{{ t('agent.sessions.'+item.action) }}</span></component>
  </template>
</template>
<style>
.aui-session-menu-content { min-width:184px; padding:5px; border:1px solid var(--aui-border); border-radius:10px; background:var(--aui-popover); color:var(--aui-foreground); box-shadow:0 8px 30px #0003; z-index:3600; }
.aui-session-menu-item { display:flex; align-items:center; gap:10px; padding:7px 9px; border-radius:6px; font-size:13px; line-height:1.4; cursor:default; outline:none; user-select:none; }.aui-session-menu-item[data-highlighted] { background:var(--aui-accent); }.aui-session-menu-item[data-disabled] { opacity:.4; pointer-events:none; }.aui-session-menu-item.is-destructive { color:var(--aui-destructive); }.aui-session-menu-item i { width:16px; font-size:16px; }.aui-session-menu-separator { height:1px; background:var(--aui-border); margin:4px 3px; }
</style>
