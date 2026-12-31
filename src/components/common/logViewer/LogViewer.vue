<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useVirtualizer } from '@tanstack/vue-virtual'
import { parseAnsiLine } from './ansiParser'
import {
  compareOffsets,
  type Coverage,
  type Line,
  type LogViewerProps,
  type SearchUpdate,
} from './types'

const props = withDefaults(defineProps<LogViewerProps>(), {
  compact: false,
  followOnOpen: true,
  wrap: false,
  collapseProgress: true,
  allowCopy: true,
  allowExport: false,
})

const emit = defineEmits<{
  'follow-change': [value: boolean]
  'paused-change': [value: boolean]
  'coverage-change': [value: Coverage]
  'open-detail': [position: { executionId: string; stream: string; lineStart: string; refreshIndex: number }]
  error: [payload: { operation: string; code: string; retryable: boolean }]
}>()

const MAX_CACHE_LINES = 5000
const scrollerRef = ref<HTMLElement | null>(null)
const lines = ref<Line[]>([])
const selectedStream = ref<string>('')
const wrapLines = ref<boolean>(props.wrap)
const following = ref<boolean>(props.followOnOpen)
const paused = ref<boolean>(false)
const coverage = ref<Coverage>('complete')
const olderCursor = ref<string | null>(null)
const loadingPage = ref<boolean>(false)
const keyword = ref<string>('')
const searching = ref<boolean>(false)
const searchHits = ref<Line[]>([])
const searchProgress = ref<SearchUpdate | null>(null)
const activeHitIndex = ref<number>(0)
const hasNewWhilePaused = ref<boolean>(false)

let generation = 0
let activeAbort: AbortController | null = null
let activeSearchAbort: AbortController | null = null
let unsubscribeLive: (() => void) | null = null
let searchTimer: ReturnType<typeof setTimeout> | null = null

const supportsFullSearch = computed(() => Boolean(props.source.search && props.source.context))
const canExport = computed(() => Boolean(props.allowExport && props.source.export))

const visibleLines = computed<readonly Line[]>(() => {
  if (!props.collapseProgress) return lines.value
  const out: Line[] = []
  for (const item of lines.value) {
    if (item.groupKey && item.refreshIndex > 0 && out.length > 0 && out[out.length - 1].groupKey === item.groupKey) {
      out[out.length - 1] = item
    } else {
      out.push(item)
    }
  }
  return out
})

const rowVirtualizer = useVirtualizer(
  computed(() => ({
    count: visibleLines.value.length,
    getScrollElement: () => scrollerRef.value,
    estimateSize: () => 22,
    overscan: 12,
  })),
)

function mergeLines(incoming: readonly Line[]): void {
  const byKey = new Map<string, Line>()
  for (const item of lines.value) byKey.set(item.key, item)
  for (const item of incoming) {
    const prev = byKey.get(item.key)
    if (!prev || item.text.length >= prev.text.length) {
      byKey.set(item.key, item)
    }
  }
  const merged = Array.from(byKey.values()).sort((a, b) => {
    const seqCmp = compareOffsets(a.seqStart, b.seqStart)
    if (seqCmp !== 0) return seqCmp
    const offCmp = compareOffsets(a.lineStart, b.lineStart)
    if (offCmp !== 0) return offCmp
    return a.refreshIndex - b.refreshIndex
  })
  lines.value = merged.length > MAX_CACHE_LINES ? merged.slice(merged.length - MAX_CACHE_LINES) : merged
}

function resetAndCancel(): void {
  generation += 1
  if (searchTimer) {
    clearTimeout(searchTimer)
    searchTimer = null
  }
  if (activeAbort) {
    activeAbort.abort()
    activeAbort = null
  }
  if (activeSearchAbort) {
    activeSearchAbort.abort()
    activeSearchAbort = null
  }
  if (unsubscribeLive) {
    unsubscribeLive()
    unsubscribeLive = null
  }
  lines.value = []
  olderCursor.value = null
  searchHits.value = []
  searchProgress.value = null
  activeHitIndex.value = 0
  searching.value = false
  hasNewWhilePaused.value = false
  coverage.value = 'complete'
}

async function loadInitial(): Promise<void> {
  resetAndCancel()
  const currentGen = generation
  const controller = new AbortController()
  activeAbort = controller

  if (!props.finished && props.source.subscribe) {
    unsubscribeLive = props.source.subscribe((event) => {
      if (currentGen !== generation) return
      if (event.type === 'revoked') {
        resetAndCancel()
        emit('error', { operation: 'subscribe', code: 'ACCESS_REVOKED', retryable: false })
        return
      }
      if (event.type === 'upsert') {
        if (paused.value) {
          hasNewWhilePaused.value = true
          return
        }
        mergeLines(event.lines)
        if (following.value) scrollToBottom()
      }
    })
  }

  loadingPage.value = true
  try {
    const page = await props.source.page(
      {
        direction: 'tail',
        limit: 100,
        stream: selectedStream.value || undefined,
      },
      controller.signal,
    )
    if (currentGen !== generation) return
    mergeLines(page.items)
    olderCursor.value = page.nextCursor
    coverage.value = page.coverage
    emit('coverage-change', page.coverage)
    if (following.value) scrollToBottom()
  } catch (err: unknown) {
    if (currentGen !== generation) return
    if ((err as { name?: string })?.name === 'AbortError') return
    emit('error', { operation: 'page', code: 'LOAD_FAILED', retryable: true })
  } finally {
    if (currentGen === generation) loadingPage.value = false
  }
}

async function loadOlder(): Promise<void> {
  if (loadingPage.value || !olderCursor.value) return
  const currentGen = generation
  const controller = new AbortController()
  activeAbort = controller
  loadingPage.value = true
  try {
    const page = await props.source.page(
      {
        direction: 'older',
        cursor: olderCursor.value,
        limit: 100,
        stream: selectedStream.value || undefined,
      },
      controller.signal,
    )
    if (currentGen !== generation) return
    mergeLines(page.items)
    olderCursor.value = page.nextCursor
    coverage.value = page.coverage
    emit('coverage-change', page.coverage)
  } catch (err: unknown) {
    if (currentGen !== generation || (err as { name?: string })?.name === 'AbortError') return
    emit('error', { operation: 'older', code: 'LOAD_FAILED', retryable: true })
  } finally {
    if (currentGen === generation) loadingPage.value = false
  }
}

function scrollToBottom(): void {
  const el = scrollerRef.value
  if (el) el.scrollTop = el.scrollHeight
}

function onScroll(): void {
  const el = scrollerRef.value
  if (!el) return
  const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
  const nowFollowing = distFromBottom <= 24
  if (nowFollowing !== following.value) {
    following.value = nowFollowing
    emit('follow-change', nowFollowing)
  }
  if (el.scrollTop < 120 && olderCursor.value && !loadingPage.value) {
    void loadOlder()
  }
}

function togglePause(): void {
  paused.value = !paused.value
  emit('paused-change', paused.value)
  if (!paused.value && hasNewWhilePaused.value) {
    hasNewWhilePaused.value = false
    void loadInitial()
  }
}

function jumpToLatest(): void {
  paused.value = false
  following.value = true
  hasNewWhilePaused.value = false
  emit('paused-change', false)
  emit('follow-change', true)
  scrollToBottom()
}

function stopSearch(): void {
  if (activeSearchAbort) {
    activeSearchAbort.abort()
    activeSearchAbort = null
  }
  searching.value = false
}

async function runSearch(): Promise<void> {
  if (!supportsFullSearch.value || !props.source.search) return
  const kw = keyword.value.trim()
  stopSearch()
  searchHits.value = []
  searchProgress.value = null
  activeHitIndex.value = 0
  if (!kw) return

  const currentGen = generation
  const controller = new AbortController()
  activeSearchAbort = controller
  searching.value = true
  try {
    const page = await props.source.search(
      { keyword: kw, direction: 'newer', limit: 100, stream: selectedStream.value || undefined },
      controller.signal,
      (update) => {
        if (currentGen !== generation) return
        searchProgress.value = update
        if (update.added.length) searchHits.value = [...searchHits.value, ...update.added]
      },
    )
    if (currentGen !== generation) return
    searchHits.value = [...page.items]
  } catch (err: unknown) {
    if (currentGen !== generation || (err as { name?: string })?.name === 'AbortError') return
    emit('error', { operation: 'search', code: 'SEARCH_FAILED', retryable: true })
  } finally {
    if (currentGen === generation) searching.value = false
  }
}

function scheduleSearch(): void {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => void runSearch(), 250)
}

async function handleExport(): Promise<void> {
  if (!canExport.value || !props.source.export) return
  const controller = new AbortController()
  try {
    await props.source.export(
      {
        stream: selectedStream.value || undefined,
        keyword: keyword.value.trim() || undefined,
      },
      controller.signal,
    )
  } catch {
    emit('error', { operation: 'export', code: 'EXPORT_FAILED', retryable: true })
  }
}

function renderSegments(line: Line) {
  const parsed = line.styles ? { text: line.text, styles: line.styles } : parseAnsiLine(line.text)
  if (!parsed.styles.length) return [{ text: parsed.text, style: undefined }]
  const out: Array<{ text: string; style?: Record<string, string> }> = []
  let cursor = 0
  for (const span of parsed.styles) {
    if (span.start > cursor) out.push({ text: parsed.text.slice(cursor, span.start) })
    const style: Record<string, string> = {}
    if (span.fg) style.color = span.fg
    if (span.bg) style.backgroundColor = span.bg
    if (span.bold) style.fontWeight = '600'
    if (span.italic) style.fontStyle = 'italic'
    const deco = [span.underline ? 'underline' : '', span.strike ? 'line-through' : ''].filter(Boolean).join(' ')
    if (deco) style.textDecoration = deco
    out.push({ text: parsed.text.slice(span.start, span.end), style })
    cursor = span.end
  }
  if (cursor < parsed.text.length) out.push({ text: parsed.text.slice(cursor) })
  return out
}

watch(() => props.resourceKey, () => void loadInitial(), { immediate: true })
watch(selectedStream, () => void loadInitial())
onBeforeUnmount(() => resetAndCancel())
</script>

<template>
  <div class="tenon-log-viewer" :class="{ 'is-compact': compact, 'is-wrap': wrapLines }">
    <div class="tlv-toolbar">
      <slot name="toolbar-start" />
      <select v-if="streams.length > 0" v-model="selectedStream" class="tlv-select" aria-label="输出流">
        <option value="">全部输出</option>
        <option v-for="opt in streams" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
      </select>
      <template v-if="supportsFullSearch">
        <input
          v-model="keyword"
          type="search"
          class="tlv-search"
          placeholder="搜索历史日志"
          @input="scheduleSearch"
          @keydown.enter.prevent="runSearch"
        />
        <span v-if="searching" class="tlv-status">扫描中…</span>
        <button v-if="searching" type="button" class="tlv-btn" @click="stopSearch">停止</button>
        <span v-else-if="searchHits.length > 0" class="tlv-status">
          {{ activeHitIndex + 1 }} / {{ searchHits.length }}
        </span>
      </template>
      <button type="button" class="tlv-btn" @click="wrapLines = !wrapLines">{{ wrapLines ? '不换行' : '换行' }}</button>
      <button type="button" class="tlv-btn" @click="togglePause">{{ paused ? '继续' : '暂停' }}</button>
      <button v-if="canExport" type="button" class="tlv-btn" @click="handleExport">下载</button>
      <slot name="toolbar-end" />
    </div>

    <div v-if="coverage !== 'complete'" class="tlv-banner" role="status">
      {{ coverage === 'pending_only' ? '外部日志服务暂不可用，当前仅展示暂存数据。' : '当前查询结果范围可能不完整。' }}
    </div>

    <div ref="scrollerRef" class="tlv-scroller" @scroll.passive="onScroll">
      <div v-if="visibleLines.length === 0 && !loadingPage" class="tlv-empty">
        <slot name="empty">暂无日志</slot>
      </div>
      <div v-else class="tlv-virtual-inner" :style="{ height: `${rowVirtualizer.getTotalSize()}px` }">
        <div
          v-for="vRow in rowVirtualizer.getVirtualItems()"
          :key="visibleLines[vRow.index].key"
          class="tlv-line"
          :class="[`tlv-kind-${visibleLines[vRow.index].kind}`]"
          :style="{ transform: `translateY(${vRow.start}px)` }"
        >
          <span v-if="visibleLines[vRow.index].time" class="tlv-time">{{ visibleLines[vRow.index].time }}</span>
          <span class="tlv-text">
            <template v-for="(seg, idx) in renderSegments(visibleLines[vRow.index])" :key="idx">
              <span :style="seg.style">{{ seg.text }}</span>
            </template>
          </span>
        </div>
      </div>
    </div>

    <button v-if="!following || hasNewWhilePaused" type="button" class="tlv-jump-latest" @click="jumpToLatest">
      有新日志 ↓
    </button>
  </div>
</template>

<style scoped>
.tenon-log-viewer {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 240px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  border: 1px solid rgba(128, 128, 128, 0.25);
  border-radius: 6px;
  overflow: hidden;
}
.tlv-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-bottom: 1px solid rgba(128, 128, 128, 0.2);
}
.tlv-select,
.tlv-search,
.tlv-btn {
  font-size: 12px;
  padding: 3px 8px;
  border: 1px solid rgba(128, 128, 128, 0.35);
  border-radius: 4px;
  background: transparent;
  color: inherit;
}
.tlv-search { min-width: 160px; }
.tlv-status { opacity: 0.75; }
.tlv-banner {
  padding: 4px 10px;
  background: rgba(245, 158, 11, 0.15);
  color: #b45309;
}
.tlv-scroller {
  position: relative;
  flex: 1;
  overflow: auto;
  padding: 6px 10px;
}
.tlv-virtual-inner { position: relative; width: 100%; }
.tlv-line {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  gap: 8px;
  line-height: 22px;
  white-space: pre;
}
.is-wrap .tlv-line { white-space: pre-wrap; word-break: break-all; }
.tlv-kind-gap { color: #d97706; }
.tlv-time { opacity: 0.6; flex-shrink: 0; }
.tlv-empty { padding: 24px; text-align: center; opacity: 0.6; }
.tlv-jump-latest {
  position: absolute;
  right: 16px;
  bottom: 16px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid rgba(59, 130, 246, 0.5);
  background: rgba(59, 130, 246, 0.9);
  color: #fff;
  cursor: pointer;
}
</style>
