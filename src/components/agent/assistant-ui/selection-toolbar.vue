<template>
  <SelectionToolbarPrimitiveRoot class="selection-toolbar-host">
    <!-- 消息区由默认插槽注入：Root 必须包裹消息，选区才能被识别 -->
    <slot />
    <SelectionToolbarPrimitiveContent
      class="selection-toolbar"
      data-test="selection-toolbar"
    >
      <SelectionToolbarPrimitiveQuote
        class="selection-toolbar__btn"
        :aria-label="t('agent.assistantUi.addToConversation')"
      >
        <i class="mdi mdi-comment-quote-outline" aria-hidden="true" />
        <span>{{ t('agent.assistantUi.addToConversation') }}</span>
      </SelectionToolbarPrimitiveQuote>
    </SelectionToolbarPrimitiveContent>
  </SelectionToolbarPrimitiveRoot>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import {
  SelectionToolbarPrimitiveContent,
  SelectionToolbarPrimitiveQuote,
  SelectionToolbarPrimitiveRoot,
} from '@/components/agent/assistant-ui/primitives/selection'

const { t } = useI18n()
</script>

<style scoped>
/* Root 只是选区识别的 DOM 边界，不参与布局：display:contents 让外层
   flex 布局把它当透明层，root.contains() 仍按 DOM 关系判定。 */
.selection-toolbar-host {
  display: contents;
}

.selection-toolbar {
  display: flex;
  gap: 2px;
  align-items: center;
  z-index: 2600;
  padding: 3px;
  border: 1px solid var(--aui-border, #d0d5dd);
  border-radius: 10px;
  background: var(--aui-popover, #ffffff);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.16);
}

.selection-toolbar__btn {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  padding: 5px 9px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--aui-muted-foreground, #475467);
  cursor: pointer;
  font-size: 12px;
  white-space: nowrap;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.selection-toolbar__btn:hover {
  background: var(--aui-muted, #f3f5f8);
  color: var(--aui-foreground, #1f2937);
}

.selection-toolbar__btn .mdi {
  font-size: 14px;
}
</style>