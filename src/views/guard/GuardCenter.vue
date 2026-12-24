<template>
  <v-container fluid class="guard-center pa-4 pa-md-6">
    <div class="d-flex flex-wrap align-center justify-space-between ga-3 mb-4">
      <div>
        <h1 class="text-h5 font-weight-medium">{{ t('guard.title') }}</h1>
        <div class="text-body-2 text-medium-emphasis">{{ t('guard.subtitle') }}</div>
      </div>
      <v-btn variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="reload">
        {{ t('common.actions.refresh') }}
      </v-btn>
    </div>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-4" closable @click:close="error = ''">
      {{ error }}
    </v-alert>

    <v-tabs v-model="tab" color="primary" show-arrows>
      <v-tab v-for="item in tabs" :key="item.value" :value="item.value">
        <v-icon start>{{ item.icon }}</v-icon>
        {{ t(item.labelKey) }}
      </v-tab>
    </v-tabs>

    <v-window v-model="tab" class="mt-4">
      <v-window-item v-for="item in tabs" :key="item.value" :value="item.value">
        <template v-if="item.value === 'grants'">
          <v-data-table-server
            class="sm-list-table--page"
            :headers="grantHeaders"
            :items="grants"
            :items-length="grants.length"
            hide-no-data
            item-value="id"
            no-data-text=""
            :items-per-page="50"
            hide-default-footer
          >
            <template #thead="{ columns, items: visibleRows }">
              <AppTableState
                :columns="columns"
                :empty="visibleRows.length === 0"
                :loading="loading"
                :rows="4"
                icon="mdi-shield-check-outline"
                :title="t('guard.empty.grants')"
              />
            </template>
            <template #[`item.kind_id`]="{ item }">
              <span class="text-body-2">{{ kindLabel(item.kind_id) }}</span>
            </template>
            <template #[`item.scope`]="{ item }">
              <span class="text-body-2">{{ item.scope_kind ? `${item.scope_kind}:${item.scope_id}` : t('guard.grants.allScopes') }}</span>
            </template>
            <template #[`item.lifetime`]="{ item }">
              <v-chip size="small" variant="tonal">{{ t(`guard.grants.lifetime.${item.lifetime}`) }}</v-chip>
            </template>
            <template #[`item.actions`]="{ item }">
              <v-btn
                v-if="canManageGrants"
                size="small"
                color="error"
                variant="text"
                prepend-icon="mdi-cancel"
                @click="revokeGrant(item)"
              >
                {{ t('guard.grants.revoke') }}
              </v-btn>
            </template>
          </v-data-table-server>
        </template>

        <template v-else-if="item.value === 'confirmations'">
          <v-data-table-server
            class="sm-list-table--page"
            :headers="confirmationHeaders"
            :items="confirmations"
            :items-length="confirmations.length"
            hide-no-data
            item-value="id"
            no-data-text=""
            :items-per-page="50"
            hide-default-footer
          >
            <template #thead="{ columns, items: visibleRows }">
              <AppTableState
                :columns="columns"
                :empty="visibleRows.length === 0"
                :loading="loading"
                :rows="4"
                icon="mdi-check-decagram-outline"
                :title="t('guard.empty.confirmations')"
              />
            </template>
            <template #[`item.status`]="{ item }">
              <v-chip size="small" :color="statusColor(item.status)" variant="tonal">{{ t(`guard.status.${item.status}`) }}</v-chip>
            </template>
            <template #[`item.created_at`]="{ item }">
              {{ formatTime(item.created_at) }}
              <div v-if="item.status === 'challenged' && item.challenge_expires_at" class="text-caption">
                {{ t('guard.confirmBy', { time: formatTime(item.challenge_expires_at) }) }}
              </div>
            </template>
            <template #[`item.actions`]="{ item }">
              <v-btn
                v-if="item.can_reissue"
                variant="text"
                size="small"
                color="primary"
                :loading="reissuingConfirmation === item.id"
                :disabled="Boolean(reissuingConfirmation || cancellingConfirmation)"
                @click="reissueConfirmation(item)"
              >
                {{ t('guard.reissueLink') }}
              </v-btn>
              <v-btn
                v-if="item.can_cancel"
                variant="text"
                size="small"
                :loading="cancellingConfirmation === item.id"
                :disabled="Boolean(cancellingConfirmation || reissuingConfirmation)"
                @click="cancelConfirmation(item)"
              >
                {{ t('common.actions.cancel') }}
              </v-btn>
            </template>
          </v-data-table-server>
        </template>

        <template v-else>
          <div v-if="selectedRequests.length" class="d-flex align-center ga-2 mb-3">
            <span class="text-body-2">{{ t('guard.batch.selected', { count: selectedRequests.length }) }}</span>
            <v-btn size="small" color="success" variant="tonal" @click="openBatchVote('approve')">
              {{ t('guard.actions.batchApprove') }}
            </v-btn>
            <v-btn size="small" color="error" variant="tonal" @click="openBatchVote('reject')">
              {{ t('guard.actions.batchReject') }}
            </v-btn>
          </div>
          <v-data-table-server
            class="sm-list-table--page"
            v-model:page="page"
            v-model:items-per-page="pageSize"
            v-model="selectedRequests"
            :headers="requestHeaders"
            :items="requests"
            :items-length="total"
            :hide-default-footer="total === 0"
            hide-no-data
            item-value="id"
            show-select
            no-data-text=""
            :items-per-page-options="[10, 20, 50]"
            @update:options="loadRequests"
          >
            <template #thead="{ columns, items: visibleRows }">
              <AppTableState
                :columns="columns"
                :empty="visibleRows.length === 0"
                :loading="loading"
                :rows="5"
                icon="mdi-inbox-outline"
                :title="t('guard.empty.requests')"
              />
            </template>
            <template #[`item.summary`]="{ item }">
              <div class="d-flex flex-column">
                <span class="text-body-2">{{ item.summary || kindLabel(item.kind_id, item.kind_labels) }}</span>
                <span v-if="item.summary" class="text-caption text-medium-emphasis">{{ kindLabel(item.kind_id, item.kind_labels) }}</span>
              </div>
            </template>
            <template #[`item.risk`]="{ item }">
              <v-chip size="small" :color="riskColor(item.risk)" variant="tonal">{{ riskLabel(item.risk) }}</v-chip>
            </template>
            <template #[`item.status`]="{ item }">
              <v-chip size="small" :color="statusColor(item.status)" variant="tonal">{{ t(`guard.status.${item.status}`) }}</v-chip>
            </template>
            <template #[`item.current_stage`]="{ item }">
              <span class="text-body-2">{{ item.current_stage + 1 }} / {{ item.stages.length || 1 }}</span>
            </template>
            <template #[`item.created_at`]="{ item }">{{ formatTime(item.created_at) }}</template>
            <template #[`item.actions`]="{ item }">
              <div class="d-flex align-center justify-end ga-1">
                <v-btn size="small" variant="text" prepend-icon="mdi-eye-outline" @click="openDetail(item)">
                  {{ t('common.actions.detail') }}
                </v-btn>
                <v-menu v-if="canAct(item)">
                  <template #activator="{ props }">
                    <v-btn size="small" variant="text" icon="mdi-dots-vertical" v-bind="props" />
                  </template>
                  <v-list density="compact">
                    <v-list-item prepend-icon="mdi-check" :title="t('guard.actions.approve')" @click="openVote(item, 'approve')" />
                    <v-list-item prepend-icon="mdi-close" :title="t('guard.actions.reject')" @click="openVote(item, 'reject')" />
                    <v-list-item prepend-icon="mdi-account-switch" :title="t('guard.actions.transfer')" @click="openTransfer(item)" />
                    <v-list-item prepend-icon="mdi-account-plus" :title="t('guard.actions.cosign')" @click="openCosign(item)" />
                    <v-list-item prepend-icon="mdi-pencil-box-outline" :title="t('guard.actions.revise')" @click="openRevise(item)" />
                    <v-list-item prepend-icon="mdi-cancel" :title="t('guard.actions.withdraw')" @click="withdraw(item)" />
                    <v-list-item prepend-icon="mdi-bell-ring-outline" :title="t('guard.actions.nudge')" @click="nudge(item)" />
                  </v-list>
                </v-menu>
              </div>
            </template>
          </v-data-table-server>
        </template>
      </v-window-item>
    </v-window>

    <v-navigation-drawer v-model="detailOpen" location="right" temporary :width="640">
      <div v-if="detail" class="pa-5">
        <div class="d-flex align-center justify-space-between ga-3 mb-2">
          <div class="text-subtitle-1 font-weight-bold">{{ t('guard.detail.title') }}</div>
          <v-btn icon="mdi-close" variant="text" @click="detailOpen = false" />
        </div>

        <GuardApprovalDetail
          :request="detail"
          :kind-label="kindLabel(detail.kind_id, detail.kind_labels)"
          class="mb-4"
        />

        <div v-if="detail.comments?.length" class="mb-4">
          <div class="text-subtitle-2 mb-2">{{ t('guard.detail.comments') }}</div>
          <v-list density="compact" lines="two">
            <v-list-item v-for="commentItem in detail.comments" :key="commentItem.id">
              <v-list-item-title>{{ commentItem.author_name || t('guard.detail.user', { id: commentItem.author_id }) }}</v-list-item-title>
              <v-list-item-subtitle>{{ commentItem.body }}</v-list-item-subtitle>
            </v-list-item>
          </v-list>
        </div>

        <v-textarea v-model="commentBody" :label="t('guard.detail.comment')" rows="2" auto-grow variant="outlined" />
        <div class="d-flex justify-end mb-4">
          <v-btn variant="tonal" :disabled="!commentBody.trim()" @click="submitComment">{{ t('guard.actions.comment') }}</v-btn>
        </div>

        <div class="d-flex flex-wrap ga-2">
          <v-btn v-if="canAct(detail)" color="success" prepend-icon="mdi-check" @click="openVote(detail, 'approve')">
            {{ t('guard.actions.approve') }}
          </v-btn>
          <v-btn v-if="canAct(detail)" color="error" variant="tonal" prepend-icon="mdi-close" @click="openVote(detail, 'reject')">
            {{ t('guard.actions.reject') }}
          </v-btn>
          <v-btn v-if="canAct(detail)" variant="tonal" prepend-icon="mdi-account-switch" @click="openTransfer(detail)">
            {{ t('guard.actions.transfer') }}
          </v-btn>
          <v-btn v-if="canAct(detail)" variant="tonal" prepend-icon="mdi-account-plus" @click="openCosign(detail)">
            {{ t('guard.actions.cosign') }}
          </v-btn>
          <v-btn v-if="canAct(detail)" variant="tonal" prepend-icon="mdi-pencil-box-outline" @click="openRevise(detail)">
            {{ t('guard.actions.revise') }}
          </v-btn>
          <v-btn v-if="canWithdraw(detail)" variant="tonal" prepend-icon="mdi-cancel" @click="withdraw(detail)">
            {{ t('guard.actions.withdraw') }}
          </v-btn>
          <v-btn v-if="canWithdraw(detail)" variant="tonal" prepend-icon="mdi-bell-ring-outline" @click="nudge(detail)">
            {{ t('guard.actions.nudge') }}
          </v-btn>
          <v-btn v-if="canBreakGlass(detail)" color="error" variant="tonal" prepend-icon="mdi-alert-octagon-outline" @click="openBreakGlass(detail)">
            {{ t('guard.actions.breakGlass') }}
          </v-btn>
        </div>
      </div>
    </v-navigation-drawer>

    <v-dialog v-model="voteOpen" max-width="520" persistent>
      <v-card>
        <v-card-title>{{ t('guard.vote.title') }}</v-card-title>
        <v-card-text>
          <v-alert v-if="voteError" type="error" variant="tonal" class="mb-3">{{ voteError }}</v-alert>
          <v-textarea v-model="voteNote" :label="t('guard.vote.note')" rows="2" auto-grow variant="outlined" />
          <v-select
            v-if="voteNeedsStepUp"
            v-model="stepUpMethod"
            :items="stepUpMethods"
            :label="t('guard.vote.stepUpMethod')"
            variant="outlined"
            class="mt-3"
          />
          <v-text-field
            v-if="voteNeedsStepUp"
            v-model="stepUpCode"
            :label="t('guard.vote.stepUpCode')"
            variant="outlined"
            autocomplete="one-time-code"
            class="mt-3"
          />
          <v-select
            v-model="grantLifetime"
            :items="grantLifetimeOptions"
            :label="t('guard.vote.grantLifetime')"
            variant="outlined"
            class="mt-3"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="voteOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="submitting" @click="submitVote">{{ t('common.actions.confirm') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="breakGlassOpen" max-width="520" persistent>
      <v-card>
        <v-card-title>{{ t('guard.breakGlass.title') }}</v-card-title>
        <v-card-text>
          <v-alert v-if="voteError" type="error" variant="tonal" class="mb-3">{{ voteError }}</v-alert>
          <v-textarea v-model="breakGlassReason" :label="t('guard.breakGlass.reason')" rows="3" variant="outlined" />
          <v-select v-model="stepUpMethod" :items="stepUpMethods" :label="t('guard.vote.stepUpMethod')" variant="outlined" class="mt-3" />
          <v-text-field v-model="stepUpCode" :label="t('guard.vote.stepUpCode')" variant="outlined" class="mt-3" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="breakGlassOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="error" :loading="submitting" @click="submitBreakGlass">{{ t('common.actions.confirm') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="assignOpen" max-width="520" persistent>
      <v-card>
        <v-card-title>{{ assignMode === 'transfer' ? t('guard.actions.transfer') : t('guard.actions.cosign') }}</v-card-title>
        <v-card-text>
          <v-alert v-if="voteError" type="error" variant="tonal" class="mb-3">{{ voteError }}</v-alert>
          <v-autocomplete
            v-model="assignUserId"
            :items="userOptions"
            :loading="userLoading"
            :label="t('guard.assign.user')"
            item-title="title"
            item-value="value"
            variant="outlined"
            @update:search="searchUsers"
          />
          <v-textarea v-model="assignNote" :label="t('guard.vote.note')" rows="2" auto-grow variant="outlined" class="mt-3" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="assignOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="submitting" :disabled="!assignUserId" @click="submitAssign">
            {{ t('common.actions.confirm') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="reviseOpen" max-width="640" persistent>
      <v-card>
        <v-card-title>{{ t('guard.actions.revise') }}</v-card-title>
        <v-card-text>
          <v-alert v-if="voteError" type="error" variant="tonal" class="mb-3">{{ voteError }}</v-alert>
          <GuardValueEditor v-model="revisePayloadValue" />
          <v-textarea v-model="reviseNote" :label="t('guard.vote.note')" rows="2" auto-grow variant="outlined" class="mt-3" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="reviseOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="submitting" @click="submitRevise">{{ t('common.actions.confirm') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-snackbar v-model="snackbar" :color="snackbarColor" timeout="3000">{{ snackbarText }}</v-snackbar>
  </v-container>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { hasPermission, useSessionUserStore } from '@/shared/session/user'
import AppTableState from '@/components/common/AppTableState.vue'
import {
  guardConfirmations,
  guardCancelConfirmation,
  guardReissueConfirmationLink,
  guardGrants,
  guardNudge,
  guardRequestDetail,
  guardRequests,
  guardRevokeGrant,
  guardVote,
  guardBatchVote,
  guardTransfer,
  guardCosign,
  guardRevise,
  guardCenterMeta,
  guardWithdraw,
  guardComment,
  guardBreakGlass,
  type GuardConfirmationItem,
  type GuardGrantItem,
  type GuardRequestItem,
} from '@/shared/api/guard'
import usersApi from '@/shared/api/users'
import GuardApprovalDetail from '@/features/guard-cards/surfaces/GuardApprovalDetail.vue'
import { resolveGuardKindLabel } from '@/features/guard-cards/core/kindLabel'
import GuardValueEditor from '@/views/guard/components/GuardValueEditor.vue'
import { useGuardRealtime } from '@/views/guard/composables/useGuardRealtime'

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

const { t, locale, te, tm, rt } = useI18n()
const route = useRoute()
const router = useRouter()

const allTabs = [
  { value: 'inbox', labelKey: 'guard.tabs.inbox', icon: 'mdi-inbox-outline' },
  { value: 'mine', labelKey: 'guard.tabs.mine', icon: 'mdi-send-outline' },
  { value: 'done', labelKey: 'guard.tabs.done', icon: 'mdi-check-all' },
  { value: 'review', labelKey: 'guard.tabs.review', icon: 'mdi-shield-search' },
  { value: 'history', labelKey: 'guard.tabs.history', icon: 'mdi-history' },
  { value: 'confirmations', labelKey: 'guard.tabs.confirmations', icon: 'mdi-check-decagram-outline' },
  { value: 'grants', labelKey: 'guard.tabs.grants', icon: 'mdi-key-chain' },
] as const

type TabValue = (typeof allTabs)[number]['value']

const preset = ref('')
const isPersonalPreset = computed(() => preset.value === 'personal')
const tabs = computed(() =>
  allTabs.filter((item) => {
    // 个人预设没有团队审批：不展示团队待办与阶段列，避免把确认记录
    // 误读成团队审批流。
    if (isPersonalPreset.value && ['inbox', 'mine', 'done', 'review'].includes(item.value)) {
      return false
    }
    if (item.value === 'review') {
      return hasPermission('guard.review_degraded')
    }
    return true
  }),
)
const currentUserId = computed(() => Number(useSessionUserStore().id) || 0)
const canManageGrants = computed(() => hasPermission('guard.grant.manage'))

useGuardRealtime(
  () => {
    void load()
  },
  () => hasPermission('guard.center.access'),
)

const tab = ref<TabValue>('inbox')
const loading = ref(false)
const error = ref('')
const requests = ref<GuardRequestItem[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const confirmations = ref<GuardConfirmationItem[]>([])
const cancellingConfirmation = ref('')
const reissuingConfirmation = ref('')
const grants = ref<GuardGrantItem[]>([])
let initialTabResolved = false
let disposed = false
let listRequest: AbortController | undefined
let detailRequest: AbortController | undefined

const detailOpen = ref(false)
const detail = ref<GuardRequestItem | null>(null)
const commentBody = ref('')

const voteOpen = ref(false)
const voteTarget = ref<GuardRequestItem | null>(null)
const voteDecision = ref<'approve' | 'reject' | 'changes'>('approve')
const voteNote = ref('')
const voteError = ref('')
const submitting = ref(false)
const stepUpCode = ref('')
const stepUpMethod = ref('totp')
const grantLifetime = ref('')
const selectedRequests = ref<string[]>([])
const batchTargets = ref<string[]>([])
const assignOpen = ref(false)
const assignMode = ref<'transfer' | 'cosign'>('transfer')
const assignTarget = ref<GuardRequestItem | null>(null)
const assignUserId = ref<number | null>(null)
const assignNote = ref('')
const userOptions = ref<Array<{ title: string; value: number }>>([])
const userLoading = ref(false)
const reviseOpen = ref(false)
const reviseTarget = ref<GuardRequestItem | null>(null)
const revisePayloadValue = shallowRef<JsonValue>({})
const reviseNote = ref('')
const stepUpMethods = [
  { title: t('guard.vote.method.totp'), value: 'totp' },
  { title: t('guard.vote.method.email'), value: 'email' },
]

const breakGlassOpen = ref(false)
const breakGlassTarget = ref<GuardRequestItem | null>(null)
const breakGlassReason = ref('')

const snackbar = ref(false)
const snackbarText = ref('')
const snackbarColor = ref('success')

const requestHeaders = computed(() => {
  const headers = [
    { title: t('guard.columns.summary'), key: 'summary', sortable: false },
    { title: t('guard.columns.risk'), key: 'risk', sortable: false },
    { title: t('guard.columns.status'), key: 'status', sortable: false },
  ]
  if (!isPersonalPreset.value) {
    headers.push({ title: t('guard.columns.stage'), key: 'current_stage', sortable: false })
  }
  return [
    ...headers,
    { title: t('guard.columns.createdAt'), key: 'created_at', sortable: false },
    { title: '', key: 'actions', sortable: false, align: 'end' as const },
  ]
})

const confirmationHeaders = computed(() => [
  { title: t('guard.columns.summary'), key: 'summary', sortable: false },
  { title: t('guard.columns.status'), key: 'status', sortable: false },
  { title: t('guard.columns.createdAt'), key: 'created_at', sortable: false },
  { title: '', key: 'actions', sortable: false, align: 'end' as const },
])

const grantHeaders = computed(() => [
  { title: t('guard.columns.kind'), key: 'kind_id', sortable: false },
  { title: t('guard.columns.scope'), key: 'scope', sortable: false },
  { title: t('guard.columns.lifetime'), key: 'lifetime', sortable: false },
  { title: t('guard.columns.hits'), key: 'hit_count', sortable: false },
  { title: '', key: 'actions', sortable: false, align: 'end' as const },
])

const voteNeedsStepUp = computed(() => (voteTarget.value?.risk ?? 0) >= 4)
const grantLifetimeOptions = computed(() => [
  { title: t('guard.grants.lifetime.none'), value: '' },
  { title: t('guard.grants.lifetime.once'), value: 'once' },
  { title: t('guard.grants.lifetime.session'), value: 'session' },
  { title: t('guard.grants.lifetime.until'), value: 'until' },
  { title: t('guard.grants.lifetime.forever'), value: 'forever' },
])

async function openRequestFromQuery(rawRequest: unknown) {
  const requestId = typeof rawRequest === 'string' ? rawRequest.trim() : ''
  if (!requestId) return
  const cached = requests.value.find((entry) => entry.id === requestId) ?? null
  await loadDetail(requestId, cached)
}

onMounted(async () => {
  const meta = await guardCenterMeta().catch(() => null)
  if (disposed) return
  if (meta) preset.value = meta.preset
  if (
    typeof route.query.confirmation === 'string'
    || route.query.tab === 'confirmations'
    || (preset.value === 'personal' && ['inbox', 'mine', 'done', 'review'].includes(tab.value))
  ) tab.value = 'confirmations'
  initialTabResolved = true
  await load()
  await openRequestFromQuery(route.query.request)
})

watch(() => route.query.request, (nextRequest, prevRequest) => {
  if (!initialTabResolved || nextRequest === prevRequest) return
  void openRequestFromQuery(nextRequest)
})

async function load() {
  if (tab.value === 'grants') {
    await loadGrants()
    return
  }
  if (tab.value === 'confirmations') {
    await loadConfirmations()
    return
  }
  await loadRequests()
}

function reload() {
  load()
}

watch(tab, () => {
  if (!initialTabResolved) return
  page.value = 1
  requests.value = []
  total.value = 0
  void load()
}, { flush: 'sync' })

async function cancelConfirmation(item: GuardConfirmationItem) {
  if (!item.can_cancel || cancellingConfirmation.value) return
  cancellingConfirmation.value = item.id
  try {
    await guardCancelConfirmation(item.id)
    await loadConfirmations()
  } catch (err) {
    notify(errorMessage(err), 'error')
  } finally {
    cancellingConfirmation.value = ''
  }
}

async function reissueConfirmation(item: GuardConfirmationItem) {
  if (!item.can_reissue || reissuingConfirmation.value) return
  reissuingConfirmation.value = item.id
  try {
    const result = await guardReissueConfirmationLink(item.id)
    if (result?.url) {
      await router.push(result.url)
    } else {
      notify(t('guard.reissueFailed'), 'error')
    }
  } catch (err) {
    notify(errorMessage(err), 'error')
  } finally {
    reissuingConfirmation.value = ''
  }
}

async function readList(read: (signal: AbortSignal) => Promise<() => void>) {
  if (disposed) return
  listRequest?.abort()
  const controller = new AbortController()
  listRequest = controller
  loading.value = true
  error.value = ''
  try {
    const apply = await read(controller.signal)
    if (!controller.signal.aborted) apply()
  } catch (err) {
    if (!controller.signal.aborted) error.value = errorMessage(err)
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}

async function loadRequests() {
  const box = tab.value
  if (box === 'grants' || box === 'confirmations') return
  await readList(async signal => {
    const data = await guardRequests({ box, page: page.value, pageSize: pageSize.value }, signal)
    return () => {
      requests.value = data.items
      total.value = data.total
    }
  })
}

async function loadConfirmations() {
  if (tab.value !== 'confirmations') return
  await readList(async signal => {
    const data = await guardConfirmations({ page: 1, pageSize: 100 }, signal)
    return () => { confirmations.value = data.items }
  })
}

async function loadGrants() {
  if (tab.value !== 'grants') return
  await readList(async signal => {
    const data = await guardGrants(signal)
    return () => { grants.value = data }
  })
}

async function openDetail(item: GuardRequestItem) {
  await loadDetail(item.id, item)
}

async function loadDetail(id: string, item: GuardRequestItem | null = null) {
  if (disposed) return
  detailRequest?.abort()
  const controller = new AbortController()
  detailRequest = controller
  detailOpen.value = true
  detail.value = item
  try {
    const result = await guardRequestDetail(id, controller.signal)
    if (!controller.signal.aborted) detail.value = result
  } catch (err) {
    if (!controller.signal.aborted) notify(errorMessage(err), 'error')
  }
}

watch(detailOpen, opened => { if (!opened) detailRequest?.abort() }, { flush: 'sync' })
onBeforeUnmount(() => {
  disposed = true
  listRequest?.abort()
  detailRequest?.abort()
})

function canAct(item: GuardRequestItem) {
  if (item.status !== 'pending') return false
  const stage = item.stages.find((entry) => entry.index === item.current_stage)
  if (!stage) return false
  return (
    stage.candidates.includes(currentUserId.value) ||
    stage.assignments.some((entry) => entry.active && entry.user_id === currentUserId.value)
  )
}

function canWithdraw(item: GuardRequestItem) {
  return item.requester_user_id === currentUserId.value &&
    (item.status === 'pending' || item.status === 'changes_requested')
}

function canBreakGlass(item: GuardRequestItem) {
  return hasPermission('guard.break_glass') && item.status === 'pending' && item.risk >= 3
}

function openVote(item: GuardRequestItem, decision: 'approve' | 'reject' | 'changes') {
  batchTargets.value = []
  voteTarget.value = item
  voteDecision.value = decision
  voteNote.value = ''
  voteError.value = ''
  stepUpCode.value = ''
  stepUpMethod.value = 'totp'
  grantLifetime.value = ''
  voteOpen.value = true
}

async function submitVote() {
  if (!voteTarget.value) return
  const isBatch = batchTargets.value.length > 0
  submitting.value = true
  voteError.value = ''
  try {
    if (isBatch) {
      await guardBatchVote({
        request_ids: batchTargets.value,
        decision: voteDecision.value,
        note: voteNote.value,
        step_up_code: stepUpCode.value || undefined,
        step_up_method: stepUpCode.value ? stepUpMethod.value : undefined,
        grant_lifetime: grantLifetime.value || undefined,
      })
      batchTargets.value = []
      selectedRequests.value = []
    } else {
      await guardVote(voteTarget.value.id, {
        decision: voteDecision.value,
        note: voteNote.value,
        step_up_code: stepUpCode.value || undefined,
        step_up_method: stepUpCode.value ? stepUpMethod.value : undefined,
        grant_lifetime: grantLifetime.value || undefined,
      })
    }
    voteOpen.value = false
    notify(t('guard.feedback.voted'))
    await loadRequests()
    if (!isBatch && detailOpen.value && detail.value?.id === voteTarget.value.id) {
      await loadDetail(voteTarget.value.id, detail.value)
    }
  } catch (err) {
    voteError.value = errorMessage(err)
  } finally {
    submitting.value = false
  }
}

function openBatchVote(decision: 'approve' | 'reject') {
  if (!selectedRequests.value.length) return
  batchTargets.value = [...selectedRequests.value]
  voteTarget.value = requests.value.find((item) => item.id === selectedRequests.value[0]) || null
  voteDecision.value = decision
  voteNote.value = ''
  voteError.value = ''
  stepUpCode.value = ''
  grantLifetime.value = ''
  voteOpen.value = true
}

async function searchUsers(search: string) {
  userLoading.value = true
  try {
    const response = await usersApi.getUserList(null, search, 1, 20) as { data?: unknown; list?: unknown[] }
    const payload = (
      response.data && typeof response.data === 'object'
        ? response.data
        : response
    ) as { list?: unknown[] }
    const rows = Array.isArray(payload.list) ? payload.list : []
    userOptions.value = rows.map((raw) => {
      const row = raw as { id?: number; uid?: number; userName?: string; realName?: string }
      return {
        title: String(row.realName || row.userName || row.id || row.uid || ''),
        value: Number(row.id || row.uid || 0),
      }
    }).filter((option) => option.value > 0)
  } catch (err) {
    notify(errorMessage(err), 'error')
  } finally {
    userLoading.value = false
  }
}

function openTransfer(item: GuardRequestItem) {
  assignTarget.value = item
  assignMode.value = 'transfer'
  assignUserId.value = null
  assignNote.value = ''
  voteError.value = ''
  assignOpen.value = true
  void searchUsers('')
}

function openCosign(item: GuardRequestItem) {
  assignTarget.value = item
  assignMode.value = 'cosign'
  assignUserId.value = null
  assignNote.value = ''
  voteError.value = ''
  assignOpen.value = true
  void searchUsers('')
}

async function submitAssign() {
  if (!assignTarget.value || !assignUserId.value) return
  submitting.value = true
  voteError.value = ''
  try {
    if (assignMode.value === 'transfer') {
      await guardTransfer(assignTarget.value.id, assignUserId.value, assignNote.value)
      notify(t('guard.feedback.transferred'))
    } else {
      await guardCosign(assignTarget.value.id, assignUserId.value)
      notify(t('guard.feedback.cosigned'))
    }
    assignOpen.value = false
    await loadRequests()
    if (detailOpen.value && detail.value?.id === assignTarget.value.id) {
      await loadDetail(assignTarget.value.id, detail.value)
    }
  } catch (err) {
    voteError.value = errorMessage(err)
  } finally {
    submitting.value = false
  }
}

function openRevise(item: GuardRequestItem) {
  reviseTarget.value = item
  const payload = item.payload
  revisePayloadValue.value = (
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? payload as JsonValue
      : {}
  )
  reviseNote.value = ''
  voteError.value = ''
  reviseOpen.value = true
}

async function submitRevise() {
  if (!reviseTarget.value) return
  if (
    revisePayloadValue.value === null
    || typeof revisePayloadValue.value !== 'object'
    || Array.isArray(revisePayloadValue.value)
  ) {
    voteError.value = t('guard.payload.rootObjectRequired')
    return
  }
  const payload = revisePayloadValue.value as Record<string, unknown>
  submitting.value = true
  voteError.value = ''
  try {
    await guardRevise(reviseTarget.value.id, payload, reviseNote.value)
    notify(t('guard.feedback.revised'))
    reviseOpen.value = false
    await loadRequests()
    if (detailOpen.value && detail.value?.id === reviseTarget.value.id) {
      await loadDetail(reviseTarget.value.id, detail.value)
    }
  } catch (err) {
    voteError.value = errorMessage(err)
  } finally {
    submitting.value = false
  }
}

async function withdraw(item: GuardRequestItem) {
  try {
    await guardWithdraw(item.id)
    notify(t('guard.feedback.withdrawn'))
    await loadRequests()
  } catch (err) {
    notify(errorMessage(err), 'error')
  }
}

async function nudge(item: GuardRequestItem) {
  try {
    await guardNudge(item.id)
    notify(t('guard.feedback.nudged'))
  } catch (err) {
    notify(errorMessage(err), 'error')
  }
}

async function submitComment() {
  if (!detail.value) return
  const id = detail.value.id
  try {
    await guardComment(id, commentBody.value)
    if (detailOpen.value && detail.value?.id === id) {
      commentBody.value = ''
      await loadDetail(id, detail.value)
    }
    notify(t('guard.feedback.commented'))
  } catch (err) {
    notify(errorMessage(err), 'error')
  }
}

function openBreakGlass(item: GuardRequestItem) {
  breakGlassTarget.value = item
  breakGlassReason.value = ''
  stepUpCode.value = ''
  stepUpMethod.value = 'totp'
  voteError.value = ''
  breakGlassOpen.value = true
}

async function submitBreakGlass() {
  if (!breakGlassTarget.value) return
  if (!breakGlassReason.value.trim() || !stepUpCode.value) {
    voteError.value = t('guard.breakGlass.required')
    return
  }
  submitting.value = true
  voteError.value = ''
  try {
    await guardBreakGlass(breakGlassTarget.value.id, {
      reason: breakGlassReason.value,
      step_up_code: stepUpCode.value,
      step_up_method: stepUpMethod.value,
    })
    breakGlassOpen.value = false
    notify(t('guard.feedback.breakGlass'))
    await loadRequests()
  } catch (err) {
    voteError.value = errorMessage(err)
  } finally {
    submitting.value = false
  }
}

async function revokeGrant(item: GuardGrantItem) {
  try {
    await guardRevokeGrant(item.id)
    notify(t('guard.feedback.grantRevoked'))
    await loadGrants()
  } catch (err) {
    notify(errorMessage(err), 'error')
  }
}

function riskLabel(risk: number) {
  return t(`guard.risk.${risk}`)
}

function kindLabel(kindId: string, labels?: Record<string, string>) {
  return resolveGuardKindLabel(kindId, labels, { t, locale, te, tm, rt })
}

function riskColor(risk: number) {
  return ['success', 'info', 'warning', 'deep-orange', 'error'][risk] ?? 'grey'
}

function statusColor(status: string) {
  if (['succeeded', 'approved', 'executed'].includes(status)) return 'success'
  if (['rejected', 'failed', 'errored', 'invalidated'].includes(status)) return 'error'
  if (['pending', 'assessing', 'dispatched', 'changes_requested'].includes(status)) return 'warning'
  return 'grey'
}

function formatTime(value: string | null) {
  if (!value) return '-'
  return new Date(value).toLocaleString()
}

function notify(text: string, color = 'success') {
  snackbarText.value = text
  snackbarColor.value = color
  snackbar.value = true
}

function errorMessage(err: unknown) {
  const response = (err as { response?: { data?: { detail?: string } } })?.response
  return response?.data?.detail || (err instanceof Error ? err.message : String(err))
}
</script>

<style scoped>
.guard-center {
  max-width: 1400px;
}
</style>
