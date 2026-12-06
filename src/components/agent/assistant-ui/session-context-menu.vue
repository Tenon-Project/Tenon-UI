<script setup lang="ts">
import {useTheme} from 'vuetify'
import {ContextMenuRoot,ContextMenuTrigger,ContextMenuPortal,ContextMenuContent} from 'reka-ui'
import SessionMenuItems from '@/components/agent/assistant-ui/session-menu-items.vue'
import type {SessionMenuRequest} from '@/views/agent/types/sessionActions'
defineProps<{id:string;pinned?:boolean;archived?:boolean;running?:boolean;disabled?:boolean}>()
const emit=defineEmits<{action:[request:SessionMenuRequest]}>()
const theme=useTheme()
</script>
<template>
  <ContextMenuRoot><ContextMenuTrigger as-child><slot /></ContextMenuTrigger><ContextMenuPortal><ContextMenuContent class="aui-portal aui-session-menu-content" :class="{'aui-dark':theme.current.value.dark}" :collision-padding="8"><SessionMenuItems :id="id" :pinned="pinned" :archived="archived" :running="running" :disabled="disabled" context @action="emit('action',$event)" /></ContextMenuContent></ContextMenuPortal></ContextMenuRoot>
</template>
