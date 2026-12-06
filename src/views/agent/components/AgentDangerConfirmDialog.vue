<script setup lang="ts">
import {nextTick,onBeforeUnmount,ref,watch} from 'vue'
const props=withDefaults(defineProps<{modelValue:boolean;title:string;text:string;loading?:boolean;confirmText?:string;cancelText?:string;maxWidth?:string | number}>(),{loading:false,confirmText:'删除',cancelText:'取消',maxWidth:520})
const emit=defineEmits<{'update:modelValue':[value:boolean];cancel:[];confirm:[]}>()
const dialog=ref<HTMLDialogElement>()
/** 取消确认时不丢弃已经提交中的操作。 */
function cancel():void {if(props.loading) return;emit('update:modelValue',false);emit('cancel')}
watch(()=>props.modelValue,async open=>{await nextTick();if(!dialog.value) return;if(open && !dialog.value.open) dialog.value.showModal();else if(!open && dialog.value.open) dialog.value.close()},{immediate:true})
onBeforeUnmount(()=>{if(dialog.value?.open) dialog.value.close()})
</script>
<template>
  <dialog ref="dialog" class="aui-settings-confirm" :aria-label="title" data-test="agent-danger-confirm-dialog" @cancel.prevent="cancel"><h3>{{ title }}</h3><p>{{ text }}</p><footer><button type="button" class="aui-settings-text-button" autofocus :disabled="loading" @click="cancel">{{ cancelText }}</button><button type="button" class="aui-settings-danger" :disabled="loading" @click="$emit('confirm')">{{ confirmText }}</button></footer></dialog>
</template>
