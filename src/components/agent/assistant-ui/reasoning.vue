<script setup lang="ts">
import { useI18n } from "vue-i18n";
const { t } = useI18n();
import { computed, ref, watch } from "vue";
import {
  PartByIndexProvider,
  useAui,
  useAuiState,
  useScrollLock,
} from "@assistant-ui/vue";
import type {} from "@assistant-ui/core/store";
import {
  CollapsibleContent,
  CollapsibleRoot,
  CollapsibleTrigger,
} from "reka-ui";
import { BrainIcon, ChevronDownIcon } from "@/components/agent/assistant-ui/icons";
import MarkdownText from "@/components/agent/assistant-ui/markdown-text.vue";

const aui = useAui();
const index = useAuiState(() => {
  const query = aui.part.query;
  return query && "index" in query && typeof query.index === "number"
    ? query.index
    : -1;
});
const end = useAuiState((s) => {
  const parts = s.message.parts;
  const start = index.value;
  if (
    parts[start]?.type !== "reasoning" ||
    parts[start - 1]?.type === "reasoning"
  )
    return start;
  let last = start + 1;
  while (parts[last]?.type === "reasoning") last++;
  return last;
});
const indices = computed(() =>
  Array.from(
    { length: end.value - index.value },
    (_, offset) => index.value + offset,
  ),
);
const streaming = useAuiState((s) => {
  if (s.message.status?.type !== "running") return false;
  for (let partIndex = index.value; partIndex < end.value; partIndex++) {
    if (s.message.parts[partIndex]?.status.type === "running") return true;
  }
  return false;
});

const userOpen = ref<boolean | null>(null);
const open = computed(() => userOpen.value ?? streaming.value);
const collapsibleRoot = ref<InstanceType<typeof CollapsibleRoot> | null>(null);
const collapsible = computed<HTMLElement | null>(
  () => collapsibleRoot.value?.$el ?? null,
);
const lockScroll = useScrollLock(collapsible, 200);
const setOpen = (value: boolean) => {
  lockScroll();
  userOpen.value = value;
};
watch(streaming, () => {
  if (userOpen.value === null) lockScroll();
});

const preview = computed(() => streaming.value && open.value);
const scroller = ref<HTMLElement | null>(null);
const content = ref<HTMLElement | null>(null);

watch(
  [preview, scroller, content],
  ([active, scrollEl, contentEl], _, onCleanup) => {
    if (!active || !scrollEl || !contentEl) return;
    let pinned = true;
    let lastScrollTop = scrollEl.scrollTop;
    let lastScrollHeight = scrollEl.scrollHeight;
    const isAtBottom = () =>
      Math.abs(
        scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight,
      ) <= 1 || scrollEl.scrollHeight <= scrollEl.clientHeight;
    const pin = () => {
      if (pinned) scrollEl.scrollTop = scrollEl.scrollHeight;
    };
    // A pin's own scroll event can arrive after new content grew the scroll
    // height and read as "not at bottom"; only an upward move at unchanged
    // scroll height is user intent.
    const onScroll = () => {
      if (isAtBottom()) {
        pinned = true;
      } else if (
        scrollEl.scrollTop < lastScrollTop &&
        scrollEl.scrollHeight === lastScrollHeight
      ) {
        pinned = false;
      }
      lastScrollTop = scrollEl.scrollTop;
      lastScrollHeight = scrollEl.scrollHeight;
    };
    pin();
    scrollEl.addEventListener("scroll", onScroll);
    const observer = new ResizeObserver(pin);
    observer.observe(contentEl);
    onCleanup(() => {
      scrollEl.removeEventListener("scroll", onScroll);
      observer.disconnect();
    });
  },
  { flush: "post" },
);
</script>

<template>
  <CollapsibleRoot
    v-if="indices.length"
    ref="collapsibleRoot"
    :open="open"
    data-slot="aui_reasoning-root"
    class="aui:group/reasoning-root aui:mb-4 aui:w-full aui:rounded-lg aui:border aui:px-3 aui:py-2"
    @update:open="setOpen"
  >
    <CollapsibleTrigger
      data-slot="aui_reasoning-trigger"
      class="aui:group/trigger aui:text-muted-foreground aui:hover:text-foreground aui:flex aui:max-w-[75%] aui:origin-left aui:items-center aui:gap-2 aui:py-1.5 aui:text-sm aui:transition-[color,scale] aui:active:scale-[0.98]"
    >
      <span
        class="aui:inline-block aui:leading-none"
        :class="streaming && 'aui:animate-pulse aui:motion-reduce:animate-none'"
      >
        {{ t('agent.assistantUi.reasoning') }}
      </span>
      <ChevronDownIcon
        class="aui:mt-0.5 aui:size-4 aui:shrink-0 aui:-rotate-90 aui:transition-transform aui:duration-200 aui:ease-[cubic-bezier(0.32,0.72,0,1)] aui:group-data-[state=open]/trigger:rotate-0 aui:motion-reduce:transition-none"
      />
    </CollapsibleTrigger>
    <CollapsibleContent
      data-slot="aui_reasoning-content"
      class="aui-collapsible-content aui:text-muted-foreground aui:relative aui:overflow-hidden aui:text-sm aui:outline-none"
      :aria-busy="streaming"
    >
      <div
        class="aui:pointer-events-none aui:absolute aui:inset-x-0 aui:top-0 aui:z-10 aui:h-8 aui:bg-[linear-gradient(to_bottom,var(--color-background),transparent)]"
      />
      <div
        ref="scroller"
        data-slot="aui_reasoning-text"
        class="aui:relative aui:z-0 aui:max-h-64 aui:overflow-y-auto aui:ps-6 aui:pt-2 aui:pb-2 aui:leading-relaxed aui:text-pretty"
      >
        <div ref="content">
          <PartByIndexProvider
            v-for="partIndex in indices"
            :key="partIndex"
            :index="partIndex"
          >
            <MarkdownText />
          </PartByIndexProvider>
        </div>
      </div>
      <div
        v-if="preview"
        class="aui:pointer-events-none aui:absolute aui:inset-x-0 aui:bottom-0 aui:z-10 aui:h-8 aui:bg-[linear-gradient(to_top,var(--color-background),transparent)]"
      />
    </CollapsibleContent>
  </CollapsibleRoot>
</template>

<style scoped>
.aui-collapsible-content[data-state="open"] {
  animation: aui-collapsible-down 200ms cubic-bezier(0.32, 0.72, 0, 1);
}
.aui-collapsible-content[data-state="closed"] {
  animation: aui-collapsible-up 200ms cubic-bezier(0.32, 0.72, 0, 1);
}
@media (prefers-reduced-motion: reduce) {
  .aui-collapsible-content[data-state] {
    animation: none;
  }
}
@keyframes aui-collapsible-down {
  from {
    opacity: 0;
    transform: translate3d(0, -4px, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}
@keyframes aui-collapsible-up {
  from {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
  to {
    opacity: 0;
    transform: translate3d(0, -4px, 0);
  }
}
</style>

