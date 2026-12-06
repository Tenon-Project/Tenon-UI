<template>
  <section class="sm-page approval-center-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon icon="mdi-check-decagram-outline" size="26" />
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('routes.approvalCenter') }}</h1>
          <p class="approval-subtitle" v-if="pendingItems.length">
            {{ $t('approval.stats.pending', { count: pendingItems.length }) }}
          </p>
        </div>
      </div>
      <div class="sm-page__actions">
        <v-btn color="primary" prepend-icon="mdi-refresh" :loading="loading" @click="loadPage">
          {{ $t('common.actions.refresh') }}
        </v-btn>
      </div>
    </header>

    <!-- 无权限（403）：审批权限缺失时的专属状态 -->
    <v-card v-if="permissionDenied" class="approval-state-card">
      <v-empty-state
        icon="mdi-shield-lock-outline"
        :title="$t('permission.deniedTitle')"
        :text="$t('approval.permissionDenied')"
      />
    </v-card>

    <v-card v-else-if="errorMessage" class="approval-state-card">
      <v-alert type="error" variant="tonal" density="compact" class="mb-3">
        {{ errorMessage }}
      </v-alert>
      <div class="approval-state-actions">
        <v-btn color="primary" :loading="loading" @click="loadPage">
          {{ $t('common.actions.retry') }}
        </v-btn>
      </div>
    </v-card>

    <v-card v-else-if="loaded && !pendingItems.length" class="approval-state-card">
      <v-empty-state
        icon="mdi-check-all"
        :title="$t('approval.empty.title')"
        :text="$t('approval.empty.text')"
      />
    </v-card>

    <v-card v-else-if="pendingItems.length" flat class="approval-list">
      <v-list density="compact" class="approval-items">
        <template v-for="item in pendingItems" :key="item.uuid">
          <v-list-item @click="openDetail(item)">
            <template #prepend>
              <v-avatar :color="dangerColor(item)" size="32">
                <v-icon :icon="dangerIcon(item)" />
              </v-avatar>
            </template>
            <v-list-item-title class="approval-item-title">
              <span>{{ subjectLabel(item) }}</span>
              <v-chip size="x-small" :color="dangerColor(item)" variant="tonal">
                {{ item.danger_level_name }}
              </v-chip>
              <v-chip v-if="item.requires_step_up" size="x-small" color="warning" variant="tonal">
                {{ $t('approval.stepUp.required') }}
              </v-chip>
            </v-list-item-title>
            <v-list-item-subtitle class="approval-item-subtitle">
              <span>{{ truncate(item.reason, 64) }}</span>
            </v-list-item-subtitle>
            <template #append>
              <div class="approval-item-actions" @click.stop>
                <v-btn size="small" color="success" :loading="actingUuid === item.uuid" @click="startApprove(item)">
                  {{ $t('approval.actions.approve') }}
                </v-btn>
                <v-btn size="small" variant="tonal" color="error" :loading="actingUuid === item.uuid" @click="startReject(item)">
                  {{ $t('approval.actions.reject') }}
                </v-btn>
              </div>
            </template>
          </v-list-item>
          <v-divider v-if="item !== pendingItems[pendingItems.length - 1]" />
        </template>
      </v-list>
    </v-card>

    <v-skeleton-loader v-if="loading && !errorMessage && !permissionDenied" type="table" height="200" />

    <v-navigation-drawer v-model="detailOpen" right temporary width="480" class="approval-detail-drawer">
      <div v-if="detailItem" class="approval-detail-heading">
        <v-icon :icon="dangerIcon(detailItem)" :color="dangerColor(detailItem)" />
        <span>{{ $t('approval.detail.title') }}</span>
      </div>
      <div v-if="detailItem" class="approval-detail-body">
        <section class="approval-detail-section">
          <h3>{{ $t('approval.detail.summary') }}</h3>
          <div class="approval-kv">
            <span>{{ $t('approval.detail.subject') }}</span>
            <strong>{{ subjectLabel(detailItem) }}</strong>
            <span>{{ $t('approval.detail.dangerLevel') }}</span>
            <v-chip size="x-small" :color="dangerColor(detailItem)" variant="tonal">
              {{ detailItem.danger_level_name }}
            </v-chip>
            <span>{{ $t('approval.detail.reviewers') }}</span>
            <strong>{{ detailItem.reviewers.length }} / {{ detailItem.required_reviewers }}</strong>
            <span>{{ $t('approval.detail.createdAt') }}</span>
            <strong>{{ formatTime(detailItem.created_at) }}</strong>
          </div>
        </section>

        <section class="approval-detail-section">
          <h3>{{ $t('approval.detail.reason') }}</h3>
          <pre class="approval-pre">{{ detailItem.reason }}</pre>
        </section>

        <section v-if="detailItem.ai_explanation" class="approval-detail-section">
          <h3>{{ $t('approval.detail.aiRisk') }}</h3>
          <div v-if="detailItem.ai_risk_score != null" class="approval-ai-score">
            <span>{{ $t('approval.detail.aiScore') }}</span>
            <strong>{{ detailItem.ai_risk_score }}</strong>
          </div>
          <div v-if="detailItem.ai_risk_categories.length" class="approval-ai-tags">
            <v-chip v-for="tag in detailItem.ai_risk_categories" :key="tag" size="x-small" variant="tonal">
              {{ tag }}
            </v-chip>
          </div>
          <pre class="approval-pre">{{ detailItem.ai_explanation }}</pre>
        </section>

        <section class="approval-detail-section">
          <h3>{{ $t('approval.detail.history') }}</h3>
          <div v-if="detailItem.reviewers.length" class="approval-reviewer-list">
            <div v-for="rv in detailItem.reviewers" :key="rv.reviewer_id" class="approval-reviewer-row">
              <v-icon :icon="reviewerIcon(rv)" size="small" :color="reviewerColor(rv)" />
              <span>{{ $t('approval.detail.reviewer', { id: rv.reviewer_id }) }}</span>
              <span v-if="rv.note">{{ rv.note }}</span>
            </div>
          </div>
          <p v-else class="approval-muted">{{ $t('approval.detail.noReviewerYet') }}</p>
        </section>

        <section class="approval-detail-actions">
          <v-tooltip :text="$t('approval.actions.confirmReject')">
            <template #activator="{ props }">
              <v-btn
                color="error" variant="tonal" :loading="actingUuid === detailItem.uuid"
                v-bind="props" @click="startReject(detailItem)"
              >
                {{ $t('approval.actions.reject') }}
              </v-btn>
            </template>
          </v-tooltip>
          <v-btn
            color="success" :loading="actingUuid === detailItem.uuid"
            @click="startApprove(detailItem)"
          >
            {{ $t('approval.actions.approve') }}
          </v-btn>
        </section>
      </div>
    </v-navigation-drawer>

    <!-- 拒绝确认（危险操作二次确认） -->
    <v-dialog v-model="rejectOpen" max-width="440">
      <v-card v-if="rejectTarget">
        <v-card-title class="approval-dialog-title">
          <v-icon icon="mdi-close-circle" color="error" class="mr-2" />
          {{ $t('approval.reject.title') }}
        </v-card-title>
        <v-card-text>
          <p class="approval-dialog-scope">
            {{ $t('approval.reject.scope', { subject: subjectLabel(rejectTarget) }) }}
          </p>
          <p class="approval-muted">{{ $t('approval.reject.description') }}</p>
          <v-text-field
            v-model="rejectNote"
            :label="$t('approval.actions.noteLabel')"
            :placeholder="$t('approval.actions.notePlaceholder')"
            rows="2" auto-grow density="comfortable"
            :max-length="256"
            persistent-counter
          />
        </v-card-text>
        <v-card-actions class="approval-dialog-actions">
          <v-btn variant="text" @click="rejectOpen = false">
            {{ $t('common.actions.cancel') }}
          </v-btn>
          <v-btn color="error" :loading="actingUuid === rejectTarget.uuid" @click="submitReject">
            {{ $t('approval.actions.confirmReject') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- 二次验证（step-up）：批准后落库前需二次验证 -->
    <v-dialog v-model="stepUpOpen" max-width="440">
      <v-card v-if="stepUpTarget">
        <v-card-title class="approval-dialog-title">
          <v-icon icon="mdi-shield-check" color="warning" class="mr-2" />
          {{ $t('approval.stepUp.title') }}
        </v-card-title>
        <v-card-text>
          <p class="approval-muted">{{ $t('approval.stepUp.description') }}</p>
          <p v-if="stepUpBlocked || stepUpOptionalUnbound" class="approval-stepup-warning">
            {{ stepUpBlockedReason }}
          </p>
          <p v-else-if="stepUpTrustActive" class="approval-muted">
            {{ $t('approval.stepUp.trustActiveNotice') }}
          </p>
          <template v-else>
            <v-select
              v-model="stepUpMethod"
              :items="twoFactorProviders.map((p) => ({ value: p.id, title: String(p.name || p.id) }))"
              :label="$t('approval.stepUp.methodLabel')"
              density="comfortable"
              hide-details
            />
            <v-text-field
              v-model="stepUpCode"
              :label="$t('approval.stepUp.codeLabel')"
              type="password" density="comfortable" hide-details
              autocomplete="one-time-code"
            />
            <v-select
              v-model="stepUpTrustSeconds"
              :items="trustOptions"
              :label="$t('approval.stepUp.trustLabel')"
              density="comfortable" hide-details
            />
          </template>
          <p v-if="stepUpError" class="approval-stepup-error">{{ stepUpError }}</p>
        </v-card-text>
        <v-card-actions class="approval-dialog-actions">
          <v-btn variant="text" @click="stepUpOpen = false">
            {{ $t('common.actions.cancel') }}
          </v-btn>
          <v-btn
            color="success"
            :loading="actingUuid === stepUpTarget.uuid"
            :disabled="!!stepUpBlocked || (!stepUpOptionalUnbound && !stepUpTrustActive && !stepUpCode)"
            @click="submitStepUp"
          >
            {{ $t('approval.actions.confirmApprove') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Message from '@/scripts/utils/message'
import {
  type ApprovalRequestItem,
  approveApproval,
  fetchPendingApprovals,
  fetchTwoFactorProviders,
  fetchTwoFactorState,
  rejectApproval,
} from '@/shared/api/approvals'

const { t } = useI18n()

const pendingItems = ref<ApprovalRequestItem[]>([])
const loading = ref(false)
const loaded = ref(false)
const errorMessage = ref('')
const permissionDenied = ref(false)
/** 请求序列保护：旧响应不得覆盖新状态。 */
let requestSeq = 0
/** 可见性节流的 30s 轻量刷新（审批是低频事件，优先于 SSE 的兜底手段）。 */
let pollTimer: ReturnType<typeof setInterval> | null = null
const POLL_INTERVAL_MS = 30_000

const detailOpen = ref(false)
const detailItem = ref<ApprovalRequestItem | null>(null)

const rejectOpen = ref(false)
const rejectTarget = ref<ApprovalRequestItem | null>(null)
const rejectNote = ref('')

const stepUpOpen = ref(false)
const stepUpTarget = ref<ApprovalRequestItem | null>(null)
const stepUpMethod = ref('')
const stepUpCode = ref('')
const stepUpTrustSeconds = ref<number>(0)
const stepUpError = ref('')
const stepUpBlocked = ref(false)
const stepUpOptionalUnbound = ref(false)
const stepUpTrustActive = ref(false)
const stepUpBlockedReason = ref('')
const twoFactorProviders = ref<{ id: string; name?: string }[]>([])

const actingUuid = ref('')

const trustOptions = computed(() => [
  { value: 0, title: t('approval.stepUp.trustOptions.once') },
  { value: 300, title: t('approval.stepUp.trustOptions.fiveMinutes') },
  { value: 3600, title: t('approval.stepUp.trustOptions.oneHour') },
])

function formatTime(value: string | null): string {
  if (!value) return '-'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

function truncate(text: string, max: number): string {
  if (!text) return ''
  return text.length > max ? `${text.slice(0, max)}…` : text
}

function subjectLabel(item: ApprovalRequestItem): string {
  const key = `approval.subjects.${item.subject_type.replace(/\./g, '_')}`
  const label = t(key, { name: item.subject_id })
  return label !== key ? label : item.subject_type
}

function dangerColor(item: ApprovalRequestItem): string {
  if (item.danger_level >= 3) return 'error'
  if (item.danger_level === 2) return 'warning'
  return 'info'
}

function dangerIcon(item: ApprovalRequestItem): string {
  if (item.danger_level >= 3) return 'mdi-alert-octagon'
  if (item.danger_level === 2) return 'mdi-alert'
  return 'mdi-shield-check-outline'
}

function reviewerIcon(rv: { approved: boolean | null }): string {
  if (rv.approved === true) return 'mdi-check-circle'
  if (rv.approved === false) return 'mdi-close-circle'
  return 'mdi-clock-outline'
}

function reviewerColor(rv: { approved: boolean | null }): string {
  if (rv.approved === true) return 'success'
  if (rv.approved === false) return 'error'
  return 'info'
}

function openDetail(item: ApprovalRequestItem): void {
  detailItem.value = item
  detailOpen.value = true
}

async function loadPage(): Promise<void> {
  const seq = ++requestSeq
  loading.value = true
  if (loaded.value) errorMessage.value = ''
  try {
    const items = await fetchPendingApprovals()
    if (seq !== requestSeq) return
    pendingItems.value = items
    loaded.value = true
    permissionDenied.value = false
  } catch (error) {
    if (seq !== requestSeq) return
    const status = (error as { response?: { status?: number } })?.response?.status
    if (status === 403) {
      permissionDenied.value = true
      loaded.value = true
      return
    }
    errorMessage.value = t('common.feedback.operationFailed')
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

async function startApprove(item: ApprovalRequestItem): Promise<void> {
  if (actingUuid.value) return
  if (item.requires_step_up) {
    await openStepUp(item)
    return
  }
  await submitDecision(item)
}

async function openStepUp(item: ApprovalRequestItem): Promise<void> {
  stepUpTarget.value = item
  stepUpCode.value = ''
  stepUpTrustSeconds.value = 0
  stepUpError.value = ''
  stepUpBlocked.value = false
  stepUpOptionalUnbound.value = false
  stepUpTrustActive.value = false
  stepUpBlockedReason.value = ''
  stepUpOpen.value = true
  try {
    const [state, providers] = await Promise.all([fetchTwoFactorState(), fetchTwoFactorProviders()])
    if (stepUpTarget.value?.uuid !== item.uuid) return
    twoFactorProviders.value = providers
    if (providers.length) stepUpMethod.value = twoFactorProviders.value[0].id
    if (Number(state?.trust_remaining || 0) > 0) {
      stepUpTrustActive.value = true
    } else if (!state?.enabled || !state.bound) {
      if (item.step_up_allows_unbound) {
        stepUpOptionalUnbound.value = true
        stepUpBlockedReason.value = t('approval.stepUp.optionalUnboundWarning')
      } else {
        stepUpBlocked.value = true
        stepUpBlockedReason.value = t('approval.stepUp.unbound')
      }
    }
  } catch {
    if (stepUpTarget.value?.uuid !== item.uuid) return
    stepUpBlocked.value = true
    stepUpBlockedReason.value = t('approval.stepUp.stateLoadFailed')
  }
}

async function submitStepUp(): Promise<void> {
  const item = stepUpTarget.value
  if (!item || actingUuid.value) return
  actingUuid.value = item.uuid
  stepUpError.value = ''
  try {
    await approveApproval(item.uuid, {
      note: '',
      two_factor_code: stepUpCode.value,
      two_factor_method: stepUpMethod.value,
      trust_seconds: stepUpTrustSeconds.value,
    })
    stepUpOpen.value = false
    detailOpen.value = false
    Message.showSuccess(null, t('approval.feedback.approved'))
    await loadPage()
  } catch (error) {
    if (stepUpTarget.value?.uuid === item.uuid) {
      stepUpError.value = t('approval.feedback.approveFailed')
    }
    console.error('[Approval] step-up approve failed', error)
  } finally {
    if (actingUuid.value === item.uuid) actingUuid.value = ''
  }
}

function startReject(item: ApprovalRequestItem): void {
  if (actingUuid.value) return
  rejectTarget.value = item
  rejectNote.value = ''
  rejectOpen.value = true
}

async function submitDecision(item: ApprovalRequestItem): Promise<void> {
  if (actingUuid.value) return
  actingUuid.value = item.uuid
  try {
    await approveApproval(item.uuid, { note: '' })
    detailOpen.value = false
    Message.showSuccess(null, t('approval.feedback.approved'))
    await loadPage()
  } catch (error) {
    Message.showApiError(null, error)
    console.error('[Approval] decision failed', error)
  } finally {
    if (actingUuid.value === item.uuid) actingUuid.value = ''
  }
}

async function submitReject(): Promise<void> {
  const item = rejectTarget.value
  if (!item || actingUuid.value) return
  actingUuid.value = item.uuid
  try {
    await rejectApproval(item.uuid, { note: rejectNote.value })
    rejectOpen.value = false
    detailOpen.value = false
    Message.showSuccess(null, t('approval.feedback.rejected'))
    await loadPage()
  } catch (error) {
    Message.showApiError(null, error)
    console.error('[Approval] reject failed', error)
  } finally {
    if (actingUuid.value === item.uuid) actingUuid.value = ''
  }
}

function startPolling(): void {
  pollTimer = setInterval(() => {
    if (document.visibilityState !== 'visible') return
    void loadPage()
  }, POLL_INTERVAL_MS)
}

onMounted(() => {
  void loadPage()
  startPolling()
})

onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer)
  pollTimer = null
})
</script>

<style scoped>
.approval-subtitle {
  margin: 4px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.7);
  font-size: 13px;
}
.approval-state-card {
  border-radius: var(--sm-radius, 8px);
}
.approval-state-actions {
  display: flex;
  justify-content: center;
  padding-bottom: 8px;
}
.approval-list {
  border-radius: var(--sm-radius, 8px);
  overflow: hidden;
}
.approval-items {
  padding: 0;
}
.approval-item-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 500;
}
.approval-item-subtitle {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}
.approval-item-expiry {
  opacity: 0.7;
}
.approval-item-actions {
  display: flex;
  gap: 8px;
}
.approval-detail-heading {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 16px 16px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
}
.approval-detail-body {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.approval-detail-section h3 {
  margin: 0 0 8px;
  font-size: 0.85rem;
  font-weight: 600;
}
.approval-kv {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 6px 12px;
  align-items: center;
  font-size: 0.85rem;
}
.approval-kv span {
  color: rgba(var(--v-theme-on-surface), 0.65);
}
.approval-pre {
  margin: 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 0.82rem;
  max-height: 220px;
  overflow: auto;
}
.approval-ai-score {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.approval-ai-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}
.approval-reviewer-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.approval-reviewer-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.85rem;
}
.approval-muted {
  margin: 0;
  font-size: 0.82rem;
  color: rgba(var(--v-theme-on-surface), 0.55);
}
.approval-detail-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
}
.approval-dialog-title {
  display: flex;
  align-items: center;
  font-size: 1rem;
}
.approval-dialog-title .mr-2 {
  margin-right: 8px;
}
.approval-dialog-scope {
  margin: 0 0 4px;
  font-size: 0.9rem;
  word-break: break-word;
}
.approval-dialog-actions {
  justify-content: flex-end;
}
.approval-stepup-warning {
  margin: 8px 0 0;
  color: rgba(var(--v-theme-warning), 1);
  font-size: 0.85rem;
}
.approval-stepup-error {
  margin: 8px 0 0;
  color: rgba(var(--v-theme-error), 1);
  font-size: 0.85rem;
}
</style>
