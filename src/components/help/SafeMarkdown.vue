<template>
  <article class="safe-markdown">
    <template v-for="(block, blockIndex) in blocks" :key="`${block.type}-${blockIndex}`">
      <component :is="headingTag(block.level)" v-if="block.type === 'heading'" :id="block.id">
        <MarkdownInlineTokens :tokens="block.inline" />
      </component>
      <p v-else-if="block.type === 'paragraph'"><MarkdownInlineTokens :tokens="block.inline" /></p>
      <blockquote v-else-if="block.type === 'quote'"><MarkdownInlineTokens :tokens="block.inline" /></blockquote>
      <pre v-else-if="block.type === 'code'"><code :data-language="block.language">{{ block.text }}</code></pre>
      <component :is="block.ordered ? 'ol' : 'ul'" v-else-if="block.type === 'list'">
        <li v-for="(item, itemIndex) in block.items" :key="itemIndex"><MarkdownInlineTokens :tokens="item" /></li>
      </component>
      <figure v-else-if="block.type === 'image'">
        <img :src="resolvedImages[block.src] || block.src" :alt="block.alt" loading="lazy" />
        <figcaption v-if="block.alt">{{ block.alt }}</figcaption>
      </figure>
      <div v-else-if="block.type === 'table'" class="safe-markdown__table-wrap">
        <table>
          <thead><tr><th v-for="(cell, cellIndex) in block.headers" :key="cellIndex"><MarkdownInlineTokens :tokens="cell" /></th></tr></thead>
          <tbody><tr v-for="(row, rowIndex) in block.rows" :key="rowIndex"><td v-for="(cell, cellIndex) in row" :key="cellIndex"><MarkdownInlineTokens :tokens="cell" /></td></tr></tbody>
        </table>
      </div>
      <hr v-else-if="block.type === 'divider'" />
    </template>
  </article>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, onBeforeUnmount, ref, watch } from 'vue'
import type { VNode } from 'vue'
import { RouterLink } from 'vue-router'
import { withDownloadTicket } from '@/shared/realtime/client'
import { HELP_ASSETS_PATH_PREFIX } from '@/shared/api/paths'
import { parseSafeMarkdown, type MarkdownInline } from './safeMarkdown'

const props = defineProps<{ content: string }>()
const blocks = computed(() => parseSafeMarkdown(props.content))
const resolvedImages = ref<Record<string, string>>({})
let resolutionVersion = 0

const MarkdownInlineTokens = defineComponent({
  name: 'MarkdownInlineTokens',
  props: { tokens: { type: Array as () => MarkdownInline[], required: true } },
  setup(inlineProps) {
    return () => renderInlineTokens(inlineProps.tokens)
  },
})

function renderInlineTokens(tokens: MarkdownInline[], keyPrefix = 'inline'): VNode[] {
  return tokens.map((token, index) => {
    const key = `${keyPrefix}-${index}`
    if (token.type === 'code') return h('code', { key }, token.text)
    if (token.type === 'strong') return h('strong', { key }, renderInlineTokens(token.children, key))
    if (token.type === 'link') {
      if (!token.external && token.href.startsWith('/')) return h(RouterLink, { key, to: token.href }, () => token.text)
      return h('a', { key, href: token.href, target: token.external ? '_blank' : undefined, rel: token.external ? 'noopener noreferrer' : undefined }, token.text)
    }
    return h('span', { key }, token.text)
  })
}

function headingTag(level?: number): string {
  const normalized = Math.max(1, Math.min(Number(level) || 2, 4))
  return `h${normalized}`
}

async function resolveImages(): Promise<void> {
  const currentVersion = ++resolutionVersion
  const next: Record<string, string> = {}
  const sources = blocks.value.filter(block => block.type === 'image').map(block => block.src)
  await Promise.all(sources.map(async (source) => {
    try {
      next[source] = source.startsWith(HELP_ASSETS_PATH_PREFIX) ? await withDownloadTicket(source) : source
    } catch {
      next[source] = source
    }
  }))
  if (currentVersion === resolutionVersion) resolvedImages.value = next
}

watch(blocks, () => { void resolveImages() }, { immediate: true })
onBeforeUnmount(() => { resolutionVersion += 1 })
</script>

<style scoped>
.safe-markdown {
  min-width: 0;
  color: rgb(var(--v-theme-on-surface));
  font-size: 15px;
  line-height: 1.75;
}

.safe-markdown h1,
.safe-markdown h2,
.safe-markdown h3,
.safe-markdown h4 {
  margin: 1.5em 0 0.65em;
  letter-spacing: 0;
  scroll-margin-top: 88px;
}

.safe-markdown h1 { font-size: 28px; }
.safe-markdown h2 { font-size: 22px; }
.safe-markdown h3 { font-size: 18px; }
.safe-markdown h4 { font-size: 16px; }
.safe-markdown p { margin: 0.75em 0; }
.safe-markdown ul,
.safe-markdown ol { margin: 0.75em 0; padding-inline-start: 24px; }
.safe-markdown li + li { margin-top: 4px; }
.safe-markdown a { color: rgb(var(--v-theme-primary)); text-decoration: none; }
.safe-markdown a:hover { text-decoration: underline; }
.safe-markdown :deep(code) {
  border-radius: 4px;
  padding: 2px 5px;
  background: rgba(var(--v-theme-on-surface), 0.07);
  font-family: 'JetBrains Mono', Menlo, monospace;
}
.safe-markdown pre {
  overflow: auto;
  max-height: 560px;
  padding: 14px;
  border: 1px solid rgba(var(--v-border-color), 0.22);
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.045);
}
.safe-markdown pre code { padding: 0; background: transparent; }
.safe-markdown blockquote {
  margin: 1em 0;
  padding: 8px 14px;
  border-inline-start: 3px solid rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.06);
}
.safe-markdown figure { margin: 18px 0; }
.safe-markdown img { display: block; max-width: 100%; height: auto; border-radius: 6px; }
.safe-markdown figcaption { margin-top: 6px; color: rgba(var(--v-theme-on-surface), 0.62); font-size: 13px; }
.safe-markdown__table-wrap { overflow-x: auto; margin: 16px 0; }
.safe-markdown table { width: 100%; border-collapse: collapse; }
.safe-markdown th,
.safe-markdown td { min-width: 120px; max-width: 360px; padding: 8px 10px; border: 1px solid rgba(var(--v-border-color), 0.22); text-align: start; overflow-wrap: anywhere; word-break: break-word; }
.safe-markdown th { background: rgba(var(--v-theme-on-surface), 0.045); }
.safe-markdown hr { margin: 24px 0; border: 0; border-top: 1px solid rgba(var(--v-border-color), 0.22); }

@media (max-width: 600px) {
  .safe-markdown { font-size: 14px; }
  .safe-markdown h1 { font-size: 23px; }
  .safe-markdown h2 { font-size: 20px; }
}
</style>
