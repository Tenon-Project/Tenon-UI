<script setup lang="ts">
import {computed} from 'vue'
import {renderAssistantMarkdown} from '@/components/agent/assistant-ui/markdown'
const props=defineProps<{text:string}>()
const html=computed(()=>renderAssistantMarkdown(props.text))
</script>
<template><div class="aui-md" v-html="html" /></template>
<style scoped>
.aui-md { min-width:0; overflow-wrap:anywhere; }
.aui-md :deep(p) {
  margin: 0.5rem 0;
}
.aui-md :deep(p:first-child) {
  margin-top: 0;
}
.aui-md :deep(p:last-child) {
  margin-bottom: 0;
}
.aui-md :deep(h1),
.aui-md :deep(h2),
.aui-md :deep(h3),
.aui-md :deep(h4),
.aui-md :deep(h5),
.aui-md :deep(h6) {
  font-weight: 600;
  margin: 1rem 0 0.5rem;
}
.aui-md :deep(h1) {
  font-size: 1.25rem;
}
.aui-md :deep(h2) {
  font-size: 1.125rem;
}
.aui-md :deep(ul),
.aui-md :deep(ol) {
  margin: 0.5rem 0;
  padding-left: 1.5rem;
}
.aui-md :deep(ul) {
  list-style: disc;
}
.aui-md :deep(ol) {
  list-style: decimal;
}
.aui-md :deep(li) {
  margin: 0.125rem 0;
}
.aui-md :deep(.contains-task-list) { padding-left:0; }
.aui-md :deep(.task-list-item) { list-style:none; }
.aui-md :deep(.task-list-item-checkbox) { width:13px; height:13px; margin:0 .5rem 0 0; vertical-align:-1px; appearance:auto; accent-color:var(--aui-primary); opacity:1; }
.aui-md :deep(.task-list-item > ul),.aui-md :deep(.task-list-item > ol) { padding-left:1.5rem; }
.aui-md :deep(code) {
  background: var(--aui-muted);
  border-radius: 0.25rem;
  padding: 0.125rem 0.375rem;
  font-size: 0.875em;
}
.aui-md :deep(pre) {
  max-width:100%;
  background: var(--aui-muted);
  border: 1px solid var(--aui-border);
  border-radius: 0.75rem;
  padding: 0.75rem 1rem;
  margin: 0.5rem 0;
  overflow-x: auto;
}
.aui-md :deep(pre code) {
  background: transparent;
  padding: 0;
  white-space:pre;
}
.aui-md :deep(a) {
  text-decoration: underline;
  text-underline-offset: 2px;
}
.aui-md :deep(blockquote) {
  border-left: 2px solid var(--aui-border);
  padding-left: 0.75rem;
  color: var(--aui-muted-foreground);
  margin: 0.5rem 0;
}
.aui-md :deep(.aui-md-table) { max-width:100%; overflow-x:auto; margin-block:.75rem; border:1px solid var(--aui-border); border-radius:10px; }
.aui-md :deep(table) { width:100%; border-collapse:collapse; font-size:.875em; }
.aui-md :deep(th),.aui-md :deep(td) { padding:8px 12px; border-bottom:1px solid var(--aui-border); text-align:start; vertical-align:top; }
.aui-md :deep(th) { background:var(--aui-muted); font-weight:500; }
.aui-md :deep(tr:last-child td) { border-bottom:0; }
.aui-md :deep(hr) { margin-block:1rem; border:0; border-top:1px solid var(--aui-border); }
.aui-md :deep(del),.aui-md :deep(s) { color:var(--aui-muted-foreground); }
</style>
