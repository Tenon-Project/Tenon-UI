<script setup lang="ts">
import {useAuiState} from '@assistant-ui/vue'
import MarkdownContent from '@/components/agent/assistant-ui/markdown-content.vue'
const text=useAuiState(state=>state.part.type==='text' || state.part.type==='reasoning' ? state.part.text:'')
</script>
<template><MarkdownContent :text="text" /></template>

