<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import {
  ComposerPrimitiveTriggerPopover,
  ComposerPrimitiveTriggerPopoverDirective,
  ComposerPrimitiveTriggerPopoverAction,
  ComposerPrimitiveTriggerPopoverBack,
  ComposerPrimitiveTriggerPopoverCategories,
  ComposerPrimitiveTriggerPopoverCategoryItem,
  ComposerPrimitiveTriggerPopoverItems,
  ComposerPrimitiveTriggerPopoverItem,
  type TriggerAdapter,
  type DirectiveFormatter,
  type TriggerItem,
} from '@/components/agent/assistant-ui/primitives'

withDefaults(defineProps<{ char:string; adapter:TriggerAdapter; formatter?:DirectiveFormatter; action?:boolean; removeOnExecute?:boolean; isLoading?:boolean;loadError?:boolean }>(),{action:false,removeOnExecute:false,isLoading:false,loadError:false})
defineEmits<{execute:[item:TriggerItem];inserted:[item:TriggerItem];retry:[]}>()
const { t }=useI18n()
</script>
<template>
  <ComposerPrimitiveTriggerPopover v-slot="{state}" :char="char" :adapter="adapter" :is-loading="isLoading" class="aui-completion" :aria-label="t(char === '/' ? 'agent.assistantUi.commands' : 'agent.assistantUi.tools')" data-test="composer-trigger-popover">
    <ComposerPrimitiveTriggerPopoverAction v-if="action" :formatter="formatter" :remove-on-execute="removeOnExecute" @execute="$emit('execute',$event)" />
    <ComposerPrimitiveTriggerPopoverDirective v-else :formatter="formatter" @inserted="$emit('inserted',$event)" />
    <ComposerPrimitiveTriggerPopoverBack class="aui-completion__back"><i class="mdi mdi-chevron-left" aria-hidden="true" />{{ t('agent.assistantUi.back') }}</ComposerPrimitiveTriggerPopoverBack>
    <p v-if="loadError" role="alert" class="aui-completion__empty">{{ t('agent.assistantUi.workflowFailed') }} <button type="button" class="aui-text-button" @pointerdown.prevent @click="$emit('retry')">{{ t('agent.assistantUi.retryLoad') }}</button></p>
    <ComposerPrimitiveTriggerPopoverCategories v-slot="{categories}">
      <ComposerPrimitiveTriggerPopoverCategoryItem v-for="(category,index) in categories" :key="category.id" :category-id="category.id" :index="Number(index)" class="aui-completion__category">{{ category.label }}<i class="mdi mdi-chevron-right" aria-hidden="true" /></ComposerPrimitiveTriggerPopoverCategoryItem>
    </ComposerPrimitiveTriggerPopoverCategories>
    <ComposerPrimitiveTriggerPopoverItems v-slot="{items}">
      <ComposerPrimitiveTriggerPopoverItem v-for="(item,index) in items" :key="item.type+':'+item.id" :item="item" :index="Number(index)" class="aui-completion__item"><span>{{ item.label }}</span><small v-if="item.description">{{ item.description }}</small></ComposerPrimitiveTriggerPopoverItem>
      <div v-if="!items.length && !state.categories.length" role="status" class="aui-completion__empty">{{ t(isLoading ? 'agent.assistantUi.loading' : 'agent.assistantUi.noItems') }}</div>
    </ComposerPrimitiveTriggerPopoverItems>
  </ComposerPrimitiveTriggerPopover>
</template>
<style scoped>
.aui-completion { position:absolute; z-index:4; inset-inline-start:0; bottom:calc(100% + 8px); width:min(320px,100%); max-height:min(320px,45dvh); overflow:auto; padding:4px; border:1px solid var(--aui-border); border-radius:12px; background:var(--aui-popover); color:var(--aui-foreground); box-shadow:0 8px 24px #0002; }
.aui-completion__item,.aui-completion__category { display:flex; width:100%; padding:8px 10px; border-radius:8px; background:transparent; text-align:start; outline:none; }
.aui-completion__item { flex-direction:column; gap:2px; font-size:13px; }
.aui-completion__item small { overflow:hidden; color:var(--aui-muted-foreground); font-size:11px; line-height:1.5; text-overflow:ellipsis; white-space:nowrap; max-width:100%; }
.aui-completion__category { align-items:center; justify-content:space-between; font-size:13px; }
.aui-completion [data-highlighted] { background:var(--aui-muted); }
.aui-completion__back { display:flex; width:100%; gap:6px; align-items:center; padding:8px 10px; border-bottom:1px solid var(--aui-border); background:transparent; color:var(--aui-muted-foreground); font-size:12px; }
.aui-completion__empty { padding:12px 10px; font-size:12px; color:var(--aui-muted-foreground); }
</style>
