<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CodeEditor from '@/components/editor/CodeEditor.vue'
import ResourceAccessControlPanel from '@/components/permissions/ResourceAccessControlPanel.vue'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import { CLUSTER_WORKSPACE_CONTEXT } from '@/modules/groups/workspace/context'
import nodeGroupApi from '@/shared/api/node_group'
import { hasPermission } from '@/shared/session/user'
import type { GroupRuleData, NodeGroupDetail, NodeGroupTag, NodeInfo } from '@/types/api'

const { t } = useI18n()
const workspace = inject(CLUSTER_WORKSPACE_CONTEXT, null)

const props = defineProps<{
  group: NodeGroupDetail | null
}>()

const groupEffectivePermissions = computed<string[] | null>(() => {
  const raw = (groupInfo.value as (NodeGroupDetail & { effectivePermissions?: string[] }) | null)?.effectivePermissions
  return Array.isArray(raw) ? raw : null
})
const hasGroupPerm = (code: string): boolean => {
  if (groupEffectivePermissions.value) {
    return groupEffectivePermissions.value.includes('*') || groupEffectivePermissions.value.includes(code)
  }
  return hasPermission(code)
}
const canEditRule = computed(() => hasGroupPerm('cluster.group.rule.edit'))
const canReadDrift = computed(() => hasGroupPerm('drift.read'))
const canManageAccess = computed(() => hasGroupPerm('cluster.access.manage'))
const groupId = computed<number | null>(() => {
  const value = props.group?.group_id ?? props.group?.id
  const numeric = Number(value)
  return Number.isSafeInteger(numeric) && numeric > 0 ? numeric : null
})

const activeTab = ref('summary')
const loading = ref(false)
const groupInfo = ref<NodeGroupDetail | null>(null)
const groupTags = ref<NodeGroupTag[]>([])
const tagsLoading = ref(false)
const loadError = ref('')

const isDynamic = ref(false)
const ruleExpression = ref('{}')
const ruleSaving = ref(false)
const previewing = ref(false)
const resolving = ref(false)
const resolvedNodes = ref<NodeInfo[]>([])
const ruleParseError = ref('')
const ruleResultTitle = ref('clusterWorkspace.groupDetail.rule.result')
let loadGeneration = 0

const memberCount = computed(() => Array.isArray(groupInfo.value?.node_list) ? groupInfo.value.node_list.length : 0)
const onlineCount = computed(() => Array.isArray(groupInfo.value?.node_list)
  ? groupInfo.value.node_list.filter(node => Boolean(node.online)).length
  : 0)
const displayName = computed(() => groupInfo.value?.group_name || props.group?.group_name || '')

function responseData<T>(response: unknown): T | null {
  if (!response || typeof response !== 'object') return null
  return ((response as { data?: T }).data ?? null)
}

function resetDetail(): void {
  groupInfo.value = null
  groupTags.value = []
  loadError.value = ''
  isDynamic.value = false
  ruleExpression.value = '{}'
  resolvedNodes.value = []
  ruleParseError.value = ''
  activeTab.value = 'summary'
}

async function loadGroupInfo(id: number, generation: number): Promise<void> {
  const response = await nodeGroupApi.get_group_info(id)
  if (generation !== loadGeneration) return
  const data = responseData<NodeGroupDetail>(response)
  if (data) groupInfo.value = data
}

async function loadGroupTags(id: number, generation: number): Promise<void> {
  tagsLoading.value = true
  try {
    const response = await nodeGroupApi.getGroupTags(id)
    if (generation !== loadGeneration) return
    const data = responseData<NodeGroupTag[] | { tags?: NodeGroupTag[]; list?: NodeGroupTag[] }>(response)
    groupTags.value = Array.isArray(data) ? data : data?.tags ?? data?.list ?? []
  } finally {
    if (generation === loadGeneration) tagsLoading.value = false
  }
}

async function loadRule(id: number, generation: number): Promise<void> {
  const response = await nodeGroupApi.getGroupRule(id)
  if (generation !== loadGeneration) return
  const data = responseData<GroupRuleData>(response)
  if (!data) return
  isDynamic.value = data.kind === 'dynamic' || data.is_dynamic === true
  if (data.expression) {
    ruleExpression.value = typeof data.expression === 'string'
      ? data.expression
      : JSON.stringify(data.expression, null, 2)
  }
}

async function reloadDetail(): Promise<void> {
  const id = groupId.value
  const generation = ++loadGeneration
  resetDetail()
  if (!id) return
  loading.value = true
  try {
    await Promise.all([
      loadGroupInfo(id, generation),
      loadGroupTags(id, generation),
      loadRule(id, generation),
    ])
  } catch (error) {
    if (generation === loadGeneration) {
      loadError.value = t('clusterWorkspace.groupDetail.loadError')
      showRequestError(message, null, error, loadError.value)
    }
  } finally {
    if (generation === loadGeneration) loading.value = false
  }
}

function tagLabel(tag: NodeGroupTag): string {
  const key = tag.tag_name || tag.key || '-'
  return tag.value ? `${key}=${tag.value}` : key
}

function handleRuleExpressionEdit(value: unknown): void {
  ruleExpression.value = String(value ?? '')
}

function parseRuleExpression(): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(ruleExpression.value)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('object required')
    ruleParseError.value = ''
    return parsed as Record<string, unknown>
  } catch {
    ruleParseError.value = t('clusterWorkspace.groupDetail.rule.invalidJson')
    return null
  }
}

function applyResolvedNodes(data: unknown, titleKey: string): void {
  const payload = data as { nodes?: NodeInfo[] } | NodeInfo[] | null
  resolvedNodes.value = Array.isArray(payload) ? payload : Array.isArray(payload?.nodes) ? payload.nodes : []
  ruleResultTitle.value = titleKey
}

async function previewRule(): Promise<void> {
  if (!canEditRule.value || !groupId.value) return
  const parsed = parseRuleExpression()
  if (!parsed) return
  previewing.value = true
  resolvedNodes.value = []
  try {
    const response = await nodeGroupApi.previewGroupRule(groupId.value, parsed)
    applyResolvedNodes(responseData(response), 'clusterWorkspace.groupDetail.rule.previewResult')
  } catch (error) {
    const apiError = error as { response?: { data?: { message?: string } }; message?: string }
    ruleParseError.value = apiError.response?.data?.message || apiError.message || t('clusterWorkspace.groupDetail.rule.previewFailed')
  } finally {
    previewing.value = false
  }
}

async function loadResolvedNodes(): Promise<void> {
  if (!groupId.value) return
  try {
    const response = await nodeGroupApi.getResolvedNodes(groupId.value)
    applyResolvedNodes(responseData(response), 'clusterWorkspace.groupDetail.rule.resolvedResult')
  } catch (error) {
    showRequestError(message, null, error, t('clusterWorkspace.groupDetail.rule.resultFailed'))
  }
}

async function resolveRule(): Promise<void> {
  if (!canEditRule.value || !groupId.value) return
  resolving.value = true
  try {
    const response = await nodeGroupApi.resolveGroupRule(groupId.value)
    message.showApiSuccess(null, response, t('clusterWorkspace.groupDetail.rule.resolveSubmitted'))
    await loadResolvedNodes()
  } catch (error) {
    showRequestError(message, null, error, t('clusterWorkspace.groupDetail.rule.resolveFailed'))
  } finally {
    resolving.value = false
  }
}

async function saveRule(): Promise<void> {
  if (!canEditRule.value || !groupId.value) return
  const parsed = parseRuleExpression()
  if (!parsed) return
  ruleSaving.value = true
  try {
    const response = await nodeGroupApi.setGroupRule(groupId.value, {
      kind: isDynamic.value ? 'dynamic' : 'static',
      expression: parsed,
    })
    message.showApiSuccess(null, response, t('clusterWorkspace.groupDetail.rule.saved'))
  } catch (error) {
    showRequestError(message, null, error, t('clusterWorkspace.groupDetail.rule.saveFailed'))
  } finally {
    ruleSaving.value = false
  }
}

function navigateToDrift(): void {
  void workspace?.navigate('driftDetection')
}

watch(groupId, () => {
  void reloadDetail()
}, { immediate: true })
</script>

<template>
  <section class="group-detail" :aria-label="$t('clusterWorkspace.groupDetail.aria')">
    <v-alert v-if="!group" type="info" variant="tonal">
      {{ $t('clusterWorkspace.groupDetail.selectPrompt') }}
    </v-alert>

    <template v-else>
      <header class="group-detail__header">
        <div>
          <h2>{{ displayName }}</h2>
        </div>
        <div class="group-detail__metrics" aria-live="polite">
          <v-chip size="small" variant="tonal" color="success">
            {{ $t('clusterWorkspace.groupDetail.online', { online: onlineCount, total: memberCount }) }}
          </v-chip>
          <v-chip size="small" variant="tonal">ID {{ groupId }}</v-chip>
        </div>
      </header>

      <v-progress-linear v-if="loading" indeterminate color="primary" />
      <v-alert v-if="loadError" type="error" variant="tonal" class="mb-3">
        <div class="d-flex align-center justify-space-between ga-3">
          <span>{{ loadError }}</span>
          <v-btn size="small" variant="text" @click="reloadDetail">{{ $t('clusterWorkspace.retry') }}</v-btn>
        </div>
      </v-alert>

      <v-tabs v-model="activeTab" density="comfortable" color="primary" class="group-detail__tabs">
        <v-tab value="summary">{{ $t('clusterWorkspace.groupDetail.tabs.summary') }}</v-tab>
        <v-tab value="rule">{{ $t('clusterWorkspace.groupDetail.tabs.rule') }}</v-tab>
        <v-tab v-if="canManageAccess" value="access">访问控制</v-tab>
      </v-tabs>

      <v-tabs-window v-model="activeTab">
        <v-tabs-window-item value="summary">
          <div class="group-detail__summary">
            <dl class="group-detail__facts">
              <div>
                <dt>{{ $t('clusterWorkspace.groupDetail.description') }}</dt>
                <dd>{{ groupInfo?.group_desc || $t('clusterWorkspace.groupDetail.none') }}</dd>
              </div>
              <div>
                <dt>{{ $t('clusterWorkspace.groupDetail.owner') }}</dt>
                <dd>{{ groupInfo?.group_leader?.userName || '-' }}</dd>
              </div>
              <div>
                <dt>{{ $t('clusterWorkspace.groupDetail.members') }}</dt>
                <dd>{{ memberCount }}</dd>
              </div>
            </dl>

            <section>
              <h3>{{ $t('clusterWorkspace.groupDetail.tags') }}</h3>
              <v-progress-linear v-if="tagsLoading" indeterminate color="primary" class="mb-2" />
              <div v-if="groupTags.length" class="group-detail__chips">
                <v-chip v-for="tag in groupTags" :key="`${tag.id || tag.key || tag.tag_name}`" size="small" color="secondary" variant="tonal">
                  {{ tagLabel(tag) }}
                </v-chip>
              </div>
              <p v-else-if="!tagsLoading" class="group-detail__empty">{{ $t('clusterWorkspace.groupDetail.noTags') }}</p>
            </section>

            <section>
              <h3>{{ $t('clusterWorkspace.groupDetail.nodeList') }}</h3>
              <div v-if="groupInfo?.node_list?.length" class="group-detail__node-grid">
                <article v-for="node in groupInfo.node_list" :key="node.uuid">
                  <span class="group-detail__status" :class="{ 'group-detail__status--online': node.online }" />
                  <div>
                    <strong>{{ node.name }}</strong>
                    <small>{{ node.uuid }}</small>
                  </div>
                </article>
              </div>
              <p v-else class="group-detail__empty">{{ $t('clusterWorkspace.groupDetail.noNodes') }}</p>
            </section>
          </div>
        </v-tabs-window-item>

        <v-tabs-window-item value="rule">
          <div class="group-detail__rule">
            <div class="group-detail__rule-toolbar">
              <div>
                <strong>{{ $t('clusterWorkspace.groupDetail.rule.title') }}</strong>
                <small>{{ $t('clusterWorkspace.groupDetail.rule.description') }}</small>
              </div>
              <v-switch
                v-model="isDynamic"
                :disabled="!canEditRule"
                :label="$t(isDynamic ? 'clusterWorkspace.groupDetail.rule.dynamic' : 'clusterWorkspace.groupDetail.rule.static')"
                color="primary"
                hide-details
              />
            </div>

            <template v-if="isDynamic">
              <div class="group-detail__editor">
                <CodeEditor
                  :model-value="ruleExpression"
                  language="json"
                  schema-id="group-rule"
                  :read-only="!canEditRule"
                  :height="220"
                  hide-label
                  @update:model-value="handleRuleExpressionEdit"
                />
              </div>
              <div class="group-detail__actions">
                <v-btn v-if="canEditRule" color="info" size="small" :loading="previewing" @click="previewRule">
                  {{ $t('clusterWorkspace.groupDetail.rule.preview') }}
                </v-btn>
                <v-btn v-if="canEditRule" color="primary" size="small" :loading="resolving" @click="resolveRule">
                  {{ $t('clusterWorkspace.groupDetail.rule.resolve') }}
                </v-btn>
                <v-btn color="secondary" size="small" variant="tonal" @click="loadResolvedNodes">
                  {{ $t('clusterWorkspace.groupDetail.rule.viewResolved') }}
                </v-btn>
                <v-btn v-if="canEditRule" color="success" size="small" :loading="ruleSaving" @click="saveRule">
                  {{ $t('clusterWorkspace.groupDetail.rule.save') }}
                </v-btn>
              </div>

              <v-alert v-if="ruleParseError" type="error" density="compact" variant="tonal">
                {{ ruleParseError }}
              </v-alert>

              <v-table v-if="resolvedNodes.length" density="compact" class="group-detail__results">
                <thead>
                  <tr><th colspan="3">{{ $t(ruleResultTitle) }}</th></tr>
                  <tr>
                    <th>{{ $t('clusterWorkspace.groupDetail.rule.node') }}</th>
                    <th>{{ $t('clusterWorkspace.groupDetail.rule.uuid') }}</th>
                    <th>{{ $t('clusterWorkspace.groupDetail.rule.source') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="node in resolvedNodes" :key="node.uuid">
                    <td>{{ node.name }}</td>
                    <td class="group-detail__mono">{{ node.uuid }}</td>
                    <td>{{ node.source || (node.matched_conditions?.length ? `${node.matched_conditions.length}` : '-') }}</td>
                  </tr>
                </tbody>
              </v-table>
              <p v-else-if="!ruleParseError" class="group-detail__empty">{{ $t('clusterWorkspace.groupDetail.rule.noResult') }}</p>
            </template>
            <v-alert v-else type="info" variant="tonal">
              {{ $t('clusterWorkspace.groupDetail.rule.staticHint') }}
            </v-alert>
          </div>
        </v-tabs-window-item>

        <v-tabs-window-item v-if="canManageAccess && groupId" value="access">
          <ResourceAccessControlPanel
            scope-type="node_group"
            :scope-id="String(groupId)"
            :can-manage="canManageAccess"
          />
        </v-tabs-window-item>
      </v-tabs-window>

      <aside v-if="canReadDrift" class="group-detail__handoff">
        <v-icon color="primary">mdi-file-compare</v-icon>
        <div>
          <strong>{{ $t('clusterWorkspace.groupDetail.drift.title') }}</strong>
          <p>{{ $t('clusterWorkspace.groupDetail.drift.description') }}</p>
        </div>
        <v-btn variant="tonal" color="primary" @click="navigateToDrift">
          {{ $t('clusterWorkspace.groupDetail.drift.open') }}
        </v-btn>
      </aside>
    </template>
  </section>
</template>

<style scoped>
.group-detail {
  display: grid;
  gap: 14px;
  min-width: 0;
  padding-top: 18px;
  border-top: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
}

.group-detail__header,
.group-detail__rule-toolbar,
.group-detail__handoff {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.group-detail__header span,
.group-detail__rule-toolbar small {
  display: block;
  color: var(--sm-muted);
  font-size: 12px;
}

.group-detail__header h2 {
  margin: 2px 0 0;
  font-size: 20px;
}

.group-detail__metrics,
.group-detail__chips,
.group-detail__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.group-detail__tabs {
  border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
}

.group-detail__summary,
.group-detail__rule {
  display: grid;
  gap: 18px;
  padding: 18px 2px 2px;
}

.group-detail__facts {
  display: grid;
  grid-template-columns: 2fr 1fr 1fr;
  gap: 10px;
  margin: 0;
}

.group-detail__facts > div,
.group-detail__node-grid article {
  min-width: 0;
  padding: 12px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: var(--sm-radius);
  background: rgba(var(--v-theme-surface-variant), 0.18);
}

.group-detail__facts dt,
.group-detail__summary h3 {
  color: var(--sm-muted);
  font-size: 12px;
  font-weight: 700;
}

.group-detail__facts dd {
  margin: 5px 0 0;
  overflow-wrap: anywhere;
}

.group-detail__summary h3 {
  margin: 0 0 8px;
}

.group-detail__node-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.group-detail__node-grid article {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 9px;
}

.group-detail__node-grid strong,
.group-detail__node-grid small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.group-detail__node-grid small,
.group-detail__mono {
  color: var(--sm-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
}

.group-detail__status {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgb(var(--v-theme-error));
}

.group-detail__status--online {
  background: rgb(var(--v-theme-success));
}

/* 编辑器自带边框与圆角，容器只负责布局，避免出现双层边框。 */
.group-detail__editor {
  min-width: 0;
}

.group-detail__results {
  max-width: 100%;
  overflow-x: auto;
}

.group-detail__empty,
.group-detail__handoff p {
  margin: 0;
  color: var(--sm-muted);
  font-size: 12px;
}

.group-detail__handoff {
  padding: 14px;
  border: 1px solid rgba(var(--v-theme-primary), 0.25);
  border-radius: var(--sm-radius);
  background: rgba(var(--v-theme-primary), 0.06);
}

.group-detail__handoff > div {
  flex: 1;
}

@media (max-width: 700px) {
  .group-detail__header,
  .group-detail__rule-toolbar,
  .group-detail__handoff {
    align-items: stretch;
    flex-direction: column;
  }

  .group-detail__facts,
  .group-detail__node-grid {
    grid-template-columns: 1fr;
  }

  .group-detail__handoff .v-btn {
    width: 100%;
  }
}
</style>
