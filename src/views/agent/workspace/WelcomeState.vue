<template>
  <section class="agent-welcome">
    <StateIllustration name="ai-chat" :width="172" />
    <h2>{{ t(headingKey) }}</h2>

    <!--
      建议提示（suggested prompts）：空态时直接给出可以点的例子，
      比一句"说说要排查的内容"更能让人立刻上手。
      点击即填入输入框（不是直接发送）：用户可以先改名字、加节点再发，
      避免误触把半成品问题发出去。
    -->
    <ul v-if="suggestions.length" class="agent-welcome__suggestions">
      <li v-for="suggestion in suggestions" :key="suggestion.key">
        <button
          type="button"
          class="agent-welcome__suggestion"
          :title="suggestion.text"
          @click="$emit('suggest', suggestion.text)"
        >
          <v-icon :icon="suggestion.icon" size="15" />
          <span>{{ suggestion.text }}</span>
        </button>
      </li>
    </ul>

    <v-btn
      v-if="!hasSession"
      class="agent-welcome__new"
      variant="flat"
      prepend-icon="mdi-plus"
      @click="$emit('create')"
    >
      {{ t('agent.workspace.welcome.newSession') }}
    </v-btn>
    <p v-else-if="!suggestions.length" class="agent-welcome__hint">
      {{ t('agent.workspace.welcome.startHint') }}
    </p>
  </section>
</template>

<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = withDefaults(defineProps<{
  /** 是否已处于某个会话中；已有会话时引导用户直接提问。 */
  hasSession?: boolean
}>(), {
  hasSession: false,
})

defineEmits<{
  create: []
  suggest: [text: string]
}>()

const { t } = useI18n()
const headingKey = computed(() => (
  props.hasSession
    ? 'agent.workspace.welcome.sessionHeading'
    : 'agent.workspace.welcome.heading'
))

/**
 * 建议提示条目。
 *
 * 刻意只给「只读、可立即得到结果」的例子（查看类），不放重启/删除这类
 * 写操作：空态是用户最没有判断力的时候，第一条示例最好是零风险的。
 */
const suggestions = computed(() => [
  {
    key: 'nodes',
    icon: 'mdi-server-outline',
    text: t('agent.workspace.welcome.suggestNodes'),
  },
  {
    key: 'health',
    icon: 'mdi-heart-pulse',
    text: t('agent.workspace.welcome.suggestHealth'),
  },
  {
    key: 'logs',
    icon: 'mdi-text-box-search-outline',
    text: t('agent.workspace.welcome.suggestLogs'),
  },
])
</script>

<style scoped>
.agent-welcome {
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 14px;
  height: 100%;
  padding: 24px;
  text-align: center;
  color: var(--agent-muted);
}

.agent-welcome h2 {
  max-width: 28ch;
  margin: 0;
  color: var(--agent-text);
  font-size: 20px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: -0.01em;
}

.agent-welcome__hint {
  max-width: 34ch;
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
}

.agent-welcome__suggestions {
  display: grid;
  gap: 8px;
  width: min(440px, 100%);
  padding: 0;
  margin: 4px 0 0;
  list-style: none;
}

.agent-welcome__suggestion {
  display: flex;
  gap: 9px;
  align-items: center;
  width: 100%;
  padding: 9px 12px;
  border: 1px solid var(--agent-border);
  border-radius: var(--agent-radius);
  background: transparent;
  color: var(--agent-text-muted);
  cursor: pointer;
  font-size: 13px;
  line-height: 1.5;
  text-align: left;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.agent-welcome__suggestion:hover {
  border-color: var(--agent-border-strong);
  background: var(--agent-bg-subtle);
}

.agent-welcome__suggestion:focus-visible {
  outline: 2px solid var(--agent-accent);
  outline-offset: 1px;
}

.agent-welcome__suggestion span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-welcome__new {
  border-radius: 999px;
  background: var(--agent-text);
  color: var(--agent-bg);
  font-size: 13px;
  font-weight: 500;
}

.agent-welcome__new:hover {
  background: var(--agent-text-muted);
}

@media (max-width: 560px) {
  .agent-welcome h2 {
    font-size: 17px;
  }
}</style>
