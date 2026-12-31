<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  createPolicy,
  getPolicy,
  patchPolicy,
  type GatewayEntryKind,
  type GatewayEntryRule,
  type GatewayOutageMode,
  type GatewayPolicyItem,
  type GatewayProofKind,
  type GatewayTargetRule,
  type GatewayTransportKind,
  type PolicyCreatePayload,
  type PolicyPatchPayload,
} from '@/shared/api/pluginGateway'
import GuardConfirmDialog from '@/features/guard-cards/surfaces/GuardConfirmDialog.vue'
import { useGuard } from '@/views/guard/composables/useGuard'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'

const props = defineProps<{
  modelValue: boolean
  policy: GatewayPolicyItem | null
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', val: boolean): void
  (e: 'saved', item: GatewayPolicyItem): void
}>()

interface EditableEntryRule {
  kind: GatewayEntryKind
  binding: string
  hostOrZone: string
  label: string
  prefix: string
  tlsBinding: string
  trustedSameOrigin: boolean
  minTtl: string
  maxTtl: string
}

interface EditableTargetRule {
  binding: string
  transport: GatewayTransportKind
  proofKind: GatewayProofKind
  scheme: 'http' | 'https' | 'ws' | 'wss'
  allowedCidrsText: string
  portsText: string
  nodeScopeText: string
  allowedHostsText: string
  staticHost: string
  staticPort: string
  staticNodeUuid: string
}

const { t } = useI18n()
const { run, confirmOpen, confirmPreflight, completeConfirm, cancelConfirm } = useGuard()

const saving = ref(false)
const conflictDetected = ref(false)
const pendingApproval = ref(false)
const reloadingLatest = ref(false)

const form = reactive({
  ownerPluginId: '',
  service: '',
  expectedVersion: 1,
  enabled: true,
  allowPublic: false,
  outageMode: 'deny' as GatewayOutageMode,
  graceSeconds: 60,
  entryRules: [] as EditableEntryRule[],
  targetRules: [] as EditableTargetRule[],
})

const isEdit = computed(() => props.policy !== null)

function defaultEntryRule(): EditableEntryRule {
  return {
    kind: 'subdomain',
    binding: 'apps_zone',
    hostOrZone: 'apps.example.test',
    label: '',
    prefix: '/',
    tlsBinding: 'apps-wildcard',
    trustedSameOrigin: false,
    minTtl: '',
    maxTtl: '',
  }
}

function defaultTargetRule(): EditableTargetRule {
  return {
    binding: 'default_backend',
    transport: 'direct',
    proofKind: 'grant',
    scheme: 'http',
    allowedCidrsText: '127.0.0.1/32',
    portsText: '18080',
    nodeScopeText: '*',
    allowedHostsText: '',
    staticHost: '',
    staticPort: '',
    staticNodeUuid: '',
  }
}

function hydrateFromPolicy(item: GatewayPolicyItem | null): void {
  conflictDetected.value = false
  pendingApproval.value = false
  if (!item) {
    form.ownerPluginId = ''
    form.service = ''
    form.expectedVersion = 1
    form.enabled = true
    form.allowPublic = false
    form.outageMode = 'deny'
    form.graceSeconds = 60
    form.entryRules = [defaultEntryRule()]
    form.targetRules = [defaultTargetRule()]
    return
  }
  form.ownerPluginId = item.owner_plugin_id
  form.service = item.service
  form.expectedVersion = item.version
  form.enabled = item.enabled
  form.allowPublic = item.allow_public
  form.outageMode = item.outage_mode
  form.graceSeconds = item.grace_seconds ?? 60
  form.entryRules = (item.entry_rules || []).map((r) => ({
    kind: r.kind,
    binding: r.binding,
    hostOrZone: r.kind === 'subdomain' ? (r.zone || '') : (r.host || ''),
    label: r.label || '',
    prefix: r.prefix || '/',
    tlsBinding: r.tls_binding || '',
    trustedSameOrigin: Boolean(r.trusted_same_origin),
    minTtl: r.min_ttl_seconds !== undefined ? String(r.min_ttl_seconds) : '',
    maxTtl: r.max_ttl_seconds !== undefined ? String(r.max_ttl_seconds) : '',
  }))
  if (form.entryRules.length === 0) form.entryRules.push(defaultEntryRule())

  form.targetRules = (item.target_rules || []).map((r) => ({
    binding: r.binding,
    transport: r.transport,
    proofKind: r.proof_kind,
    scheme: r.scheme || 'http',
    allowedCidrsText: (r.allowed_cidrs || []).join(', '),
    portsText: (r.ports || []).map(String).join(', '),
    nodeScopeText: (r.node_scope || []).join(', '),
    allowedHostsText: (r.allowed_hosts || []).join(', '),
    staticHost: r.static_host || '',
    staticPort: r.static_port !== undefined ? String(r.static_port) : '',
    staticNodeUuid: r.static_node_uuid || '',
  }))
  if (form.targetRules.length === 0) form.targetRules.push(defaultTargetRule())
}

watch(
  () => [props.modelValue, props.policy] as const,
  ([open, item]) => {
    if (open) hydrateFromPolicy(item)
  },
  { immediate: true },
)

const hasFiniteTtlCap = computed(() =>
  form.entryRules.some((rule) => {
    const parsed = Number.parseInt(rule.maxTtl.trim(), 10)
    return Number.isInteger(parsed) && parsed > 0
  }),
)

const untilExpiryForbidden = computed(() => form.allowPublic && !hasFiniteTtlCap.value)

const hasPublicSameOriginPathViolation = computed(() =>
  form.allowPublic && form.entryRules.some((rule) => rule.kind === 'path' && rule.trustedSameOrigin),
)

watch(untilExpiryForbidden, (forbidden) => {
  if (forbidden && form.outageMode === 'until_expiry') {
    form.outageMode = 'deny'
  }
})

const outageModeItems = computed(() => [
  { title: t('pluginGateway.outageModes.deny'), value: 'deny', props: { disabled: false } },
  { title: t('pluginGateway.outageModes.grace'), value: 'grace', props: { disabled: false } },
  {
    title: t('pluginGateway.outageModes.until_expiry'),
    value: 'until_expiry',
    props: { disabled: untilExpiryForbidden.value },
  },
])

function splitCsv(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
}

function parsePorts(raw: string): Array<number | string> {
  return splitCsv(raw).map((token) => {
    if (/^\d+$/.test(token)) return Number.parseInt(token, 10)
    return token
  })
}

function buildEntryRulesPayload(): GatewayEntryRule[] {
  return form.entryRules.map((rule) => {
    const out: GatewayEntryRule = {
      kind: rule.kind,
      binding: rule.binding.trim(),
    }
    if (rule.kind === 'subdomain') {
      out.zone = rule.hostOrZone.trim()
      if (rule.label.trim()) out.label = rule.label.trim()
    } else {
      out.host = rule.hostOrZone.trim()
    }
    if (rule.kind === 'path' || (rule.prefix.trim() && rule.prefix.trim() !== '/')) {
      out.prefix = rule.prefix.trim() || '/'
    }
    if (rule.tlsBinding.trim()) {
      out.tls_binding = rule.tlsBinding.trim()
    }
    if (rule.kind === 'path' && rule.trustedSameOrigin) {
      out.trusted_same_origin = true
    }
    const minVal = Number.parseInt(rule.minTtl.trim(), 10)
    if (Number.isInteger(minVal) && minVal > 0) out.min_ttl_seconds = minVal
    const maxVal = Number.parseInt(rule.maxTtl.trim(), 10)
    if (Number.isInteger(maxVal) && maxVal > 0) out.max_ttl_seconds = maxVal
    return out
  })
}

function buildTargetRulesPayload(): GatewayTargetRule[] {
  return form.targetRules.map((rule) => {
    const out: GatewayTargetRule = {
      binding: rule.binding.trim(),
      transport: rule.transport,
      proof_kind: rule.proofKind,
      scheme: rule.scheme,
    }
    const cidrs = splitCsv(rule.allowedCidrsText)
    if (cidrs.length > 0) out.allowed_cidrs = cidrs
    const ports = parsePorts(rule.portsText)
    if (ports.length > 0) out.ports = ports
    if (rule.transport === 'node') {
      const scope = splitCsv(rule.nodeScopeText)
      out.node_scope = scope.length > 0 ? scope : ['*']
    }
    const hosts = splitCsv(rule.allowedHostsText)
    if (hosts.length > 0) out.allowed_hosts = hosts
    if (rule.staticHost.trim()) out.static_host = rule.staticHost.trim()
    if (rule.transport === 'node' && rule.staticNodeUuid.trim()) out.static_node_uuid = rule.staticNodeUuid.trim()
    const sp = Number.parseInt(rule.staticPort.trim(), 10)
    if (Number.isInteger(sp) && sp > 0) out.static_port = sp
    return out
  })
}

function addEntryRule(): void {
  form.entryRules.push(defaultEntryRule())
}

function removeEntryRule(index: number): void {
  if (form.entryRules.length > 1) form.entryRules.splice(index, 1)
}

function addTargetRule(): void {
  form.targetRules.push(defaultTargetRule())
}

function removeTargetRule(index: number): void {
  if (form.targetRules.length > 1) form.targetRules.splice(index, 1)
}

function makeIdempotencyKey(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10)
  return `${prefix}-${Date.now()}-${rand}`
}

async function reloadLatestVersion(): Promise<void> {
  if (!props.policy || reloadingLatest.value) return
  reloadingLatest.value = true
  try {
    const res = await getPolicy(props.policy.id)
    if (res?.data) {
      // 更新 expectedVersion 以消除 409 版本号落后，同时保留管理员当前正在编辑的规则输入
      form.expectedVersion = res.data.version
      conflictDetected.value = false
    }
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    reloadingLatest.value = false
  }
}

async function handleSubmit(): Promise<void> {
  if (saving.value || pendingApproval.value || hasPublicSameOriginPathViolation.value ||
      (form.outageMode === 'until_expiry' && untilExpiryForbidden.value)) return
  const pluginId = form.ownerPluginId.trim()
  const service = form.service.trim()
  if (!pluginId || !service) return

  saving.value = true
  conflictDetected.value = false
  pendingApproval.value = false

  const entryRules = buildEntryRulesPayload()
  const targetRules = buildTargetRulesPayload()
  const graceSeconds = form.outageMode === 'grace' ? Math.max(1, Math.min(3600, Number(form.graceSeconds) || 60)) : null
  const idempotencyKey = makeIdempotencyKey(isEdit.value ? 'pol-patch' : 'pol-create')

  // Freeze the full mutation before opening an asynchronous Guard dialog.
  const shared = {
    entry_rules: entryRules,
    target_rules: targetRules,
    allow_public: form.allowPublic,
    outage_mode: form.outageMode,
    grace_seconds: graceSeconds,
    enabled: form.enabled,
    idempotency_key: idempotencyKey,
  }
  const policyId = props.policy?.id ?? null
  const createPayload: PolicyCreatePayload = { owner_plugin_id: pluginId, service, ...shared }
  const patchPayload: PolicyPatchPayload = { expected_version: form.expectedVersion, ...shared }
  const guardPayload = {
    operation: policyId ? 'patch' : 'create',
    plugin_id: pluginId,
    service,
    allow_public: shared.allow_public,
    policy_id: policyId,
    mutation: policyId ? patchPayload : createPayload,
  }

  try {
    const submitWithReceipt = (receiptToken?: string) => policyId
      ? patchPolicy(policyId, patchPayload, receiptToken)
      : createPolicy(createPayload, receiptToken)

    const guardRes = await run({
      kind: 'plugin.gateway.policy_write',
      payload: guardPayload,
      submit: (receipt) => submitWithReceipt(receipt.token),
      submitPending: () => submitWithReceipt(),
    })

    if (guardRes.state === 'cancelled') return
    if (guardRes.state === 'pending_approval') {
      pendingApproval.value = true
      return
    }
    if (guardRes.state === 'denied') {
      throw new Error(guardRes.message)
    }
    const envelope = guardRes.value as { data: GatewayPolicyItem }
    message.showSuccess(null, t('pluginGateway.policies.dialog.saved'))
    emit('saved', envelope.data)
    emit('update:modelValue', false)
  } catch (error: unknown) {
    const httpStatus = (error as { response?: { status?: number } })?.response?.status
    if (httpStatus === 409) {
      // 409 冲突时完整保留当前输入，要求管理员显式加载最新版本后重试
      conflictDetected.value = true
      return
    }
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    saving.value = false
  }
}

function closeDialog(): void {
  if (saving.value) return
  emit('update:modelValue', false)
}
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    max-width="860"
    scrollable
    persistent
    @update:model-value="emit('update:modelValue', $event)"
  >
    <v-card data-testid="gateway-policy-dialog">
      <v-card-title class="d-flex align-center justify-space-between py-3 px-5">
        <span class="text-h6">
          {{
            isEdit
              ? $t('pluginGateway.policies.dialog.editTitle', { version: form.expectedVersion })
              : $t('pluginGateway.policies.dialog.createTitle')
          }}
        </span>
        <v-btn icon="mdi-close" variant="text" density="comfortable" :disabled="saving" @click="closeDialog" />
      </v-card-title>

      <v-divider />

      <v-card-text class="px-5 py-4">
        <v-alert
          v-if="conflictDetected"
          type="warning"
          variant="tonal"
          class="mb-4"
          data-testid="policy-conflict-banner"
        >
          <div class="d-flex flex-wrap align-center justify-space-between ga-2">
            <span>{{ $t('pluginGateway.policies.dialog.conflictBanner') }}</span>
            <v-btn
              v-if="isEdit"
              size="small"
              color="warning"
              variant="elevated"
              :loading="reloadingLatest"
              data-testid="policy-reload-latest-btn"
              @click="reloadLatestVersion"
            >
              {{ $t('pluginGateway.policies.dialog.reloadLatest') }}
            </v-btn>
          </div>
        </v-alert>

        <v-alert
          v-if="pendingApproval"
          type="info"
          variant="tonal"
          class="mb-4"
          role="status"
          data-testid="policy-pending-approval-banner"
        >
          {{ $t('pluginGateway.policies.dialog.pendingApprovalBanner') }}
        </v-alert>

        <v-alert
          v-if="hasPublicSameOriginPathViolation"
          type="error"
          variant="tonal"
          class="mb-4"
          data-testid="policy-public-same-origin-error"
        >
          {{ $t('pluginGateway.policies.dialog.publicSameOriginWarning') }}
        </v-alert>

        <div class="d-grid ga-3 mb-4 policy-grid-2">
          <v-text-field
            v-model="form.ownerPluginId"
            :label="$t('pluginGateway.policies.dialog.pluginId')"
            :readonly="isEdit"
            variant="outlined"
            density="comfortable"
            hide-details="auto"
            data-testid="policy-plugin-id-input"
          />
          <v-text-field
            v-model="form.service"
            :label="$t('pluginGateway.policies.dialog.serviceName')"
            :readonly="isEdit"
            variant="outlined"
            density="comfortable"
            hide-details="auto"
            data-testid="policy-service-input"
          />
        </div>

        <div class="d-flex flex-wrap ga-6 mb-4">
          <v-switch
            v-model="form.enabled"
            color="primary"
            :label="$t('pluginGateway.policies.dialog.enabled')"
            hide-details
            inset
            data-testid="policy-enabled-switch"
          />
          <v-switch
            v-model="form.allowPublic"
            color="warning"
            :label="$t('pluginGateway.policies.dialog.allowPublic')"
            hide-details
            inset
            data-testid="policy-allow-public-switch"
          />
        </div>

        <div class="d-grid ga-3 mb-5 policy-grid-2">
          <v-select
            v-model="form.outageMode"
            :items="outageModeItems"
            item-title="title"
            item-value="value"
            :item-props="(item: { props: { disabled: boolean } }) => item.props"
            :label="$t('pluginGateway.policies.dialog.outageMode')"
            :hint="untilExpiryForbidden ? $t('pluginGateway.policies.dialog.untilExpiryDisabledHint') : ''"
            :persistent-hint="untilExpiryForbidden"
            variant="outlined"
            density="comfortable"
            data-testid="policy-outage-mode-select"
          />
          <v-text-field
            v-if="form.outageMode === 'grace'"
            v-model.number="form.graceSeconds"
            type="number"
            min="1"
            max="3600"
            :label="$t('pluginGateway.policies.dialog.graceSeconds')"
            variant="outlined"
            density="comfortable"
            hide-details="auto"
            data-testid="policy-grace-seconds-input"
          />
        </div>

        <div class="d-flex align-center justify-space-between mb-2">
          <span class="text-subtitle-2 font-weight-medium">
            {{ $t('pluginGateway.policies.dialog.entryRulesTitle') }}
          </span>
          <v-btn
            size="small"
            variant="tonal"
            prepend-icon="mdi-plus"
            data-testid="add-entry-rule-btn"
            @click="addEntryRule"
          >
            {{ $t('pluginGateway.policies.dialog.addEntryRule') }}
          </v-btn>
        </div>

        <v-sheet
          v-for="(er, idx) in form.entryRules"
          :key="`er-${idx}`"
          border
          rounded="lg"
          class="pa-3 mb-3"
        >
          <div class="d-grid ga-3 policy-grid-3">
            <v-select
              v-model="er.kind"
              :items="['path', 'subdomain', 'custom']"
              :label="$t('pluginGateway.policies.dialog.entryKind')"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-text-field
              v-model="er.binding"
              :label="$t('pluginGateway.policies.dialog.bindingName')"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-text-field
              v-model="er.hostOrZone"
              :label="$t('pluginGateway.policies.dialog.hostOrZone')"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-text-field
              v-model="er.prefix"
              :label="$t('pluginGateway.policies.dialog.pathPrefix')"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-text-field
              v-if="er.kind === 'subdomain'"
              v-model="er.label"
              :label="$t('pluginGateway.policies.dialog.subdomainLabel')"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-switch
              v-if="er.kind === 'path'"
              v-model="er.trustedSameOrigin"
              :label="$t('pluginGateway.policies.dialog.trustedSameOrigin')"
              color="warning"
              hide-details
              inset
            />
            <v-text-field
              v-model="er.minTtl"
              :label="$t('pluginGateway.policies.dialog.minTtl')"
              type="number"
              min="1"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-text-field
              v-model="er.tlsBinding"
              :label="$t('pluginGateway.policies.dialog.tlsBinding')"
              variant="outlined"
              density="compact"
              hide-details
            />
            <div class="d-flex align-center ga-2">
              <v-text-field
                v-model="er.maxTtl"
                type="number"
                :label="$t('pluginGateway.policies.dialog.maxTtl')"
                variant="outlined"
                density="compact"
                hide-details
              />
              <v-btn
                v-if="form.entryRules.length > 1"
                icon="mdi-delete-outline"
                size="small"
                variant="text"
                color="error"
                @click="removeEntryRule(idx)"
              />
            </div>
          </div>
        </v-sheet>

        <div class="d-flex align-center justify-space-between mt-4 mb-2">
          <span class="text-subtitle-2 font-weight-medium">
            {{ $t('pluginGateway.policies.dialog.targetRulesTitle') }}
          </span>
          <v-btn
            size="small"
            variant="tonal"
            prepend-icon="mdi-plus"
            data-testid="add-target-rule-btn"
            @click="addTargetRule"
          >
            {{ $t('pluginGateway.policies.dialog.addTargetRule') }}
          </v-btn>
        </div>

        <v-sheet
          v-for="(tr, idx) in form.targetRules"
          :key="`tr-${idx}`"
          border
          rounded="lg"
          class="pa-3 mb-2"
        >
          <div class="d-grid ga-3 policy-grid-3">
            <v-text-field
              v-model="tr.binding"
              :label="$t('pluginGateway.policies.dialog.bindingName')"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-select
              v-model="tr.transport"
              :items="['direct', 'node']"
              :label="$t('pluginGateway.policies.dialog.transport')"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-select
              v-model="tr.proofKind"
              :items="['managed', 'grant']"
              :label="$t('pluginGateway.policies.dialog.proofKind')"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-select
              v-model="tr.scheme"
              :items="['http', 'https', 'ws', 'wss']"
              :label="$t('pluginGateway.policies.dialog.scheme')"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-text-field
              v-model="tr.allowedCidrsText"
              :label="$t('pluginGateway.policies.dialog.allowedCidrs')"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-text-field
              v-model="tr.portsText"
              :label="$t('pluginGateway.policies.dialog.ports')"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-text-field
              v-if="tr.transport === 'node'"
              v-model="tr.nodeScopeText"
              :label="$t('pluginGateway.policies.dialog.nodeScope')"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-text-field
              v-model="tr.allowedHostsText"
              :label="$t('pluginGateway.policies.dialog.allowedHosts')"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-text-field
              v-if="tr.transport === 'node'"
              v-model="tr.staticNodeUuid"
              :label="$t('pluginGateway.policies.dialog.staticNodeUuid')"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-text-field
              v-model="tr.staticHost"
              :label="$t('pluginGateway.policies.dialog.staticHost')"
              variant="outlined"
              density="compact"
              hide-details
            />
            <div class="d-flex align-center ga-2">
              <v-text-field
                v-model="tr.staticPort"
                type="number"
                :label="$t('pluginGateway.policies.dialog.staticPort')"
                variant="outlined"
                density="compact"
                hide-details
              />
              <v-btn
                v-if="form.targetRules.length > 1"
                icon="mdi-delete-outline"
                size="small"
                variant="text"
                color="error"
                @click="removeTargetRule(idx)"
              />
            </div>
          </div>
        </v-sheet>
      </v-card-text>

      <v-divider />

      <v-card-actions class="px-5 py-3">
        <v-spacer />
        <v-btn variant="text" :disabled="saving" @click="closeDialog">
          {{ $t('common.actions.cancel') }}
        </v-btn>
        <v-btn
          color="primary"
          variant="elevated"
          :loading="saving"
          :disabled="saving || !form.ownerPluginId.trim() || !form.service.trim() || hasPublicSameOriginPathViolation || (form.outageMode === 'until_expiry' && untilExpiryForbidden) || pendingApproval"
          data-testid="policy-save-btn"
          @click="handleSubmit"
        >
          {{ $t('pluginGateway.policies.dialog.save') }}
        </v-btn>
      </v-card-actions>
    </v-card>

    <GuardConfirmDialog
      v-if="confirmPreflight"
      :model-value="confirmOpen"
      :preflight="confirmPreflight"
      @update:model-value="val => { if (!val) cancelConfirm() }"
      @confirmed="completeConfirm"
      @cancelled="cancelConfirm"
    />
  </v-dialog>
</template>

<style scoped>
.policy-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.policy-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

@media (max-width: 760px) {
  .policy-grid-2,
  .policy-grid-3 {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
