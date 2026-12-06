<script setup lang="ts">
import {computed,inject,ref,type Ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useTheme} from 'vuetify'
import {DropdownMenuRoot,DropdownMenuTrigger,DropdownMenuPortal,DropdownMenuContent,DropdownMenuItem,DropdownMenuSub,DropdownMenuSubTrigger,DropdownMenuSubContent} from 'reka-ui'
import type {AgentModelOption} from '@/views/agent/types/api'

const props=defineProps<{options:AgentModelOption[];providerKey:string;modelName:string;disabled?:boolean;canManage?:boolean}>()
const emit=defineEmits<{select:[model:AgentModelOption | null];manage:[]}>()
const {t}=useI18n()
const theme=useTheme()
const open=ref(false)
const portal=inject<Ref<HTMLElement | undefined>>('agent-settings-portal',ref(undefined))
const selected=computed(()=>props.options.find(item=>item.provider_key===props.providerKey && item.model_name===props.modelName))
const providers=computed(()=>[...new Map(props.options.map(item=>[item.provider_key,{key:item.provider_key,name:item.provider_display_name || item.provider_key}])).values()])
/** 从现有模型选项提交选择，空值表示继承父模型。 */
function select(model:AgentModelOption | null):void {if(props.disabled) return;emit('select',model);open.value=false}
</script>
<template>
  <DropdownMenuRoot v-model:open="open">
    <DropdownMenuTrigger class="aui-settings-select-button" :disabled="disabled" :aria-label="t('agent.settings.model')"><span>{{ selected?.display_name || (providerKey ? modelName : t('agent.settings.inheritModel')) }}</span><i class="mdi mdi-chevron-down" aria-hidden="true" /></DropdownMenuTrigger>
    <DropdownMenuPortal :to="portal">
      <DropdownMenuContent side="bottom" align="start" :side-offset="6" :collision-padding="12" class="aui-portal aui-settings-model-menu" :class="{'aui-dark':theme.current.value.dark}">
        <DropdownMenuSub v-for="provider in providers" :key="provider.key">
          <DropdownMenuSubTrigger class="aui-settings-menu-item"><span>{{ provider.name }}</span><small>API</small><i class="mdi mdi-chevron-right" aria-hidden="true" /></DropdownMenuSubTrigger>
          <DropdownMenuPortal :to="portal">
            <DropdownMenuSubContent :side-offset="5" :collision-padding="12" class="aui-portal aui-settings-model-menu aui-settings-model-menu--models" :class="{'aui-dark':theme.current.value.dark}">
              <DropdownMenuItem v-for="model in options.filter(item=>item.provider_key===provider.key)" :key="model.selection_key || model.model_name" class="aui-settings-menu-item" @select="select(model)"><span>{{ model.display_name }}</span><small v-if="model.input_types?.includes('image')">{{ t('agent.config.providers.badgeVisual') }}</small><i v-if="selected===model" class="mdi mdi-check" aria-hidden="true" /></DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
        <hr>
        <DropdownMenuItem class="aui-settings-menu-item" @select="select(null)"><span>{{ t('agent.settings.inheritModel') }}</span><i v-if="!providerKey" class="mdi mdi-check" aria-hidden="true" /></DropdownMenuItem>
        <DropdownMenuItem v-if="canManage" class="aui-settings-menu-item" @select="emit('manage')">{{ t('agent.settings.manageModels') }}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
<style scoped>
.aui-settings-select-button { display:flex; align-items:center; gap:8px; min-height:34px; padding:6px 10px; max-width:100%; border:1px solid var(--aui-border); border-radius:7px; background:var(--aui-muted); font:inherit; }
.aui-settings-select-button span { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
:global(.aui-settings-model-menu.aui-portal) { z-index:3700; min-width:220px; max-width:min(340px,calc(100dvw - 24px)); padding:5px; border:1px solid var(--aui-border); border-radius:10px; background:var(--aui-popover); box-shadow:0 8px 28px #0003; }
:global(.aui-settings-model-menu--models.aui-portal) { max-height:min(360px,58dvh); overflow:auto; }
.aui-settings-menu-item { display:flex; align-items:center; gap:7px; min-height:34px; padding:7px 9px; border-radius:5px; font-size:13px; outline:none; cursor:default; }
.aui-settings-menu-item[data-highlighted] { background:var(--aui-muted); }.aui-settings-menu-item span { flex:1;min-width:0; }.aui-settings-menu-item small { padding:1px 4px; border-radius:4px; background:var(--aui-muted); color:var(--aui-muted-foreground); font-size:10px; }
hr { margin-block:5px; border:0; border-top:1px solid var(--aui-border); }
</style>
