<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useTheme } from 'vuetify'
import { AuiIf, ComposerPrimitiveAddAttachment, useAuiState } from '@assistant-ui/vue'
import { DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuPortal, DropdownMenuItem } from 'reka-ui'
import { useComposerTriggerController } from '@/components/agent/assistant-ui/primitives'

const {t}=useI18n()
const theme=useTheme()
const controller=useComposerTriggerController()
const disabled=useAuiState((state)=>state.thread.isDisabled)
</script>
<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger class="aui-composer-more" :disabled="disabled" :aria-label="t('agent.assistantUi.composerMore')" data-test="composer-more"><i class="mdi mdi-plus" aria-hidden="true" /></DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent class="aui-portal aui-composer-more__menu" :class="{'aui-dark':theme.current.value.dark}" side="top" align="start" :side-offset="12">
        <AuiIf :condition="(state)=>state.thread.capabilities.attachments"><DropdownMenuItem as-child><ComposerPrimitiveAddAttachment class="aui-composer-more__item"><i class="mdi mdi-paperclip" aria-hidden="true" />{{ t('agent.assistantUi.addFiles') }}</ComposerPrimitiveAddAttachment></DropdownMenuItem></AuiIf>
        <DropdownMenuItem class="aui-composer-more__item" @select="controller.open('@')"><i class="mdi mdi-at" aria-hidden="true" />{{ t('agent.assistantUi.mentionTools') }}</DropdownMenuItem>
        <DropdownMenuItem class="aui-composer-more__item" @select="controller.open('/')"><i class="mdi mdi-slash-forward" aria-hidden="true" />{{ t('agent.assistantUi.slashCommands') }}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
<style scoped>
.aui-composer-more { display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; width:28px; height:28px; padding:0; border-radius:7px; background:transparent; color:var(--aui-muted-foreground); font-size:18px !important; }
.aui-composer-more:hover { background:var(--aui-muted); color:var(--aui-foreground); }
.aui-composer-more:disabled { opacity:.4; }
:global(.aui-composer-more__menu.aui-portal) { z-index:3700; min-width:210px; padding:5px; border:1px solid var(--aui-border); border-radius:12px; background:var(--aui-popover); box-shadow:0 8px 24px #0003; }
.aui-composer-more__item { display:flex; align-items:center; gap:9px; width:100%; padding:8px 10px; border-radius:7px; background:transparent; color:var(--aui-foreground); font-size:13px; outline:none; cursor:pointer; }
.aui-composer-more__item[data-highlighted] { background:var(--aui-muted); }
.aui-composer-more__item .mdi { font-size:15px; color:var(--aui-muted-foreground); }
</style>
