<script setup lang="ts">
import { useI18n } from "vue-i18n";
const { t } = useI18n();
defineProps<{as?:'div'|'li'}>();
import {
  ActionBarPrimitiveCopy,
  AttachmentPrimitiveName,
  ActionBarPrimitiveEdit,
  ActionBarPrimitiveReload,
  AuiIf,
  BranchPickerPrimitiveCount,
  BranchPickerPrimitiveNext,
  BranchPickerPrimitiveNumber,
  BranchPickerPrimitivePrevious,
  ComposerPrimitiveCancel,
  ComposerPrimitiveInput,
  ComposerPrimitiveSend,
  MessagePrimitiveAttachments,
  MessagePrimitiveParts,
  useAuiState,
} from "@assistant-ui/vue";
import type {} from "@assistant-ui/core/store";
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  PencilIcon,
  RefreshCwIcon,
} from "@/components/agent/assistant-ui/icons";
import MarkdownText from "@/components/agent/assistant-ui/markdown-text.vue";
import Reasoning from "@/components/agent/assistant-ui/reasoning.vue";
import ToolFallback from "@/components/agent/assistant-ui/tool-fallback.vue";
import ReplyError from '@/components/agent/assistant-ui/reply-error.vue';
import { DirectiveText, ActionBarPrimitiveRoot, ActionBarPrimitiveQuote, ActionBarPrimitiveExport } from '@/components/agent/assistant-ui/primitives';

const role = useAuiState((s) => s.message.role);
const messageId=useAuiState((state)=>state.message.id);
const pulsing = useAuiState(
  (s) => s.message.content.length === 0 && s.message.status?.type === 'running',
);
const hasContent=useAuiState((state)=>state.message.content.length>0);
const editing = useAuiState((s) => s.composer.isEditing);
const copied = useAuiState((s) => s.message.isCopied);
const error = useAuiState((s) => {
  const message = s.message;
  if (
    message.role !== "assistant" ||
    message.status.type !== "incomplete" ||
    message.status.reason !== "error"
  ) {
    return null;
  }
  const value = message.status.error;
  if (typeof value === "string") return {message:value,retryable:true};
  if (value && typeof value === "object" && "message" in value) {
    return {message:String(value.message),retryable:!('retryable' in value) || value.retryable !== false};
  }
  return {message:t('agent.assistantUi.toolFailed'),retryable:true};
});
</script>

<template>
  <component :is="as || 'li'" :data-message-id="messageId"
    :data-role="role"
    class="aui:group aui:flex aui:flex-col aui:gap-1"
    :class="role === 'user' ? 'aui:items-end' : 'aui:items-start'"
  >
    <div
      v-if="editing"
      class="aui:border-border/60 aui:flex aui:w-full aui:max-w-[80%] aui:flex-col aui:gap-2 aui:rounded-xl aui:border aui:p-2"
    >
      <ComposerPrimitiveInput
        class="aui:w-full aui:resize-none aui:bg-transparent aui:px-1 aui:py-0.5 aui:outline-none"
        rows="2"
      />
      <div class="aui:flex aui:justify-end aui:gap-2 aui:text-sm">
        <ComposerPrimitiveCancel
          class="aui:text-muted-foreground aui:rounded-lg aui:px-2 aui:py-1"
        >
          {{ t('agent.assistantUi.cancel') }}
        </ComposerPrimitiveCancel>
        <ComposerPrimitiveSend
          class="aui:bg-primary aui:text-primary-foreground aui:rounded-lg aui:px-2 aui:py-1 aui:disabled:opacity-50"
        >
          {{ t('agent.assistantUi.save') }}
        </ComposerPrimitiveSend>
      </div>
    </div>
    <div
      v-else
      class="aui:px-2 aui:wrap-break-word"
      :class="
        role === 'user'
          ? 'aui:bg-muted aui:text-foreground aui:max-w-[80%] aui:rounded-xl aui:px-4 aui:py-2'
          : 'aui:text-foreground aui:w-full aui:leading-relaxed'
      "
    >
      <div
        v-if="role === 'user'"
        class="aui:mb-1 aui:flex aui:flex-wrap aui:justify-end aui:gap-1.5 aui:empty:hidden"
      >
        <MessagePrimitiveAttachments>
          <span
            class="aui:border-border/60 aui:bg-background/60 aui:rounded-md aui:border aui:px-1.5 aui:py-0.5 aui:text-xs"
            ><AttachmentPrimitiveName
          /></span>
        </MessagePrimitiveAttachments>
      </div>
      <MessagePrimitiveParts v-if="role === 'assistant'">
        <template #text>
          <MarkdownText />
        </template>
        <template #reasoning>
          <Reasoning />
        </template>
        <template #tool-call>
          <ToolFallback />
        </template>
      </MessagePrimitiveParts>
      <MessagePrimitiveParts v-else><template #text><DirectiveText /></template></MessagePrimitiveParts>
      <span v-if="pulsing" class="aui-thinking" role="status">
        <span class="aui-thinking__label">{{ t('agent.assistantUi.thinking') }}</span>
        <span class="aui-thinking__dots" aria-hidden="true"><i /><i /><i /></span>
      </span>
      <ReplyError v-if="error" :message="error.message" :retryable="error.retryable" />
    </div>
    <ActionBarPrimitiveRoot
      v-if="!error || hasContent"
      class="aui:text-muted-foreground aui:flex aui:items-center aui:gap-1 aui:px-2 aui:opacity-0 aui:transition-opacity aui:group-hover:opacity-100 aui:focus-within:opacity-100"
    >
      <ActionBarPrimitiveEdit
        v-if="role === 'user'"
        class="aui:hover:text-foreground aui:rounded aui:p-1"
        :aria-label="t('agent.assistantUi.edit')"
      >
        <PencilIcon class="aui:size-3.5" />
      </ActionBarPrimitiveEdit>
      <ActionBarPrimitiveCopy
        class="aui:hover:text-foreground aui:rounded aui:p-1"
        :aria-label="t('agent.assistantUi.copy')"
      >
        <CheckIcon v-if="copied" class="aui:size-3.5" />
        <CopyIcon v-else class="aui:size-3.5" />
      </ActionBarPrimitiveCopy>
      <ActionBarPrimitiveReload
        v-if="role === 'assistant' && !error"
        class="aui:hover:text-foreground aui:rounded aui:p-1"
        :aria-label="t('agent.assistantUi.retry')"
      >
        <RefreshCwIcon class="aui:size-3.5" />
      </ActionBarPrimitiveReload>
      <ActionBarPrimitiveQuote class="aui:hover:text-foreground aui:rounded aui:p-1" :aria-label="t('agent.assistantUi.quote')"><i class="mdi mdi-format-quote-close" aria-hidden="true" /></ActionBarPrimitiveQuote>
      <ActionBarPrimitiveExport v-if="role === 'assistant'" class="aui:hover:text-foreground aui:rounded aui:p-1" :aria-label="t('agent.workspace.messageActions.export')"><i class="mdi mdi-download-outline" aria-hidden="true" /></ActionBarPrimitiveExport>
      <AuiIf :condition="(s) => s.message.branchCount > 1">
        <span class="aui:flex aui:items-center aui:gap-0.5 aui:text-xs">
          <BranchPickerPrimitivePrevious
            class="aui:hover:text-foreground aui:rounded aui:p-0.5 aui:disabled:opacity-40"
            :aria-label="t('agent.assistantUi.previous')"
          >
            <ChevronLeftIcon class="aui:size-3.5" />
          </BranchPickerPrimitivePrevious>
          <BranchPickerPrimitiveNumber /> / <BranchPickerPrimitiveCount />
          <BranchPickerPrimitiveNext
            class="aui:hover:text-foreground aui:rounded aui:p-0.5 aui:disabled:opacity-40"
            :aria-label="t('agent.assistantUi.next')"
          >
            <ChevronRightIcon class="aui:size-3.5" />
          </BranchPickerPrimitiveNext>
        </span>
      </AuiIf>
    </ActionBarPrimitiveRoot>
  </component>
</template>

<style scoped>
.aui-thinking { display:inline-flex; align-items:center; gap:8px; padding:2px 0; color:var(--aui-muted-foreground); font-size:13px; }
.aui-thinking__label { line-height:1.4; }
.aui-thinking__dots { display:inline-flex; gap:3px; }
.aui-thinking__dots i { width:5px; height:5px; border-radius:50%; background:var(--aui-muted-foreground); animation:aui-thinking-bounce 1.2s ease-in-out infinite; }
.aui-thinking__dots i:nth-child(2) { animation-delay:.15s; }
.aui-thinking__dots i:nth-child(3) { animation-delay:.3s; }
@keyframes aui-thinking-bounce { 0%,60%,100% { opacity:.35; transform:translateY(0); } 30% { opacity:1; transform:translateY(-3px); } }
@media (prefers-reduced-motion:reduce) { .aui-thinking__dots i { animation:none; opacity:.6; } }
</style>

