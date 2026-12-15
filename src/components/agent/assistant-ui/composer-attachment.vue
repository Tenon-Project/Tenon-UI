<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { AttachmentPrimitiveName, AttachmentPrimitiveRemove, useAui, useAuiState } from '@assistant-ui/vue'

const file=useAuiState((state)=>state.attachment.file)
const name=useAuiState((state)=>state.attachment.name)
const status=useAuiState((state)=>state.attachment.status)
const disabled=useAuiState((state)=>state.thread.isDisabled)
const aui=useAui()
const image=ref('')
const retrying=ref(false)
const retryError=ref('')
const {t}=useI18n()
const fileIcon=computed(()=>/\.pdf$/i.test(name.value) ? 'mdi-file-pdf-box' : /\.(zip|7z|tar|tgz|gz)$/i.test(name.value) ? 'mdi-folder-zip-outline' : 'mdi-file-document-outline')
const progress=computed(()=>status.value.type === 'running' ? Math.max(0,Math.min(100,Math.round(status.value.progress*100))) : 100)
const error=computed(()=>retryError.value || (status.value.type === 'incomplete' ? status.value.message || t('agent.assistantUi.attachmentFailed') : ''))
const statusLabel=computed(()=>status.value.type === 'incomplete' ? t('agent.assistantUi.attachmentFailed') : status.value.type === 'running' ? t(progress.value >= 95 ? 'agent.assistantUi.attachmentVerifying' : 'agent.assistantUi.attachmentUploading',{progress:progress.value}) : t('agent.assistantUi.attachmentReady'))
watch(file,(value)=>{
  if(image.value) URL.revokeObjectURL(image.value)
  image.value=value && /^image\/(png|jpeg|webp|gif|avif|bmp)$/.test(value.type) ? URL.createObjectURL(value) : ''
},{immediate:true})
onBeforeUnmount(()=>{if(image.value) URL.revokeObjectURL(image.value)})
/** 仅重试当前失败文件，其它附件与输入文字保持原样。 */
async function retry():Promise<void> {
  const value=file.value
  if(!value || retrying.value || disabled.value) return
  retrying.value=true
  retryError.value=''
  try {await aui.attachment.remove();await aui.composer.addAttachment(value)}
  catch {retryError.value=t('agent.assistantUi.attachmentFailed')}
  finally {retrying.value=false}
}
</script>
<template>
  <div class="aui-composer-attachment" :class="{'is-image':image,'is-error':error}" data-test="composer-attachment" :title="name">
    <div class="aui-composer-attachment__preview">
      <img v-if="image" :src="image" :alt="name" />
      <div v-else class="aui-composer-attachment__file"><i class="mdi" :class="fileIcon" aria-hidden="true" /></div>
      <div v-if="!image" class="aui-composer-attachment__caption"><i class="mdi" :class="fileIcon" aria-hidden="true" /><span><AttachmentPrimitiveName /></span></div>
      <AttachmentPrimitiveRemove class="aui-composer-attachment__remove" :disabled="disabled" :aria-label="t('agent.assistantUi.removeAttachmentNamed',{name})"><i class="mdi mdi-close" aria-hidden="true" /></AttachmentPrimitiveRemove>
      <div v-if="status.type === 'running'" class="aui-composer-attachment__progress" role="progressbar" :aria-label="t('agent.assistantUi.attachmentUploadProgress',{name})" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100"><span :style="{width:progress+'%'}" /></div>
      <div v-if="status.type === 'running' || error" class="aui-composer-attachment__status" role="status"><span>{{ statusLabel }}</span><button v-if="error" type="button" class="aui-text-button" :disabled="disabled || retrying" :aria-label="t('agent.workspace.composer.retryUpload')" @click="retry">{{ t('agent.assistantUi.retryLoad') }}</button></div>
    </div>
    <p v-if="error" class="aui-composer-attachment__error" role="alert">{{ error }}</p>
  </div>
</template>
<style scoped>
.aui-composer-attachment { display:flex; flex-direction:column; flex-shrink:0; width:160px; min-width:0; }
.aui-composer-attachment.is-image { width:122px; }
.aui-composer-attachment__preview { position:relative; display:flex; height:122px; border:1px solid var(--aui-border); border-radius:7px; background:var(--aui-background); }
.aui-composer-attachment img { display:block; width:100%; height:100%; border-radius:inherit; object-fit:cover; }
.aui-composer-attachment__file { display:flex; align-items:center; justify-content:center; width:100%; min-width:0; padding:8px 8px 30px; overflow:hidden; color:var(--aui-muted-foreground); font-size:48px; }
.aui-composer-attachment__caption { position:absolute; inset:auto 0 0; display:flex; align-items:center; gap:6px; min-width:0; height:30px; padding:5px 8px; border-radius:0 0 7px 7px; background:var(--aui-muted); font-size:12px; }
.aui-composer-attachment__caption > span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.aui-composer-attachment__remove { position:absolute; z-index:2; top:-5px; right:-5px; display:flex; align-items:center; justify-content:center; width:19px; height:19px; padding:0; border:1px solid var(--aui-border); border-radius:50%; background:var(--aui-background); color:var(--aui-foreground); box-shadow:0 1px 3px #0002; font-size:12px !important; opacity:0; }
.aui-composer-attachment:hover .aui-composer-attachment__remove,.aui-composer-attachment:focus-within .aui-composer-attachment__remove,.aui-composer-attachment.is-error .aui-composer-attachment__remove { opacity:1; }
.aui-composer-attachment.is-error .aui-composer-attachment__preview { border-color:var(--aui-destructive); }
.aui-composer-attachment__progress { position:absolute; inset:auto 0 0; height:3px; overflow:hidden; border-radius:0 0 7px 7px; background:var(--aui-border); }
.aui-composer-attachment__progress > span { display:block; height:100%; background:var(--aui-ring); transform-origin:left center; transition:transform var(--tenon-motion-duration-micro, 110ms) linear; }
.aui-composer-attachment__status { position:absolute; inset:7px 7px auto; display:flex; align-items:center; justify-content:space-between; gap:6px; padding:3px 6px; border:1px solid var(--aui-border); border-radius:5px; background:var(--aui-background); color:var(--aui-muted-foreground); font-size:10px; }
.aui-composer-attachment__status .aui-text-button { padding:0; font-size:11px; }
.aui-composer-attachment__error { padding-top:3px; color:var(--aui-destructive); font-size:11px; line-height:1.5; overflow-wrap:anywhere; }
@media(hover:none) { .aui-composer-attachment__remove { opacity:1; } }
</style>
