<script setup lang="ts">
import { computed, ref } from 'vue'
import { ComposerPrimitiveInput, useAui, useAuiState } from '@assistant-ui/vue'
import { useI18n } from 'vue-i18n'
import { defaultDirectiveFormatter, type DirectiveFormatter } from '@assistant-ui/core'
import { clipboardFiles } from '@/components/agent/assistant-ui/clipboard'

defineOptions({inheritAttrs:false})
const props=withDefaults(defineProps<{formatter?:DirectiveFormatter}>(),{formatter:()=>defaultDirectiveFormatter})
const text=useAuiState((state)=>state.composer.isEditing ? state.composer.text : '')
const disabled=useAuiState((state)=>state.thread.isDisabled)
const aui=useAui()
const {t}=useI18n()
const pasteError=ref('')
const scroll=ref({left:0,top:0})
const segments=computed(()=>props.formatter.parse(text.value))

/** 高亮层跟随原生输入框滚动，输入法、选择、光标与撤销仍由原生控件负责。 */
function syncScroll(event:Event):void {
  if(event.target instanceof HTMLTextAreaElement) scroll.value={left:event.target.scrollLeft,top:event.target.scrollTop}
}
/** 粘贴图像与普通文件沿用官方附件入口，纯文字保留原生粘贴行为。 */
function paste(event:ClipboardEvent):void {
  if(event.defaultPrevented || disabled.value) return
  const files=clipboardFiles(event.clipboardData)
  if(!files.length) {
    if(Array.from(event.clipboardData?.types || []).includes('Files')) pasteError.value=t('agent.assistantUi.clipboardFileUnavailable')
    return
  }
  event.preventDefault()
  pasteError.value=''
  if(!aui.thread.getState().capabilities.attachments) {pasteError.value=t('agent.workspace.composer.attachmentUnavailable');return}
  for(const file of files) void aui.composer.addAttachment(file).catch(()=>{pasteError.value=t('agent.workspace.composer.attachmentUnavailable')})
}
</script>
<template>
  <div class="aui-rich-input" :class="{'is-disabled':disabled}">
    <div class="aui-rich-input__overlay" aria-hidden="true"><div :style="{transform:'translate('+-scroll.left+'px,'+-scroll.top+'px)'}"><template v-for="(segment,index) in segments" :key="index"><span v-if="segment.kind === 'mention'" class="aui-input-token">{{ formatter.serialize({id:segment.id,type:segment.type,label:segment.label}) }}</span><template v-else>{{ segment.text }}</template></template></div></div>
    <ComposerPrimitiveInput v-bind="$attrs" class="aui-rich-input__native" rows="1" @scroll="syncScroll" @paste="paste" />
  </div>
  <p v-if="pasteError" class="aui-rich-input__error" role="alert">{{ pasteError }}</p>
</template>
<style scoped>
.aui-rich-input { position:relative; width:100%; min-width:0; font-size:14px; line-height:22px; }
.aui-rich-input__native { position:relative; z-index:1; display:block; width:100%; min-height:42px; max-height:192px; margin:0; padding:2px 0 6px !important; resize:none !important; border:0; outline:none !important; background:transparent; color:transparent !important; caret-color:var(--aui-foreground); font:inherit !important; line-height:22px !important; white-space:pre-wrap; overflow-wrap:break-word; }
.aui-rich-input__native:focus-visible { outline:none !important; }
.aui-rich-input__native::placeholder { color:var(--aui-muted-foreground); opacity:.75; }
.aui-rich-input__native::selection { color:transparent; background:color-mix(in srgb,var(--aui-primary) 26%,transparent); }
.aui-rich-input__overlay { position:absolute; z-index:0; inset:0; overflow:hidden; pointer-events:none; color:var(--aui-foreground); }
.aui-rich-input__overlay > div { padding:2px 0 6px; white-space:pre-wrap; overflow-wrap:break-word; font:inherit; line-height:22px; }
.aui-input-token { color:var(--aui-primary); background:color-mix(in srgb,var(--aui-primary) 10%,transparent); border-radius:3px; box-shadow:0 0 0 1px color-mix(in srgb,var(--aui-primary) 16%,transparent); }
.aui-rich-input.is-disabled { opacity:.55; }
.aui-rich-input__error { color:var(--aui-destructive); font-size:12px; }
</style>
