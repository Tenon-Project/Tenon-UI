<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
import {
  AttachmentPrimitiveName,
  AttachmentPrimitiveRemove,
  AttachmentPrimitiveThumb,
  AuiIf,
  ComposerPrimitiveAddAttachment,
  ComposerPrimitiveAttachmentDropzone,
  ComposerPrimitiveAttachments,
  ComposerPrimitiveCancel,
  ComposerPrimitiveInput,
  ComposerPrimitiveSend,
  SuggestionPrimitiveDescription,
  SuggestionPrimitiveTitle,
  SuggestionPrimitiveTrigger,
  ThreadPrimitiveMessages,
  ThreadPrimitiveScrollToBottom,
  ThreadPrimitiveSuggestions,
  ThreadPrimitiveViewport,
} from "@assistant-ui/vue";
import type {} from "@assistant-ui/core/store";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  PaperclipIcon,
  SquareIcon,
  XIcon,
} from "@/components/agent/assistant-ui/icons";
import Message from "@/components/agent/assistant-ui/message.vue";
import SelectionToolbar from "@/components/agent/assistant-ui/selection-toolbar.vue";
import { useI18n } from 'vue-i18n';
import { ComposerPrimitiveRoot, ComposerPrimitiveTriggerPopoverRoot, ComposerPrimitiveQuote, ComposerPrimitiveRemoveQuote, ComposerPrimitiveDictate, ComposerPrimitiveStopDictation } from '@/components/agent/assistant-ui/primitives';
import ComposerCapabilities from '@/views/agent/assistant/ComposerCapabilities.vue';
import ComposerToolsMenu from '@/components/agent/assistant-ui/composer-tools-menu.vue';
import ComposerAttachment from '@/components/agent/assistant-ui/composer-attachment.vue';
import ComposerInput from '@/components/agent/assistant-ui/composer-input.vue';
import type { DirectiveFormatter } from '@assistant-ui/core';
import { computed, ref, watch, nextTick, type ComponentPublicInstance } from 'vue';
import { useAuiState } from '@assistant-ui/vue';
import VirtualMessages from '@/components/agent/assistant-ui/virtual-messages.vue';
const { t } = useI18n();
import type {AgentHistoryState} from '@/views/agent/types/session';
const props=defineProps<{ mode?: 'build' | 'plan'; formatter?:DirectiveFormatter;history?:AgentHistoryState;readonly?:boolean }>();
const emit=defineEmits<{'load-earlier':[]}>();
const virtualMessages=ref<InstanceType<typeof VirtualMessages>>();
watch(()=>props.history?.loading,async(loading,previous)=>{
  if(loading || !previous) return;
  const anchor=virtualMessages.value?.captureAnchor();
  if(!anchor) return;
  await nextTick();
  requestAnimationFrame(()=>requestAnimationFrame(()=>void virtualMessages.value?.restoreAnchor(anchor)));
});
const viewport=ref<ComponentPublicInstance>();
const scrollElement=computed(()=>viewport.value?.$el instanceof HTMLElement ? viewport.value.$el : null);
const threadId=useAuiState((state)=>state.threads.mainThreadId);
</script>

<template>
  <div class="aui:bg-background aui:flex aui:h-full aui:min-h-0">
          <div class="aui:flex aui:min-h-0 aui:min-w-0 aui:flex-1 aui:flex-col">
        <!-- 选区工具条：Root 包裹消息视口，框选文本后浮现
             「添加到对话 / 在侧边聊天中提问」。 -->
        <SelectionToolbar>
          <ThreadPrimitiveViewport
        ref="viewport"
        :auto-scroll="false"
        :scroll-to-bottom-on-initialize="false"
        :scroll-to-bottom-on-run-start="false"
        :scroll-to-bottom-on-thread-switch="false"
        class="aui:relative aui:flex aui:min-h-0 aui:flex-1 aui:flex-col aui:overflow-x-hidden aui:overflow-y-auto"
      >
        <div class="aui:mx-auto aui:flex aui:w-full aui:max-w-2xl aui:flex-1 aui:flex-col aui:px-4 aui:pt-12">
          <AuiIf :condition="(s) => s.thread.messages.length === 0">
            <div
              class="aui:flex aui:flex-1 aui:flex-col aui:items-center aui:justify-center aui:gap-6 aui:pb-24"
            >
              <StateIllustration name="ai-chat" :width="172" />
              <h1 class="aui:text-2xl aui:font-semibold">{{ t('agent.assistantUi.greeting') }}</h1>
              <slot name="empty-action" />
              <div
                class="aui:flex aui:flex-wrap aui:items-center aui:justify-center aui:gap-2 aui:px-4"
              >
                <ThreadPrimitiveSuggestions>
                  <SuggestionPrimitiveTrigger
                    class="aui:text-foreground aui:hover:bg-muted aui:border-border/60 aui:flex aui:h-auto aui:flex-col aui:items-start aui:gap-0.5 aui:rounded-2xl aui:border aui:px-3.5 aui:py-2 aui:text-sm aui:transition-colors"
                  >
                    <span class="aui:font-medium"
                      ><SuggestionPrimitiveTitle
                    /></span>
                    <span class="aui:text-muted-foreground aui:text-xs">
                      <SuggestionPrimitiveDescription />
                    </span>
                  </SuggestionPrimitiveTrigger>
                </ThreadPrimitiveSuggestions>
              </div>
            </div>
          </AuiIf>
          <div v-if="history?.hasMore || history?.failed" class="aui-history-control">
            <p v-if="history.failed" role="alert">{{ t('agent.assistantUi.historyFailed') }}</p>
            <button type="button" class="aui-history-button" :disabled="history.loading" @click="emit('load-earlier')">{{ t(history.loading ? 'agent.assistantUi.loading' : history.failed ? 'agent.assistantUi.retryLoad' : 'agent.assistantUi.loadEarlier') }}</button>
          </div>
          <VirtualMessages ref="virtualMessages" :key="threadId" :scroll-element="scrollElement" />
          <ThreadPrimitiveScrollToBottom
            class="aui:border-border/60 aui:bg-background aui:sticky aui:bottom-2 aui:z-10 aui:mx-auto aui:rounded-full aui:border aui:p-2 aui:shadow-sm aui:transition-[opacity,visibility] aui:disabled:invisible aui:disabled:opacity-0"
            :aria-label="t('agent.assistantUi.scrollBottom')"
          >
            <ArrowDownIcon class="aui:size-4" />
          </ThreadPrimitiveScrollToBottom>
        </div>
      </ThreadPrimitiveViewport>
        </SelectionToolbar>
      <div class="aui:mx-auto aui:w-full aui:max-w-2xl aui:px-4 aui:pb-4">
        <slot name="before-composer" />
        <div v-if="readonly" class="aui-archived-conversation"><slot name="archived-actions" /></div>
        <ComposerPrimitiveTriggerPopoverRoot v-else class="aui:relative">
          <ComposerPrimitiveRoot>
            <ComposerPrimitiveAttachmentDropzone class="aui-composer-shell" data-test="assistant-composer">
              <div class="aui-composer-attachments">
                <ComposerPrimitiveAttachments><ComposerAttachment /></ComposerPrimitiveAttachments>
              </div>
              <ComposerPrimitiveQuote v-slot="{quote}" class="aui-composer-quote">
                <span>{{ quote.text }}</span><ComposerPrimitiveRemoveQuote :aria-label="t('agent.assistantUi.remove')"><i class="mdi mdi-close" aria-hidden="true" /></ComposerPrimitiveRemoveQuote>
              </ComposerPrimitiveQuote>
              <ComposerInput :formatter="formatter"
                :placeholder="t(mode === 'plan' ? 'agent.workspace.composer.placeholderPlan' : 'agent.assistantUi.workTogether')"
                :aria-label="t(mode === 'plan' ? 'agent.workspace.composer.placeholderPlan' : 'agent.assistantUi.workTogether')"
                rows="1"
              />
              <ComposerCapabilities />
              <div class="aui-composer-toolbar">
                <div class="aui-composer-left"><ComposerToolsMenu /><slot name="composer-left" /></div>
                <div class="aui-composer-right">
                  <slot name="composer-right" />
                  <ComposerPrimitiveDictate class="aui-composer-dictate" :aria-label="t('agent.assistantUi.startDictation')"><i class="mdi mdi-microphone-outline" aria-hidden="true" /></ComposerPrimitiveDictate>
                  <ComposerPrimitiveStopDictation class="aui-composer-dictate is-active" :aria-label="t('agent.assistantUi.stopDictation')"><i class="mdi mdi-microphone" aria-hidden="true" /></ComposerPrimitiveStopDictation>
                  <AuiIf :condition="(state)=>!state.composer.canCancel || !state.composer.isEmpty">
                    <ComposerPrimitiveSend class="aui-composer-send" :aria-label="t('agent.assistantUi.send')"><i class="mdi mdi-arrow-up" aria-hidden="true" /></ComposerPrimitiveSend>
                  </AuiIf>
                  <AuiIf :condition="(state)=>state.composer.canCancel && state.composer.isEmpty">
                    <ComposerPrimitiveCancel class="aui-composer-send" :aria-label="t('agent.assistantUi.stop')"><i class="mdi mdi-stop" aria-hidden="true" /></ComposerPrimitiveCancel>
                  </AuiIf>
                </div>
              </div>
            </ComposerPrimitiveAttachmentDropzone>
          </ComposerPrimitiveRoot>
        </ComposerPrimitiveTriggerPopoverRoot>
      </div>
    </div>
  </div>
</template>

<style scoped>
.aui-archived-conversation { display:flex; justify-content:center; align-items:center; gap:12px; min-height:64px; color:var(--aui-muted-foreground); font-size:13px; }
.aui-history-control { flex-shrink:0; padding-bottom:12px; text-align:center; color:var(--aui-muted-foreground); font-size:12px; }
.aui-history-control p { margin:0 0 6px; color:var(--aui-destructive); }
.aui-history-button { min-height:36px; padding:6px 12px; border:1px solid var(--aui-border); border-radius:8px; background:var(--aui-background); }
.aui-history-button:disabled { opacity:.5; }.aui-history-button:focus-visible { outline:2px solid var(--aui-ring); outline-offset:2px; }
@media(pointer:coarse) { .aui-history-button { min-height:48px; } }
.aui-composer-shell { position:relative; display:flex; flex-direction:column; width:100%; gap:6px; padding:12px 12px 9px; border:1px solid var(--aui-border); border-radius:22px; background:var(--aui-composer-background); box-shadow:0 3px 12px #00000006,0 1px 3px #00000005; transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)); }
.aui-composer-shell:focus-within { border-color:color-mix(in srgb,var(--aui-border),var(--aui-muted-foreground) 22%); }
.aui-composer-shell[data-dragging=true] { border-color:var(--aui-ring); border-style:dashed; }
.aui-composer-attachments { display:flex; gap:8px; overflow-x:auto; padding:6px 6px 8px; margin:-4px -6px 0; scrollbar-width:thin; }
.aui-composer-attachments:empty { display:none; }
.aui-composer-toolbar,.aui-composer-left,.aui-composer-right { display:flex; align-items:center; }
.aui-composer-toolbar { justify-content:space-between; gap:8px; min-height:28px; }
.aui-composer-left { gap:3px; flex-shrink:0; }
.aui-composer-right { flex:1; min-width:0; justify-content:flex-end; gap:2px; }
.aui-composer-send { display:flex; align-items:center; justify-content:center; flex-shrink:0; width:28px; height:28px; padding:0; border:0; border-radius:50%; background:var(--aui-primary); color:var(--aui-primary-foreground) !important; font-size:19px !important; }
.aui-composer-send:disabled { opacity:.35; }
.aui-composer-send .mdi-stop { font-size:17px; }
.aui-composer-dictate { display:flex; align-items:center; justify-content:center; flex-shrink:0; width:26px; height:28px; padding:0; border-radius:7px; background:transparent; color:var(--aui-muted-foreground); font-size:17px !important; }
.aui-composer-dictate:hover { background:var(--aui-muted); }
.aui-composer-dictate.is-active { color:var(--aui-destructive); }
.aui-composer-quote { display:flex; align-items:flex-start; gap:8px; margin:0; padding:8px 10px; border-radius:9px; background:var(--aui-muted); color:var(--aui-muted-foreground); font-size:12px; }
.aui-composer-quote > span { flex:1; min-width:0; max-height:54px; overflow:hidden; white-space:pre-wrap; }
.aui-composer-quote button { flex-shrink:0; background:transparent; }
</style>

