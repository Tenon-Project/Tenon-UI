<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useVirtualizer } from '@tanstack/vue-virtual'
import { parseAnsiLine } from './ansiParser'
import {
  compareOffsets,
  type Coverage,
  type Line,
  type HistoryStatus,
  type LogViewerProps,
  type SearchUpdate,
} from './types'

const { t } = useI18n()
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
const MAX_CACHE_BYTES = 8 * 1024 * 1024
const encoder = new TextEncoder()
const encodedSizes = new WeakMap<Line, { text: string; size: number }>()
const cacheTrimmed = ref(false)
const scrollerRef = ref<HTMLElement | null>(null)
const lines = shallowRef<Line[]>([])
const selectedStream = ref<string>('')
const wrapLines = ref<boolean>(props.wrap)
const following = ref<boolean>(props.followOnOpen)
const paused = ref<boolean>(false)
const coverage = ref<Coverage>('complete')
const history = ref<HistoryStatus>('unknown')
const contextLines = shallowRef<readonly Line[] | null>(null)
const searchCoverage = ref<Coverage>('complete')
const searchHistory = ref<HistoryStatus>('unknown')
const searchCompleted = ref(false)
const searchInterrupted = ref(false)
const requestError = ref('')
const copyFailed = ref(false)
const exporting = ref(false)
const olderCursor = ref<string | null>(null)
const loadingPage = ref<boolean>(false)
const keyword = ref<string>('')
const searching = ref<boolean>(false)
const searchHits = shallowRef<Line[]>([])
const searchProgress = ref<SearchUpdate | null>(null)
const activeHitIndex = ref<number>(0)
const hasNewWhilePaused = ref<boolean>(false)

let generation = 0
let snapshotRevision = 0
let resettingStream = false
let lastScrollTop = 0
let scrollRevision = 0
let activeAbort: AbortController | null = null
let activeSearchAbort: AbortController | null = null
let contextAbort: AbortController | null = null
let exportAbort: AbortController | null = null
let unsubscribeLive: (() => void) | null = null
let searchTimer: ReturnType<typeof setTimeout> | null = null

const supportsFullSearch = computed(() => Boolean(props.source.search && props.source.context))
const canExport = computed(() => Boolean(props.allowExport && props.source.export))
const searchBytesLabel = computed(() => {
  const n = Number(searchProgress.value?.scannedBytes || 0)
  if (!Number.isFinite(n) || n < 0) return ''
  const units = ['B', 'KiB', 'MiB', 'GiB']
  let value = n
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++ }
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: unit === 0 ? 0 : 1 }).format(value) + ' ' + units[unit]
})


const visibleLines = computed<readonly Line[]>(() => {
  const selected = contextLines.value ?? lines.value
  if (!props.collapseProgress || contextLines.value) return selected
  const out: Line[] = []
  for (const item of selected) {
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
    getItemKey: (index: number) => visibleLines.value[index]?.key ?? index,
    overscan: 12,
  })),
)

function replaceWindow(incoming: readonly Line[]): void {
  const element = scrollerRef.value
  const top = element?.getBoundingClientRect().top ?? 0
  const epoch = scrollRevision
  const g = generation
  const anchor = !following.value && element
    ? Array.from(element.querySelectorAll<HTMLElement>('[data-log-key]')).find(row => row.getBoundingClientRect().bottom > top)
    : undefined
  const anchorKey = anchor?.dataset.logKey
  const anchorOffset = anchor ? anchor.getBoundingClientRect().top - top : 0
  const center = anchorKey ? incoming.findIndex(line => line.key === anchorKey) : -1
  const mobile = typeof window !== 'undefined' && window.innerWidth < 600
  const maxLines = mobile ? 2000 : MAX_CACHE_LINES
  const maxBytes = mobile ? 3 * 1024 * 1024 : MAX_CACHE_BYTES
  const bytes = (line: Line) => {
    const cached = encodedSizes.get(line)
    if (cached?.text === line.text) return cached.size
    const n = encoder.encode(line.text).length
    encodedSizes.set(line,{text:line.text,size:n})
    return n
  }
  let start = center < 0 ? incoming.length : center
  let end = center < 0 ? incoming.length : center + 1
  let total = center < 0 ? 0 : bytes(incoming[center])
  const backwardsLimit = center < 0 ? maxLines : Math.floor(maxLines / 2)
  while (start > 0 && end - start < backwardsLimit) {
    const n = bytes(incoming[start - 1])
    if (total + n > maxBytes && end > start) break
    total += n; start--
  }
  while (end < incoming.length && end - start < maxLines) {
    const n = bytes(incoming[end])
    if (total + n > maxBytes && end > start) break
    total += n; end++
  }
  if (start > 0 || end < incoming.length) cacheTrimmed.value = true
  lines.value = incoming.slice(start, end)
  if (anchorKey && center >= 0 && !contextLines.value) {
    void nextTick(() => {
      if (g !== generation || epoch !== scrollRevision || following.value || element !== scrollerRef.value || !element) return
      const row = Array.from(element.querySelectorAll<HTMLElement>('[data-log-key]')).find(item => item.dataset.logKey === anchorKey)
      if (row) element.scrollTop += row.getBoundingClientRect().top - element.getBoundingClientRect().top - anchorOffset
      else {
        const index = visibleLines.value.findIndex(line => line.key === anchorKey)
        if (index >= 0) rowVirtualizer.value.scrollToIndex(index,{align:'start'})
      }
      lastScrollTop = element.scrollTop
    })
  }
}
function mergeLines(incoming: readonly Line[]): void {
  const last = lines.value.at(-1), first = incoming[0]
  if (first && last && compareOffsets(first.seqStart, last.seqStart) > 0 &&
      incoming.every((line,index) => index === 0 || compareOffsets(line.seqStart, incoming[index-1]!.seqStart) > 0)) {
    replaceWindow([...lines.value, ...incoming])
    return
  }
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
    return a.refreshIndex - b.refreshIndex || compareOffsets(a.segmentStart, b.segmentStart)
  })
  replaceWindow(merged)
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
  contextAbort?.abort()
  contextAbort = null
  exportAbort?.abort()
  exportAbort = null
  exporting.value = false
  lines.value = []
  cacheTrimmed.value = false
  lastScrollTop = 0
  contextLines.value = null
  olderCursor.value = null
  searchHits.value = []
  searchProgress.value = null
  activeHitIndex.value = 0
  searching.value = false
  hasNewWhilePaused.value = false
  coverage.value = 'complete'
  history.value = 'unknown'
  searchCoverage.value = 'complete'
  searchHistory.value = 'unknown'
  searchCompleted.value = false
  searchInterrupted.value = false
  requestError.value = ''
  copyFailed.value = false
}

async function loadInitial(): Promise<void> {
  resetAndCancel()
  const currentGen = generation
  const revision = snapshotRevision
  const controller = new AbortController()
  activeAbort = controller

  if (props.source.subscribe) {
    unsubscribeLive = props.source.subscribe((event) => {
      if (currentGen !== generation) return
      if (event.type === 'revoked') {
        resetAndCancel()
        emit('error', { operation: 'subscribe', code: 'ACCESS_REVOKED', retryable: false })
        return
      }
      if (event.type === 'snapshot' || event.type === 'upsert') {
        if (paused.value) {
          hasNewWhilePaused.value = true
          return
        }
        if (event.type === 'snapshot') {
          snapshotRevision++
          replaceWindow(event.lines)
          olderCursor.value = event.nextCursor
          coverage.value = event.coverage
          history.value = event.history
          emit('coverage-change', event.coverage)
        } else mergeLines(event.lines)
        if (following.value && !contextLines.value) scrollToBottom()
      }
    }, { stream: selectedStream.value || undefined })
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
    if (currentGen !== generation || revision !== snapshotRevision) return
    mergeLines(page.items)
    olderCursor.value = page.nextCursor
    coverage.value = page.coverage
    history.value = page.history
    emit('coverage-change', page.coverage)
    if (following.value) scrollToBottom()
  } catch (err: unknown) {
    if (currentGen !== generation) return
    if ((err as { name?: string })?.name === 'AbortError') return
    requestError.value = t('businessLogs.failure')
    emit('error', { operation: 'page', code: 'LOAD_FAILED', retryable: true })
  } finally {
    if (currentGen === generation) loadingPage.value = false
  }
}

async function loadOlder(): Promise<void> {
  if (loadingPage.value || !olderCursor.value || paused.value || contextLines.value) return
  following.value = false
  emit('follow-change', false)
  const currentGen = generation
  const revision = snapshotRevision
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
    if (currentGen !== generation || revision !== snapshotRevision) return
    mergeLines(page.items)
    olderCursor.value = page.nextCursor
    coverage.value = page.coverage
    history.value = page.history
    emit('coverage-change', page.coverage)
  } catch (err: unknown) {
    if (currentGen !== generation || (err as { name?: string })?.name === 'AbortError') return
    requestError.value = t('businessLogs.failure')
    emit('error', { operation: 'older', code: 'LOAD_FAILED', retryable: true })
  } finally {
    if (currentGen === generation) loadingPage.value = false
  }
}

function scrollToBottom(): void {
  void nextTick(() => {
    if (!following.value || paused.value || contextLines.value) return
    const count = visibleLines.value.length
    if (count) rowVirtualizer.value.scrollToIndex(count - 1, { align: 'end' })
    const el = scrollerRef.value
    if (el) { el.scrollTop = el.scrollHeight; lastScrollTop = el.scrollTop }
  })
}

function onScroll(): void {
  const el = scrollerRef.value
  if (!el || paused.value || contextLines.value) return
  const scrollingUp = el.scrollTop < lastScrollTop
  lastScrollTop = el.scrollTop
  scrollRevision++
  const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
  const nowFollowing = distFromBottom <= 24
  if (nowFollowing !== following.value) {
    following.value = nowFollowing
    emit('follow-change', nowFollowing)
  }
  if (scrollingUp && el.scrollTop < 120 && olderCursor.value && !loadingPage.value) {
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
  const needsRefresh = hasNewWhilePaused.value || cacheTrimmed.value
  contextAbort?.abort()
  contextAbort = null
  contextLines.value = null
  paused.value = false
  following.value = true
  hasNewWhilePaused.value = false
  emit('paused-change', false)
  emit('follow-change', true)
  if (needsRefresh) void loadInitial()
  else scrollToBottom()
}

function stopSearch(markInterrupted = false): void {
  if (activeSearchAbort) {
    activeSearchAbort.abort()
    activeSearchAbort = null
  }
  searching.value = false
  if (markInterrupted) searchInterrupted.value = true
}

async function runSearch(): Promise<void> {
  if (!supportsFullSearch.value || !props.source.search) return
  const kw = keyword.value.trim()
  if (searchTimer) { clearTimeout(searchTimer); searchTimer = null }
  stopSearch()
  contextAbort?.abort()
  contextAbort = null
  contextLines.value = null
  searchCompleted.value = false
  searchInterrupted.value = false
  searchCoverage.value = 'complete'
  searchHistory.value = 'unknown'
  requestError.value = ''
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
        if (currentGen !== generation || controller.signal.aborted || activeSearchAbort !== controller) return
        searchProgress.value = update
        if (update.added.length) searchHits.value = [...searchHits.value, ...update.added]
      },
    )
    if (currentGen !== generation || controller.signal.aborted || activeSearchAbort !== controller) return
    searchHits.value = [...page.items]
    searchCoverage.value = page.coverage
    searchHistory.value = page.history
    searchCompleted.value = true
  } catch (err: unknown) {
    if (currentGen !== generation || controller.signal.aborted || activeSearchAbort !== controller || (err as { name?: string })?.name === 'AbortError') return
    requestError.value = t('businessLogs.failure')
    emit('error', { operation: 'search', code: 'SEARCH_FAILED', retryable: true })
  } finally {
    if (currentGen === generation && activeSearchAbort === controller) { searching.value = false; activeSearchAbort = null }
  }
}

function scheduleSearch(): void {
  stopSearch()
  contextAbort?.abort()
  contextAbort = null
  contextLines.value = null
  searchHits.value = []
  searchProgress.value = null
  searchCompleted.value = false
  searchInterrupted.value = false
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => void runSearch(), 250)
}

async function openHit(index: number): Promise<void> {
  const hit = searchHits.value[index]
  if (!hit || !props.source.context) return
  contextAbort?.abort()
  const controller = new AbortController()
  contextAbort = controller
  const currentGen = generation
  activeHitIndex.value = index
  try {
    const page = await props.source.context({ executionId: hit.executionId, stream: hit.stream, lineStart: hit.lineStart, byteStart: hit.match?.start ?? hit.segmentStart, refreshIndex: hit.refreshIndex, before: 50, after: 50 }, controller.signal)
    if (currentGen !== generation || controller.signal.aborted || contextAbort !== controller) return
    contextLines.value = page.items.map(line => line.executionId === hit.executionId && line.stream === hit.stream && line.lineStart === hit.lineStart && line.segmentStart === hit.segmentStart && line.refreshIndex === hit.refreshIndex ? { ...line, match: hit.match } : line)
    searchCoverage.value = page.coverage
    searchHistory.value = page.history
    following.value = false
    await nextTick()
    if (currentGen !== generation || controller.signal.aborted) return
    const target = visibleLines.value.findIndex(line => line.executionId === hit.executionId && line.stream === hit.stream && line.lineStart === hit.lineStart && line.segmentStart === hit.segmentStart && line.refreshIndex === hit.refreshIndex)
    if (target >= 0) rowVirtualizer.value.scrollToIndex(target, { align: 'center' })
    emit('open-detail', { executionId: hit.executionId, stream: hit.stream, lineStart: hit.lineStart, refreshIndex: hit.refreshIndex })
  } catch (err: unknown) {
    if (currentGen !== generation || controller.signal.aborted) return
    requestError.value = t('businessLogs.failure')
    emit('error', { operation: 'context', code: 'CONTEXT_FAILED', retryable: true })
  } finally { if (contextAbort === controller) contextAbort = null }
}
async function copyVisible(): Promise<void> {
  try {
    await navigator.clipboard.writeText(visibleLines.value.map(line => line.styles ? line.text : parseAnsiLine(line.text).text).join('\n'))
    copyFailed.value = false
  } catch { copyFailed.value = true }
}
async function handleExport(): Promise<void> {
  if (!canExport.value || !props.source.export || exporting.value) return
  const controller = new AbortController()
  const currentGen = generation
  exportAbort = controller
  exporting.value = true
  try {
    await props.source.export(
      {
        stream: selectedStream.value || undefined,
        keyword: keyword.value.trim() || undefined,
      },
      controller.signal,
    )
  } catch {
    if (currentGen !== generation || controller.signal.aborted) return
    requestError.value = t('businessLogs.failure')
    emit('error', { operation: 'export', code: 'EXPORT_FAILED', retryable: true })
  } finally { if (exportAbort === controller) { exportAbort = null; exporting.value = false } }
}

function renderSegments(line: Line) {
  const parsed = line.styles ? { text: line.text, styles: line.styles } : parseAnsiLine(line.text)
  const out: Array<{ text: string; style?: Record<string, string>; match?: boolean }> = []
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
  if (!out.length) out.push({ text: parsed.text })
  const ranges = line.match?.displayRanges || []
  if (!ranges.length) return out
  let position = 0
  return out.flatMap(segment => {
    const start = position
    const end = start + segment.text.length
    position = end
    const edges = new Set([start, end])
    for (const [from, to] of ranges) {
      if (from > start && from < end) edges.add(from)
      if (to > start && to < end) edges.add(to)
    }
    const sorted = [...edges].sort((a, b) => a - b)
    return sorted.slice(1).map((to, i) => {
      const from = sorted[i]!
      return { text: segment.text.slice(from - start, to - start), style: segment.style, match: ranges.some(([a, b]) => a <= from && b >= to) }
    })
  })
}
function measureRow(el: unknown): void {
  if (el instanceof HTMLElement) rowVirtualizer.value.measureElement(el)
}

watch([() => props.resourceKey, () => props.source], () => {
  keyword.value = ''
  resettingStream = true
  selectedStream.value = ''
  resettingStream = false
  paused.value = false
  following.value = props.followOnOpen
  void loadInitial()
}, { immediate: true })
watch(selectedStream, () => { if (!resettingStream) void loadInitial() }, { flush: 'sync' })
watch(wrapLines, () => void nextTick(() => rowVirtualizer.value.measure()))
onBeforeUnmount(() => resetAndCancel())
</script>

<template>
  <div class="tenon-log-viewer" :class="{ 'is-compact': compact, 'is-wrap': wrapLines }">
    <div class="tlv-toolbar">
      <slot name="toolbar-start" />
      <select v-if="streams.length > 0 && !compact" v-model="selectedStream" class="tlv-select" :aria-label="t('businessLogs.stream')">
        <option value="">{{ t('businessLogs.all') }}</option>
        <option v-for="opt in streams" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
      </select>
      <template v-if="supportsFullSearch && !compact">
        <input
          v-model="keyword"
          type="search"
          class="tlv-search"
          maxlength="256"
          :aria-label="t('businessLogs.search')"
          :placeholder="t('businessLogs.search')"
          @input="scheduleSearch"
          @keydown.enter.prevent="runSearch"
        />
        <span v-if="searching" class="tlv-status">{{ t('businessLogs.scanning') }}<template v-if="searchProgress"> · {{ searchBytesLabel }} · {{ t('businessLogs.matchesFound', { count: searchProgress.matched }) }}</template></span>
        <button v-if="searching" type="button" class="tlv-btn" @click="stopSearch(true)">{{ t('businessLogs.stop') }}</button>
        <template v-if="searchHits.length > 0">
          <button type="button" class="tlv-btn" :disabled="activeHitIndex === 0" :aria-label="t('businessLogs.previousMatch')" @click="openHit(activeHitIndex - 1)">↑</button>
          <button type="button" class="tlv-btn" @click="openHit(activeHitIndex)">{{ activeHitIndex + 1 }} / {{ searchHits.length }}</button>
          <button type="button" class="tlv-btn" :disabled="activeHitIndex + 1 >= searchHits.length" :aria-label="t('businessLogs.nextMatch')" @click="openHit(activeHitIndex + 1)">↓</button>
        </template>
      </template>
      <button type="button" class="tlv-btn" @click="wrapLines = !wrapLines">{{ wrapLines ? t('businessLogs.nowrap') : t('businessLogs.wrap') }}</button>
      <button v-if="!compact" type="button" class="tlv-btn" @click="togglePause">{{ paused ? t('businessLogs.continue') : t('businessLogs.pause') }}</button>
      <button v-if="allowCopy" type="button" class="tlv-btn" :disabled="visibleLines.length === 0" :aria-label="t('common.actions.copy', 'Copy')" @click="copyVisible">{{ t('common.actions.copy', 'Copy') }}</button>
      <button v-if="canExport && !compact" type="button" class="tlv-btn" :disabled="exporting" @click="handleExport">{{ t('businessLogs.download') }}</button>
      <button v-if="olderCursor && !compact && !contextLines" type="button" class="tlv-btn" :disabled="loadingPage || paused" @click="loadOlder">{{ t('businessLogs.olderLogs') }}</button>
      <slot name="toolbar-end" />
    </div>

    <div v-if="requestError || copyFailed" class="tlv-banner" role="alert">{{ requestError || t('businessLogs.failure') }}</div>
    <div v-if="coverage !== 'complete' || (history !== 'full' && history !== 'unknown')" class="tlv-banner" role="status">
      {{ coverage === 'pending_only' ? t('businessLogs.partial') : t('businessLogs.incomplete') }}
    </div>
    <div v-if="searchInterrupted" class="tlv-banner" role="status">{{ t('businessLogs.incomplete') }}</div>
    <div v-else-if="searchCompleted && (searchCoverage !== 'complete' || searchHistory !== 'full')" class="tlv-banner" role="status">{{ searchCoverage === 'pending_only' ? t('businessLogs.partial') : t('businessLogs.incomplete') }}</div>
    <div v-else-if="searchCompleted && !searchHits.length" class="tlv-status" role="status">{{ t('businessLogs.noMatch') }}</div>

    <div ref="scrollerRef" class="tlv-scroller" @scroll.passive="onScroll">
      <div v-if="visibleLines.length === 0 && loadingPage" class="tlv-empty" role="status">{{ t('businessLogs.loadingLogs') }}</div>
      <div v-else-if="visibleLines.length === 0" class="tlv-empty">
        <slot name="empty">{{ t('businessLogs.empty') }}</slot>
      </div>
      <div v-else class="tlv-virtual-inner" :style="{ height: `${rowVirtualizer.getTotalSize()}px` }">
        <div
          v-for="vRow in rowVirtualizer.getVirtualItems()"
          :key="visibleLines[vRow.index].key"
           :data-log-key="visibleLines[vRow.index].key"
          :data-index="vRow.index"
          :ref="measureRow"
          class="tlv-line"
          :class="[`tlv-kind-${visibleLines[vRow.index].kind}`, visibleLines[vRow.index].stream === 'stderr' ? 'tlv-stream-stderr' : '']"
          :style="{ transform: `translateY(${vRow.start}px)` }"
        >
          <span v-if="visibleLines[vRow.index].time" class="tlv-time">{{ visibleLines[vRow.index].time }}</span>
          <span class="tlv-text">
            <template v-for="(seg, idx) in renderSegments(visibleLines[vRow.index])" :key="idx">
              <span :style="seg.style" :class="{ 'tlv-match': seg.match }">{{ seg.text }}</span>
            </template>
          </span>
        </div>
      </div>
    </div>

    <button v-if="!following || hasNewWhilePaused || contextLines" type="button" class="tlv-jump-latest" @click="jumpToLatest">
      {{ t(hasNewWhilePaused ? 'businessLogs.newLogs' : 'businessLogs.backLatest') }}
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
  min-height: 0;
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
.tlv-match { background: #fbbf24 !important; color: #111827 !important; text-decoration: underline; }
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
