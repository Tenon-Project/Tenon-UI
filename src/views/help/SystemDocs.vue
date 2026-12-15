<template>
  <section class="sm-page system-docs">
    <header class="sm-page__header system-docs__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon icon="mdi-book-open-page-variant-outline" size="26" />
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ t('help.title') }}</h1>
        </div>
      </div>
      <v-text-field
        v-model.trim="searchQuery"
        class="system-docs__search"
        density="compact"
        variant="outlined"
        prepend-inner-icon="mdi-magnify"
        :label="t('help.search.label')"
        :placeholder="t('help.search.placeholder')"
        clearable
        hide-details
      />
    </header>

    <v-alert v-if="errorMessage && groups.length > 0" type="error" variant="tonal" density="compact" class="mb-3">
      <div class="d-flex align-center justify-space-between ga-3">
        <span>{{ errorMessage }}</span>
        <v-btn size="small" variant="text" prepend-icon="mdi-refresh" @click="loadGroups">{{ t('common.actions.retry') }}</v-btn>
      </div>
    </v-alert>

    <div class="tenon-crossfade-container">
    <Transition name="tenon-crossfade">
      <AppSkeleton
        v-if="loadingGroups && groups.length === 0"
        key="docs-loading"
        variant="docs-layout"
        class="mb-3"
      />
      <AppErrorState
        v-else-if="errorMessage && groups.length === 0"
        key="docs-error"
        :description="errorMessage"
        compact
        class="mb-3"
        @retry="loadGroups"
      />
      <AppEmptyState
        v-else-if="!loadingGroups && !errorMessage && groups.length === 0"
        key="docs-empty"
        icon="mdi-book-off-outline"
        :title="t('help.empty.title')"
        :description="t('help.empty.description')"
      />
      <section v-else key="docs-panel" class="sm-panel system-docs__panel">
      <div class="system-docs__layout">
        <aside class="system-docs__sidebar">
          <v-list v-model:opened="openedGroups" nav density="compact" bg-color="transparent">
            <v-list-group v-for="group in groups" :key="groupKey(group)" :value="groupKey(group)">
              <template #activator="{ props: listProps }">
                <v-list-item v-bind="listProps" :prepend-icon="group.icon" :title="group.title" />
              </template>
              <v-list-item
                v-for="document in group.documents"
                :key="documentKey(document)"
                :active="documentKey(document) === selectedDocumentKey"
                :title="document.navigation_title || document.title"
                @click="openDocument(document)"
              />
            </v-list-group>
          </v-list>
        </aside>

      <main class="system-docs__content">
        <div v-if="searchQuery" class="system-docs__search-results">
          <div class="system-docs__content-heading">
            <div>
              <h2 class="text-h6 mb-0">{{ t('help.search.results') }}</h2>
              <span class="text-caption text-medium-emphasis">{{ t('help.search.count', { count: searchResults.length }) }}</span>
            </div>
            <v-progress-circular v-if="searching" indeterminate size="22" width="2" color="primary" />
          </div>
          <button
            v-for="result in searchResults"
            :key="`${result.owner_kind}:${result.owner_id}:${result.id}:${result.language}`"
            type="button"
            class="system-docs__result"
            @click="openSearchResult(result)"
          >
            <span class="system-docs__result-owner">{{ groupTitle(result) }}</span>
            <strong>{{ result.title }}</strong>
            <span>{{ result.excerpt || result.summary }}</span>
          </button>
          <div v-if="!searching && searchResults.length === 0" class="system-docs__empty system-docs__empty--compact">
            <v-icon icon="mdi-file-search-outline" size="34" />
            <strong>{{ t('help.search.noResults') }}</strong>
          </div>
        </div>

        <template v-else>
          <div class="tenon-crossfade-container">
          <Transition name="tenon-crossfade">
            <AppSkeleton v-if="loadingDocument" key="doc-loading" variant="detail" />
            <div v-else-if="document" :key="selectedDocumentKey" class="system-docs__document">
              <div class="system-docs__document-meta">
                <v-chip size="small" variant="tonal" :prepend-icon="selectedGroup?.icon">{{ selectedGroup?.title }}</v-chip>
                <span>{{ document.version }}</span>
              </div>
              <div v-if="navigateActions.length" class="system-docs__actions">
                <v-btn
                  v-for="action in navigateActions"
                  :key="action.id"
                  size="small"
                  variant="tonal"
                  append-icon="mdi-arrow-right"
                  @click="runAction(action)"
                >{{ action.label }}</v-btn>
              </div>
              <SafeMarkdown :content="document.content" />
            </div>
            <AppEmptyState
              v-else
              key="empty"
              icon="mdi-text-box-search-outline"
              :title="t('help.document.select')"
              compact
            />
          </Transition>
          </div>
        </template>
      </main>
      </div>
    </section>
    </Transition>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import SafeMarkdown from '@/components/help/SafeMarkdown.vue'
import AppSkeleton from '@/components/common/AppSkeleton.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppErrorState from '@/components/common/AppErrorState.vue'
import {
  getHelpDocument,
  getHelpGroups,
  searchHelp,
  type HelpActionPayload,
  type HelpDocumentDetail,
  type HelpDocumentSummary,
  type HelpGroupPayload,
  type HelpSearchResult,
} from '@/shared/api/help'

const { locale, t } = useI18n()
const route = useRoute()
const router = useRouter()
const groups = ref<HelpGroupPayload[]>([])
const document = ref<HelpDocumentDetail | null>(null)
const searchQuery = ref('')
const searchResults = ref<HelpSearchResult[]>([])
const loadingGroups = ref(false)
const loadingDocument = ref(false)
const searching = ref(false)
const errorMessage = ref('')
const openedGroups = ref<string[]>([])
let searchTimer: ReturnType<typeof setTimeout> | null = null
let groupRequestVersion = 0
let documentRequestVersion = 0
let searchRequestVersion = 0

const selectedDocumentKey = computed(() => document.value ? documentKey(document.value) : '')
const selectedGroup = computed(() => groups.value.find(group => (
  group.owner_kind === document.value?.owner_kind
  && group.owner_id === document.value?.owner_id
  && group.id === document.value?.group_id
)) || null)
const navigateActions = computed(() => (document.value?.actions || []).filter(action => action.kind === 'navigate' && action.route))

function groupKey(group: HelpGroupPayload): string {
  return `${group.owner_kind}:${group.owner_id}:${group.id}`
}

function documentKey(item: HelpDocumentSummary): string {
  return `${item.owner_kind}:${item.owner_id}:${item.id}:${item.language}`
}

function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  return t('help.errors.loadFailed')
}

function groupTitle(result: HelpSearchResult): string {
  return groups.value.find(group => group.owner_kind === result.owner_kind && group.owner_id === result.owner_id)?.title || result.owner_id
}

async function loadGroups(): Promise<void> {
  const currentVersion = ++groupRequestVersion
  loadingGroups.value = true
  errorMessage.value = ''
  try {
    const nextGroups = await getHelpGroups(String(locale.value))
    if (currentVersion !== groupRequestVersion) return
    groups.value = nextGroups
    openedGroups.value = nextGroups.map(groupKey)
    const requestedOwnerKind = String(route.query.owner_kind || '')
    const requestedOwnerId = String(route.query.owner_id || '')
    const requestedDocumentId = String(route.query.document || '')
    const requested = nextGroups.flatMap(group => group.documents).find(item => (
      item.owner_kind === requestedOwnerKind
      && item.owner_id === requestedOwnerId
      && item.id === requestedDocumentId
    ))
    const firstGroup = nextGroups[0]
    const firstDocument = requested
      || firstGroup?.documents.find(item => item.id === firstGroup.home_document_id)
      || firstGroup?.documents[0]
    if (firstDocument) await openDocument(firstDocument, false)
  } catch (error) {
    if (currentVersion === groupRequestVersion) errorMessage.value = errorText(error)
  } finally {
    if (currentVersion === groupRequestVersion) loadingGroups.value = false
  }
}

async function openDocument(item: HelpDocumentSummary, updateRoute = true): Promise<void> {
  const currentVersion = ++documentRequestVersion
  loadingDocument.value = true
  errorMessage.value = ''
  try {
    const nextDocument = await getHelpDocument(item.owner_kind, item.owner_id, item.id, String(locale.value))
    if (currentVersion !== documentRequestVersion) return
    document.value = nextDocument
    searchQuery.value = ''
    searchResults.value = []
    if (updateRoute) {
      await router.replace({
        path: '/help',
        query: { owner_kind: item.owner_kind, owner_id: item.owner_id, document: item.id },
      })
    }
  } catch (error) {
    if (currentVersion === documentRequestVersion) errorMessage.value = errorText(error)
  } finally {
    if (currentVersion === documentRequestVersion) loadingDocument.value = false
  }
}

async function openSearchResult(result: HelpSearchResult): Promise<void> {
  await openDocument(result)
}

async function runSearch(): Promise<void> {
  // v-text-field clearable 清空时把 model 置为 null（非 ''），读取前归一
  const query = (searchQuery.value ?? '').trim()
  if (query.length < 2) {
    searchResults.value = []
    searching.value = false
    return
  }
  const currentVersion = ++searchRequestVersion
  searching.value = true
  try {
    const results = await searchHelp(query, String(locale.value))
    if (currentVersion === searchRequestVersion) searchResults.value = results
  } catch (error) {
    if (currentVersion === searchRequestVersion) errorMessage.value = errorText(error)
  } finally {
    if (currentVersion === searchRequestVersion) searching.value = false
  }
}

async function runAction(action: HelpActionPayload): Promise<void> {
  if (action.kind === 'navigate' && action.route) await router.push(action.route)
}

watch(searchQuery, () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => { void runSearch() }, 260)
})
watch(locale, () => { void loadGroups() })
onMounted(loadGroups)
onBeforeUnmount(() => {
  groupRequestVersion += 1
  documentRequestVersion += 1
  searchRequestVersion += 1
  if (searchTimer) clearTimeout(searchTimer)
})
</script>

<style scoped>
.system-docs {
  max-width: var(--sm-page-max-width, 1600px);
}

.system-docs__header {
  align-items: center;
  gap: 20px;
}

.system-docs__search {
  flex: 0 1 420px;
  max-width: 420px;
}

.system-docs__layout {
  display: grid;
  grid-template-columns: minmax(220px, 280px) minmax(0, 1fr);
  min-height: min(760px, calc(100vh - 190px));
}

.system-docs__panel {
  overflow: hidden;
}

.system-docs__sidebar {
  overflow-y: auto;
  padding: 12px 10px 12px 0;
  border-inline-end: 1px solid rgba(var(--v-border-color), 0.2);
}

.system-docs__content {
  min-width: 0;
  padding: 18px clamp(16px, 3vw, 42px) 48px;
}

.system-docs__content-heading,
.system-docs__document-meta,
.system-docs__actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.system-docs__document-meta {
  justify-content: flex-start;
  margin-bottom: 8px;
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-size: 12px;
}

.system-docs__actions {
  justify-content: flex-start;
  flex-wrap: wrap;
  margin: 12px 0 18px;
}

.system-docs__search-results {
  display: grid;
  gap: 0;
}

.system-docs__result {
  display: grid;
  width: 100%;
  gap: 4px;
  padding: 14px 4px;
  border: 0;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.18);
  color: inherit;
  background: transparent;
  text-align: start;
  cursor: pointer;
}

.system-docs__result:hover { background: rgba(var(--v-theme-primary), 0.045); }
.system-docs__result-owner { color: rgb(var(--v-theme-primary)); font-size: 12px; }
.system-docs__result > span:last-child { color: rgba(var(--v-theme-on-surface), 0.66); }

.system-docs__empty {
  display: grid;
  justify-items: center;
  gap: 8px;
  padding: 72px 20px;
  color: rgba(var(--v-theme-on-surface), 0.62);
  text-align: center;
}

.system-docs__empty--compact { padding: 44px 20px; }

@media (max-width: 820px) {
  .system-docs__header {
    align-items: stretch;
    flex-direction: column;
  }

  .system-docs__search { width: 100%; max-width: none; }
  .system-docs__layout { grid-template-columns: 1fr; }
  .system-docs__sidebar {
    max-height: 280px;
    border-inline-end: 0;
    border-bottom: 1px solid rgba(var(--v-border-color), 0.2);
  }
  .system-docs__content { padding: 16px 4px 40px; }
}
</style>
