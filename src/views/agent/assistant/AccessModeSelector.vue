<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useTheme } from 'vuetify'
import { DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem } from 'reka-ui'
import type { AgentPermissionMode } from '@/views/agent/types/session'

defineProps<{ mode:AgentPermissionMode; disabled?:boolean }>()
const emit=defineEmits<{'update:mode':[mode:AgentPermissionMode]}>()
const {t}=useI18n()
const theme=useTheme()
const modes:AgentPermissionMode[]=['read_only','plan','accept_edits','full_access']
/** 只提交声明过的策略，实际切换以服务端响应为准。 */
function select(value:unknown):void {if(typeof value === 'string' && modes.includes(value as AgentPermissionMode)) emit('update:mode',value as AgentPermissionMode)}
</script>
<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger class="aui-access" :class="{'is-full':mode === 'full_access'}" :disabled="disabled" :aria-label="t('agent.assistantUi.accessTitle')+': '+t('agent.assistantUi.access_'+mode)" data-test="access-mode-trigger"><i class="mdi mdi-shield-check-outline" aria-hidden="true" /><span>{{ t('agent.assistantUi.access_'+mode) }}</span></DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent class="aui-portal aui-access__menu" :class="{'aui-dark':theme.current.value.dark}" side="top" align="start" :side-offset="12" data-test="access-mode-menu">
        <div class="aui-access__heading">{{ t('agent.assistantUi.accessTitle') }}</div>
        <DropdownMenuRadioGroup :model-value="mode" @update:model-value="select">
          <DropdownMenuRadioItem v-for="item in modes" :key="item" :value="item" :disabled="disabled" class="aui-access__option" :data-test="'access-mode-'+item"><div><strong>{{ t('agent.assistantUi.access_'+item) }}</strong><small>{{ t('agent.assistantUi.access_'+item+'_hint') }}</small></div><i v-if="item === mode" class="mdi mdi-check" aria-hidden="true" /></DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
<style scoped>
.aui-access { display:inline-flex; align-items:center; gap:5px; height:28px; padding:3px 6px; border-radius:999px; background:transparent; color:var(--aui-muted-foreground); font-size:12px; white-space:nowrap; }
.aui-access .mdi { font-size:14px; }
.aui-access.is-full { color:var(--aui-warning, rgb(var(--v-theme-warning, 249, 115, 22))); }
.aui-access:hover { background:var(--aui-muted); }
.aui-access:disabled { opacity:.45; }
:global(.aui-access__menu.aui-portal) { z-index:3700; width:min(320px,calc(100vw - 24px)); padding:6px; border:1px solid var(--aui-border); border-radius:16px; background:var(--aui-popover); box-shadow:0 12px 32px #0003; }
.aui-access__heading { padding:8px 10px 10px; color:var(--aui-muted-foreground); font-size:12px; }
.aui-access__option { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:9px 10px; border-radius:10px; outline:none; cursor:pointer; }
.aui-access__option[data-highlighted] { background:var(--aui-muted); }
.aui-access__option > div { display:flex; flex-direction:column; gap:3px; }
.aui-access__option strong { font-size:13px; font-weight:500; }
.aui-access__option small { color:var(--aui-muted-foreground); font-size:11px; line-height:1.5; }
.aui-access__option[data-state=checked][data-test=access-mode-full_access] strong { color:var(--aui-warning, rgb(var(--v-theme-warning, 249, 115, 22))); }
</style>
