<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
/**
 * 开放 API 凭据管理（MCP/外部 Agent 接入）。
 *
 * 设置中心内嵌面板（路由 meta.settingsEmbed 声明），权限门 `manageOpenApi`
 * （路由守卫 403 + 列表加载 403 降级态双保险）。能力：
 * - 凭据列表（搜索/状态筛选/服务端分页/五态）
 * - 创建（2FA 码强制；高危档提示 subject 需绑定 TOTP；失败保留输入）
 * - 轮换（2FA；旧明文立即失效）、吊销（二次确认）
 * - 明文一次性展示 + 客户端接入指引（端点/OAuth 发现/配置片段）
 * - 调用记录侧拉面板
 *
 * 行级排序：后端列表分页只支持固定创建时间倒序，表格关闭排序以不产生
 * 与服务端分页冲突的假排序观感。
 */
import { computed, onMounted, ref } from 'vue'
import AppSkeleton from '@/components/common/AppSkeleton.vue'
import { buildSkeletonColumnWidths } from '@/shared/motion/skeletonColumns'
import { useI18n } from 'vue-i18n'
import {
    createMcpKeyApi,
    getMcpKeyCallsApi,
    listMcpKeysApi,
    revokeMcpKeyApi,
    rotateMcpKeyApi,
    type McpKeyCallRecord,
    type McpKeyCreatePayload,
    type McpKeyItem,
    type McpKeyRiskMax
} from '@/shared/api/mcp_keys'
import { getUserListPageApi } from '@/shared/api/users'
import { getApiErrorMessage } from '@/scripts/utils/apiError'

const { t, te } = useI18n()

/* -------------------------------------------------------------------------- */
/* 列表状态                                                                     */
/* -------------------------------------------------------------------------- */

interface SubjectOption {
    id: number
    text: string
    disabled: boolean
}

const loading = ref(false)
const errorText = ref('')
const permissionDenied = ref(false)
const items = ref<McpKeyItem[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const query = ref('')
const statusFilter = ref('')
/** 展开行 id 集合（show-expand 行展开，后端列表不支持服务端排序/分页外的交互）。 */
const expanded = ref<string[]>([])
let searchTimer: ReturnType<typeof setTimeout> | null = null

const headers = computed(() => [
    { title: t('mcp.openapiKey.fields.name'), key: 'name', minWidth: 150, sortable: false },
    { title: t('mcp.openapiKey.fields.clientId'), key: 'client_id', minWidth: 190, sortable: false },
    { title: t('mcp.openapiKey.fields.subject'), key: 'subject_username', minWidth: 130, sortable: false },
    { title: t('mcp.openapiKey.fields.riskMax'), key: 'risk_max', minWidth: 100, sortable: false },
    { title: t('mcp.openapiKey.fields.ratePolicy'), key: 'rate_limit', minWidth: 130, sortable: false },
    { title: t('mcp.openapiKey.fields.expiresAt'), key: 'expires_at', minWidth: 140, sortable: false },
    { title: t('mcp.openapiKey.fields.lastUsedAt'), key: 'last_used_at', minWidth: 140, sortable: false },
    { title: t('mcp.openapiKey.fields.status'), key: 'status', minWidth: 100, sortable: false },
    { title: t('common.fields.actions'), key: 'actions', minWidth: 110, sortable: false, fixed: 'end' as const }
])

async function loadList(reset = false): Promise<void> {
    if (reset) page.value = 1
    loading.value = true
    errorText.value = ''
    expanded.value = []
    try {
        const data = await listMcpKeysApi({
            page: page.value,
            pageSize: pageSize.value,
            q: query.value,
            status: statusFilter.value
        })
        items.value = data.items
        total.value = data.total
        permissionDenied.value = false
    } catch (error) {
        const status = (error as { response?: { status?: number } })?.response?.status
        if (status === 403) {
            permissionDenied.value = true
            items.value = []
            total.value = 0
        } else {
            errorText.value = getApiErrorMessage(error, t('mcp.openapiKey.messages.loadFailed'))
        }
    } finally {
        loading.value = false
    }
}

function scheduleSearch(): void {
    if (searchTimer) clearTimeout(searchTimer)
    searchTimer = setTimeout(() => {
        void loadList(true)
    }, 250)
}

/** 行展开的 client_secret 占位（明文只进创建/轮换响应，列表行不持有明文）。 */
function secretFor(item: { client_id?: string }): string {
    void item.client_id
    return t('mcp.openapiKey.expanded.secretAlreadyGranted')
}

function onSearchChange(): void {
    void loadList(true)
}

const maxPage = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)))

const RISK_COLORS: Record<McpKeyRiskMax, string> = {
    read: 'success',
    write: 'info',
    danger: 'warning',
    system: 'error'
}
const STATUS_COLORS: Record<string, string> = {
    active: 'success',
    expired: 'warning',
    revoked: 'error'
}

function riskLabel(risk: string): string {
    const key = `mcp.openapiKey.risks.${risk}`
    return te(key) ? t(key) : risk
}

function statusLabel(status: string): string {
    if (status === 'active') return t('mcp.openapiKey.status.active')
    if (status === 'expired') return t('mcp.openapiKey.status.expired')
    if (status === 'revoked') return t('mcp.openapiKey.status.revoked')
    return status
}

function formatDate(value: string | null | undefined): string {
    if (!value) return t('mcp.openapiKey.fields.permanent')
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return value
    return date.toLocaleString()
}

/** 耗时（毫秒）→ 人类可读：`12ms` / `1.4s` / `2m 3s`。0/空 显示 `—`。 */
function formatDuration(ms: number | null | undefined): string {
    if (!ms || ms <= 0) return '—'
    if (ms < 1000) return `${ms}ms`
    const totalSec = ms / 1000
    if (totalSec < 60) return `${totalSec.toFixed(totalSec < 10 ? 1 : 0)}s`
    const min = Math.floor(totalSec / 60)
    const sec = Math.round(totalSec % 60)
    return sec === 0 ? `${min}m` : `${min}m ${sec}s`
}

/* -------------------------------------------------------------------------- */
/* 创建对话框                                                                   */
/* -------------------------------------------------------------------------- */

const createOpen = ref(false)
const createSubmitting = ref(false)
const createError = ref('')
/** 创建失败保留输入：错误后不重置表单，仅提示。 */
const createForm = ref<McpKeyCreatePayload>({
    name: '',
    subject_user_id: 0,
    risk_max: 'write',
    code: '',
    rate_limit: 60,
    rate_window_seconds: 60,
    max_concurrent: 4,
    expires_at: '',
    redirect_uri: 'http://127.0.0.1:8473/callback'
})

const subjects = ref<SubjectOption[]>([])
const subjectsLoading = ref(false)
const subjectQuery = ref('')
const subjectPage = ref(1)
const subjectMore = ref(false)

const subjectItems = computed(() =>
    subjects.value.filter(item =>
        !subjectQuery.value || item.text.toLowerCase().includes(subjectQuery.value.toLowerCase()))
)

async function loadSubjects(needle: string, append = false): Promise<void> {
    if (!append) {
        subjects.value = []
        subjectMore.value = false
    }
    subjectsLoading.value = true
    try {
        const next = append ? subjectPage.value + 1 : 1
        const res = await getUserListPageApi({ page: next, pageSize: 50, search: needle || '' })
        const body = (res.data ?? {}) as { list?: Array<{ id: number; userName?: string | null; disable?: boolean }> }
        const rows = Array.isArray(body.list) ? body.list : []
        subjectPage.value = next
        subjectMore.value = rows.length >= 50
        const merged = append ? subjects.value : []
        for (const row of rows) {
            const text = row.userName ? String(row.userName) : String(row.id)
            if (merged.some(item => item.id === row.id)) continue
            merged.push({ id: row.id, text, disabled: Boolean(row.disable) })
        }
        subjects.value = merged
    } catch {
        // 主体选择器加载失败：保留已选项，清空搜索词即可重载。
    } finally {
        subjectsLoading.value = false
    }
}

function onSubjectSearch(needle: string): void {
    subjectQuery.value = needle
    subjectPage.value = 1
    void loadSubjects(needle)
}

const riskMaxOptions = computed(() => (
    (['read', 'write', 'danger', 'system'] as McpKeyRiskMax[]).map(value => ({
        value,
        title: t(`mcp.openapiKey.risks.${value}`),
        subtitle: t(`mcp.openapiKey.riskHints.${value}`)
    }))
))

const highRiskSelected = computed(() =>
    createForm.value.risk_max === 'danger' || createForm.value.risk_max === 'system'
)

const redirectUriIsLoopback = computed(() => {
    const host = (() => {
        try {
            return new URL(createForm.value.redirect_uri || 'http://invalid/').hostname.toLowerCase()
        } catch {
            return ''
        }
    })()
    return host === '127.0.0.1' || host === 'localhost' || host === '[::1]'
})

function resetCreateForm(): void {
    createForm.value = {
        name: '',
        subject_user_id: 0,
        risk_max: 'write',
        code: '',
        rate_limit: 60,
        rate_window_seconds: 60,
        max_concurrent: 4,
        expires_at: '',
        redirect_uri: 'http://127.0.0.1:8473/callback'
    }
    createError.value = ''
}

function openCreate(): void {
    resetCreateForm()
    subjectQuery.value = ''
    createOpen.value = true
    void loadSubjects('')
}

/** datetime-local 值（本地时区）→ ISO 8601，交给后端解析。 */
function toIsoLocalValue(value: string): string {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? '' : date.toISOString()
}

async function submitCreate(): Promise<void> {
    // 表单级校验用 Vuetify rules；这里只防空提交（防止 rules 绕过）。
    if (!createForm.value.name.trim() || createForm.value.subject_user_id <= 0 || !createForm.value.code.trim()) {
        createError.value = t('mcp.openapiKey.messages.invalidForm')
        return
    }
    createSubmitting.value = true
    createError.value = ''
    try {
        const data = await createMcpKeyApi({
            ...createForm.value,
            name: createForm.value.name.trim(),
            code: createForm.value.code.trim(),
            expires_at: toIsoLocalValue(createForm.value.expires_at || ''),
            redirect_uri: createForm.value.redirect_uri.trim()
        })
        secretDialog.value = {
            secret: data.key,
            title: t('mcp.openapiKey.secret.title', { name: createForm.value.name })
        }
        createOpen.value = false
        await loadList(true)
    } catch (error) {
        // 2FA 码错误/主体未绑 TOTP 等失败保留输入。
        createError.value = getApiErrorMessage(error, t('mcp.openapiKey.messages.createFailed'))
    } finally {
        createSubmitting.value = false
    }
}

/* -------------------------------------------------------------------------- */
/* 明文一次性展示 + 接入指引                                                    */
/* -------------------------------------------------------------------------- */

interface SecretDialogPayload {
    secret: string
    title: string
}

const secretDialog = ref<SecretDialogPayload | null>(null)
const copied = ref(false)
const guideTab = ref<'endpoints' | 'auth'>('endpoints')

function originBase(): string {
    return `${window.location.protocol}//${window.location.host}`
}

const mcpEndpoint = computed(() => `${originBase()}/api/mcp`)
const protectedResourceUri = computed(() => `${originBase()}/.well-known/oauth-protected-resource`)
const authorizationServerUri = computed(() => `${originBase()}/.well-known/oauth-authorization-server`)

const endpointGuide = computed(() => t('mcp.openapiKey.guide.endpointBlock', {
    mcp: mcpEndpoint.value,
    resource: protectedResourceUri.value,
    server: authorizationServerUri.value,
    task: `${originBase()}/api/mcp/task`
}))

const authGuide = computed(() => t('mcp.openapiKey.guide.authSample', {
    token: `${originBase()}/api/oauth/token`,
    ticket: `${originBase()}/api/oauth/mcp/stepup/ticket`,
    consent: `/mcp/stepup`
}))

async function copyText(value: string): Promise<void> {
    if (!value) return
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(value)
        } else {
            // 非安全上下文回退（旧 http 内网部署）：临时 textarea + execCommand。
            const textarea = document.createElement('textarea')
            textarea.value = value
            textarea.style.position = 'fixed'
            textarea.style.opacity = '0'
            document.body.appendChild(textarea)
            textarea.select()
            document.execCommand('copy')
            document.body.removeChild(textarea)
        }
        copied.value = true
        window.setTimeout(() => { copied.value = false }, 2000)
    } catch {
        copied.value = false
    }
}

/** 复制当前对话目标中的明文（创建/轮换两个对话框共用）。 */
async function copySecret(): Promise<void> {
    const value = secretDialog.value?.secret ?? rotateSecret.value ?? ''
    await copyText(value)
}

/* -------------------------------------------------------------------------- */
/* 轮换 / 吊销（危险操作二次确认）                                              */
/* -------------------------------------------------------------------------- */

interface DangerTarget {
    row: McpKeyItem
    kind: 'rotate' | 'revoke'
}

const dangerDialog = ref<DangerTarget | null>(null)
const dangerSubmitting = ref(false)
const dangerError = ref('')
const dangerCode = ref('')
const rotateSecret = ref<string | null>(null)

const dangerTitle = computed(() => dangerDialog.value
    ? t(`mcp.openapiKey.danger.title.${dangerDialog.value.kind}`)
    : '')
const dangerScope = computed(() => dangerDialog.value?.row
    ? t('mcp.openapiKey.danger.scope', {
        name: dangerDialog.value.row.name,
        clientId: dangerDialog.value.row.client_id
    })
    : '')
const dangerDescription = computed(() => dangerDialog.value
    ? t(`mcp.openapiKey.danger.description.${dangerDialog.value.kind}`)
    : '')

function openDanger(row: McpKeyItem, kind: 'rotate' | 'revoke'): void {
    dangerDialog.value = { row, kind }
    dangerCode.value = ''
    dangerError.value = ''
}

async function submitDanger(): Promise<void> {
    const target = dangerDialog.value
    if (!target) return
    if (target.kind === 'rotate' && !dangerCode.value.trim()) {
        dangerError.value = t('mcp.openapiKey.validators.codeRequired')
        return
    }
    dangerSubmitting.value = true
    dangerError.value = ''
    try {
        if (target.kind === 'revoke') {
            await revokeMcpKeyApi(target.row.id)
            dangerDialog.value = null
        } else {
            const data = await rotateMcpKeyApi(target.row.id, dangerCode.value.trim())
            dangerDialog.value = null
            rotateSecret.value = data.key
        }
        await loadList()
    } catch (error) {
        // 轮换 2FA 失败保留对话框与已输入的码；吊销失败保留错误提示。
        dangerError.value = getApiErrorMessage(error, t('mcp.openapiKey.messages.operateFailed'))
    } finally {
        dangerSubmitting.value = false
    }
}

/* -------------------------------------------------------------------------- */
/* 调用记录侧拉面板                                                             */
/* -------------------------------------------------------------------------- */

const callsOpen = ref(false)
const callsLoading = ref(false)
const callsTarget = ref<McpKeyItem | null>(null)
const callsError = ref('')
const calls = ref<McpKeyCallRecord[]>([])

async function openCalls(row: McpKeyItem): Promise<void> {
    callsTarget.value = row
    callsOpen.value = true
    callsLoading.value = true
    callsError.value = ''
    calls.value = []
    try {
        calls.value = await getMcpKeyCallsApi(row.id, 50)
    } catch (error) {
        callsError.value = getApiErrorMessage(error, t('mcp.openapiKey.messages.loadFailed'))
    } finally {
        callsLoading.value = false
    }
}

function callStatusLabel(status: string): string {
    const key = `mcp.openapiKey.callStatus.${status}`
    return te(key) ? t(key) : status
}

function callsOk(status: string): boolean {
    return status === 'succeeded' || status === 'approved' || status === 'completed'
}

function truncate(value: string, max: number): string {
    return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

onMounted(() => {
    void loadList(true)
    void loadSubjects('')
})
</script>

<template>
    <div class="mcp-key-manage">
        <div class="mcp-key-manage__toolbar">
            <v-text-field
                v-model="query"
                density="compact"
                variant="outlined"
                clearable
                hide-details
                class="mcp-key-manage__search"
                :placeholder="t('mcp.openapiKey.searchPlaceholder')"
                @update:model-value="scheduleSearch()"
            >
                <template #prepend-inner>
                    <v-icon size="18" class="text-medium-emphasis">mdi-magnify</v-icon>
                </template>
            </v-text-field>
            <v-select
                v-model="statusFilter"
                :items="[
                    { title: t('mcp.openapiKey.search.allStatus'), value: '' },
                    { title: t('mcp.openapiKey.status.active'), value: 'active' },
                    { title: t('mcp.openapiKey.status.expired'), value: 'expired' },
                    { title: t('mcp.openapiKey.status.revoked'), value: 'revoked' }
                ]"
                item-title="title"
                item-value="value"
                density="compact"
                variant="outlined"
                hide-details
                class="mcp-key-manage__filter"
                @update:model-value="onSearchChange()"
            />
            <div class="mcp-key-manage__commands d-flex">
                <v-btn
                    icon="mdi-refresh"
                    variant="text"
                    :loading="loading"
                    :aria-label="t('common.actions.refresh')"
                    @click="loadList(true)"
                />
                <v-btn v-if="!permissionDenied" color="primary" prepend-icon="mdi-plus" @click="openCreate">
                    {{ t('mcp.openapiKey.actions.create') }}
                </v-btn>
            </div>
        </div>

        <!-- 权限不足（列表 403 降级态） -->
        <div v-if="permissionDenied" class="mcp-key-manage__state">
            <v-icon size="40" color="warning">mdi-lock-alert-outline</v-icon>
            <div class="text-body-1 font-weight-medium">{{ t('mcp.openapiKey.messages.permissionDeniedTitle') }}</div>
            <div class="text-body-2 text-medium-emphasis">{{ t('mcp.openapiKey.messages.permissionDeniedHint') }}</div>
        </div>

        <v-alert v-else-if="errorText" type="error" variant="tonal" density="compact" class="mb-2">
            <div>{{ errorText }}</div>
            <v-btn size="small" variant="text" class="mt-2" @click="loadList()">
                {{ t('common.actions.retry') }}
            </v-btn>
        </v-alert>

        <div v-else class="sm-list-table--page-frame">
            <v-data-table-server
                v-model:expanded="expanded"
                class="mcp-key-manage__table sm-page-table__body"
                density="comfortable"
                :headers="headers"
                :items="items"
                :items-length="total"
                :loading="loading && items.length === 0"
                :hide-default-footer="true"
                show-expand
                item-value="id"
            >
                <template #loading>
                    <AppSkeleton variant="table-rows" :rows="5" :columns="headers.length + 1" :column-widths="buildSkeletonColumnWidths(headers, { expandable: true })" />
                </template>
                <template #top>
                    <div class="mcp-key-manage__pagedata text-body-2 text-medium-emphasis">
                        {{ t('mcp.openapiKey.messages.totalRows', { total: total }) }}
                    </div>
                </template>
                <template #item.name="{ item }">
                    <div class="mcp-key-manage__name">
                        <div class="font-weight-medium">{{ item.name }}</div>
                        <div class="text-caption text-medium-emphasis">{{ item.key_prefix }}…</div>
                    </div>
                </template>
                <template #item.client_id="{ item }">
                    <code class="mcp-key-manage__mono">{{ item.client_id }}</code>
                </template>
                <template #item.risk_max="{ item }">
                    <v-chip size="x-small" :color="RISK_COLORS[item.risk_max] || 'info'" variant="tonal">
                        {{ riskLabel(item.risk_max) }}
                    </v-chip>
                </template>
                <template #item.rate_limit="{ item }">
                    {{ t('mcp.openapiKey.fields.ratePolicyValue', {
                        limit: item.rate_limit,
                        seconds: item.rate_window_seconds,
                        concurrent: item.max_concurrent
                    }) }}
                </template>
                <template #item.expires_at="{ item }">
                    {{ formatDate(item.expires_at) }}
                </template>
                <template #item.last_used_at="{ item }">
                    {{ item.last_used_at ? formatDate(item.last_used_at) : t('mcp.openapiKey.fields.neverUsed') }}
                </template>
                <template #item.status="{ item }">
                    <v-chip size="x-small" :color="STATUS_COLORS[item.status] || 'info'" variant="tonal">
                        {{ statusLabel(item.status) }}
                    </v-chip>
                </template>
                <template #item.actions="{ item }">
                    <div class="d-flex">
                        <v-tooltip :text="t('mcp.openapiKey.actions.calls')" location="top">
                            <template #activator="{ props }">
                                <v-btn icon="mdi-history" size="x-small" variant="text" v-bind="props" @click="openCalls(item)" />
                            </template>
                        </v-tooltip>
                        <v-tooltip :text="t('mcp.openapiKey.actions.rotate')" location="top">
                            <template #activator="{ props }">
                                <v-btn
                                    icon="mdi-key-change"
                                    size="x-small"
                                    variant="text"
                                    v-bind="props"
                                    :disabled="item.status !== 'active'"
                                    @click="openDanger(item, 'rotate')"
                                />
                            </template>
                        </v-tooltip>
                        <v-tooltip :text="t('mcp.openapiKey.actions.revoke')" location="top">
                            <template #activator="{ props }">
                                <v-btn
                                    icon="mdi-key-remove"
                                    size="x-small"
                                    variant="text"
                                    color="error"
                                    v-bind="props"
                                    :disabled="item.status !== 'active'"
                                    @click="openDanger(item, 'revoke')"
                                />
                            </template>
                        </v-tooltip>
                    </div>
                </template>

                <!-- 行展开：接入速览（端点 + client_id） -->
                <template #expanded-row="{ item }">
                    <div class="mcp-key-manage__expanded">
                        <div class="text-body-2 text-medium-emphasis mb-2">{{ t('mcp.openapiKey.expanded.quickStart') }}</div>
                        <pre class="mcp-key-manage__mono mcp-key-manage__expanded-code">{{
                            JSON.stringify({
                                endpoint: mcpEndpoint,
                                resource_metadata: protectedResourceUri,
                                client_id: item.client_id,
                                client_secret: secretFor(item)
                            }, null, 2)
                        }}</pre>
                    </div>
                </template>

                <template #no-data>
                    <div class="mcp-key-manage__empty">
                        <StateIllustration :name="query || statusFilter ? 'no-search-results' : 'no-credentials'" :width="136" />
                        <div>{{ t('mcp.openapiKey.messages.empty') }}</div>
                        <v-btn v-if="query || statusFilter" size="small" variant="text"
                            @click="query = ''; statusFilter = ''; onSearchChange()">
                            {{ t('mcp.openapiKey.messages.resetFilter') }}
                        </v-btn>
                    </div>
                </template>
            </v-data-table-server>

            <div v-if="!loading && !permissionDenied && !errorText" class="mcp-key-manage__foot">
                <span class="mcp-key-manage__pagedata text-body-2 text-medium-emphasis">
                    {{ t('mcp.openapiKey.messages.totalRows', { total: total }) }}
                </span>
                <v-pagination
                    v-if="maxPage > 1 || total > pageSize"
                    v-model="page"
                    :length="maxPage"
                    size="small"
                    density="comfortable"
                    @update:model-value="loadList()"
                />
            </div>
        </div>

        <v-dialog v-model="createOpen" max-width="680" persistent>
            <v-card>
                <v-card-title>
                    <v-icon icon="mdi-key-plus" color="primary" size="20" />
                    <span>{{ t('mcp.openapiKey.create.title') }}</span>
                </v-card-title>
                <v-card-text>
                    <v-alert v-if="highRiskSelected" type="warning" variant="tonal" density="compact" class="mb-3">
                        {{ t('mcp.openapiKey.create.highRiskHint') }}
                    </v-alert>
                    <v-alert v-if="createError" type="error" variant="tonal" density="compact" class="mb-3">
                        {{ createError }}
                    </v-alert>
                    <div class="mcp-key-manage__form-grid">
                        <v-text-field
                            v-model="createForm.name"
                            required
                            :label="t('mcp.openapiKey.fields.nameLabel')"
                            :maxlength="100"
                            counter
                            density="comfortable"
                            variant="outlined"
                            hide-details="auto"
                            :rules="[(v: string) => (v && v.trim().length >= 2 && v.trim().length <= 100) || t('mcp.openapiKey.validators.nameLength')]"
                        />
                        <v-autocomplete
                            v-model="createForm.subject_user_id"
                            required
                            :items="subjectItems"
                            item-title="text"
                            item-value="id"
                            :loading="subjectsLoading"
                            :label="t('mcp.openapiKey.fields.subjectLabel')"
                            :placeholder="t('mcp.openapiKey.fields.subjectPlaceholder')"
                            :rules="[(v: number) => v > 0 || t('mcp.openapiKey.validators.subjectRequired')]"
                            density="comfortable"
                            variant="outlined"
                            hide-details="auto"
                            @update:search="onSubjectSearch"
                        />
                        <v-select
                            v-model="createForm.risk_max"
                            :items="riskMaxOptions"
                            item-title="title"
                            item-value="value"
                            :label="t('mcp.openapiKey.fields.riskMaxLabel')"
                            density="comfortable"
                            variant="outlined"
                            hide-details="auto"
                        >
                            <template #item="{ item, props }">
                                <v-list-item v-bind="props" :title="item.title" :subtitle="item.raw.subtitle" />
                            </template>
                        </v-select>
                        <v-text-field
                            v-model="createForm.code"
                            required
                            type="password"
                            :label="t('mcp.openapiKey.fields.tfaCodeLabel')"
                            :placeholder="t('mcp.openapiKey.fields.tfaCodePlaceholder')"
                            :rules="[(v: string) => Boolean(v && v.trim()) || t('mcp.openapiKey.validators.codeRequired')]"
                            density="comfortable"
                            variant="outlined"
                            hide-details="auto"
                            autocomplete="one-time-code"
                            maxlength="16"
                        />
                        <div class="mcp-key-manage__span2">
                            <v-text-field
                                v-model="createForm.redirect_uri"
                                required
                                :label="t('mcp.openapiKey.fields.redirectUriLabel')"
                                :hint="redirectUriIsLoopback
                                    ? t('mcp.openapiKey.fields.redirectUriSafeHint')
                                    : t('mcp.openapiKey.fields.redirectUriWarnHint')"
                                :persistent-hint="!redirectUriIsLoopback"
                                :rules="[(v: string) => (v && v.trim().length >= 2 && v.trim().length <= 512) || t('mcp.openapiKey.validators.redirectUri')]"
                                density="comfortable"
                                variant="outlined"
                                hide-details="auto"
                            />
                        </div>
                        <div class="mcp-key-manage__advanced">
                            <div class="text-caption text-medium-emphasis mb-2">
                                {{ t('mcp.openapiKey.fields.advancedTitle') }}
                            </div>
                            <div class="mcp-key-manage__form-grid">
                                <v-text-field
                                    v-model="createForm.rate_limit"
                                    :label="t('mcp.openapiKey.fields.rateLimitLabel')"
                                    type="number"
                                    min="1"
                                    max="600"
                                    density="compact"
                                    variant="outlined"
                                    hide-details
                                />
                                <v-text-field
                                    v-model="createForm.rate_window_seconds"
                                    :label="t('mcp.openapiKey.fields.rateWindowLabel')"
                                    type="number"
                                    min="1"
                                    max="3600"
                                    density="compact"
                                    variant="outlined"
                                    hide-details
                                />
                                <v-text-field
                                    v-model="createForm.max_concurrent"
                                    :label="t('mcp.openapiKey.fields.maxConcurrentLabel')"
                                    type="number"
                                    min="1"
                                    max="16"
                                    density="compact"
                                    variant="outlined"
                                    hide-details
                                />
                                <v-text-field
                                    v-model="createForm.expires_at"
                                    :label="t('mcp.openapiKey.fields.expiresAtLabel')"
                                    :hint="t('mcp.openapiKey.fields.expiresAtHint')"
                                    persistent-hint
                                    type="datetime-local"
                                    density="compact"
                                    variant="outlined"
                                    hide-details="auto"
                                />
                            </div>
                        </div>
                    </div>
                </v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <v-btn variant="text" @click="createOpen = false">{{ t('common.actions.cancel') }}</v-btn>
                    <v-btn color="primary" :loading="createSubmitting" @click="submitCreate">
                        {{ t('mcp.openapiKey.actions.create') }}
                    </v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>

        <v-dialog :model-value="Boolean(secretDialog)" max-width="640" persistent
            @update:model-value="!$event && (secretDialog = null)">
            <v-card v-if="secretDialog">
                <v-card-title>
                    <v-icon icon="mdi-key-alert" color="warning" size="20" />
                    <span>{{ secretDialog.title }}</span>
                </v-card-title>
                <v-card-text>
                    <v-alert type="warning" variant="tonal" density="compact" class="mb-3">
                        {{ t('mcp.openapiKey.secret.warning') }}
                    </v-alert>
                    <div class="mcp-key-manage__secret-box">
                        <code class="mcp-key-manage__mono mcp-key-manage__secret-code">{{ secretDialog.secret }}</code>
                        <v-btn
                            size="x-small"
                            variant="outlined"
                            :prepend-icon="copied ? 'mdi-check' : 'mdi-content-copy'"
                            :disabled="!secretDialog.secret"
                            @click="copySecret"
                        >
                            {{ copied ? t('mcp.openapiKey.secret.copied') : t('mcp.openapiKey.secret.copy') }}
                        </v-btn>
                    </div>
                    <v-tabs v-model="guideTab" density="compact" class="mb-2">
                        <v-tab value="endpoints">{{ t('mcp.openapiKey.guide.tabEndpoints') }}</v-tab>
                        <v-tab value="auth">{{ t('mcp.openapiKey.guide.tabAuth') }}</v-tab>
                    </v-tabs>
                    <pre v-show="guideTab === 'endpoints'" class="mcp-key-manage__guide-code">{{ endpointGuide }}</pre>
                    <pre v-show="guideTab === 'auth'" class="mcp-key-manage__guide-code">{{ authGuide }}</pre>
                </v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <v-btn color="primary" @click="secretDialog = null">{{ t('common.actions.close') }}</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>

        <v-dialog
            :model-value="Boolean(dangerDialog)"
            max-width="480"
            persistent
            @update:model-value="(v: boolean) => { if (!v) dangerDialog = null }"
        >
            <v-card v-if="dangerDialog">
                <v-card-title>
                    <v-icon :icon="dangerDialog.kind === 'revoke' ? 'mdi-key-remove' : 'mdi-key-change'" color="error" size="20" />
                    <span>{{ dangerTitle }}</span>
                </v-card-title>
                <v-card-text>
                    <div class="text-body-2 mb-2 font-weight-medium">{{ dangerScope }}</div>
                    <div class="text-body-2 text-medium-emphasis mb-3">{{ dangerDescription }}</div>
                    <v-text-field
                        v-if="dangerDialog.kind === 'rotate'"
                        v-model="dangerCode"
                        type="password"
                        :label="t('mcp.openapiKey.fields.tfaCodeLabel')"
                        :placeholder="t('mcp.openapiKey.fields.tfaCodePlaceholder')"
                        density="compact"
                        variant="outlined"
                        autocomplete="one-time-code"
                        maxlength="16"
                    />
                    <v-alert v-if="dangerError" type="error" variant="tonal" density="compact" class="mt-2">
                        {{ dangerError }}
                    </v-alert>
                </v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <v-btn variant="text" @click="dangerDialog = null">{{ t('common.actions.cancel') }}</v-btn>
                    <v-btn
                        :color="dangerDialog.kind === 'revoke' ? 'error' : 'primary'"
                        :loading="dangerSubmitting"
                        :disabled="dangerDialog.kind === 'rotate' && !dangerCode.trim()"
                        @click="submitDanger"
                    >
                        {{ t(`mcp.openapiKey.actions.${dangerDialog.kind}`) }}
                    </v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>

        <v-dialog
            :model-value="Boolean(rotateSecret)"
            max-width="560"
            persistent
            @update:model-value="(v: boolean) => { if (!v) rotateSecret = null }"
        >
            <v-card v-if="rotateSecret">
                <v-card-title>
                    <v-icon icon="mdi-key-alert" color="warning" size="20" />
                    <span>{{ t('mcp.openapiKey.secret.rotateTitle') }}</span>
                </v-card-title>
                <v-card-text>
                    <v-alert type="warning" variant="tonal" density="compact" class="mb-3">
                        {{ t('mcp.openapiKey.secret.rotateWarning') }}
                    </v-alert>
                    <div class="mcp-key-manage__secret-box">
                        <code class="mcp-key-manage__mono mcp-key-manage__secret-code">{{ rotateSecret }}</code>
                        <v-btn
                            size="x-small"
                            variant="outlined"
                            :prepend-icon="copied ? 'mdi-check' : 'mdi-content-copy'"
                            :disabled="!rotateSecret"
                            @click="copySecret"
                        >
                            {{ copied ? t('mcp.openapiKey.secret.copied') : t('mcp.openapiKey.secret.copy') }}
                        </v-btn>
                    </div>
                </v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <v-btn color="primary" @click="rotateSecret = null">{{ t('common.actions.close') }}</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>

        <v-navigation-drawer
            v-model="callsOpen"
            location="right"
            temporary
            width="480"
            class="mcp-key-manage__drawer"
        >
            <div v-if="callsTarget" class="mcp-key-manage__drawer-content">
                <header class="mcp-key-manage__drawer-header">
                    <div class="mcp-key-manage__drawer-heading">
                        <div class="text-body-1 font-weight-medium">{{ t('mcp.openapiKey.calls.title') }}</div>
                        <code class="mcp-key-manage__mono text-caption text-medium-emphasis">{{ callsTarget.client_id }}</code>
                    </div>
                    <v-btn icon="mdi-close" size="x-small" variant="text"
                        :aria-label="t('common.actions.close')" @click="callsOpen = false" />
                </header>
                <div class="mcp-key-manage__drawer-body">
                    <v-progress-linear v-if="callsLoading" indeterminate color="primary" />
                    <div v-else-if="callsError" class="text-body-2 text-error">{{ callsError }}</div>
                    <div v-else-if="calls.length === 0" class="mcp-key-manage__empty">
                        <StateIllustration name="no-audit-events" :width="128" />
                        <div class="text-body-2">{{ t('mcp.openapiKey.calls.empty') }}</div>
                    </div>
                    <ul v-else class="mcp-key-manage__calls-list">
                        <li v-for="call in calls" :key="call.id" class="mcp-key-manage__call-item">
                            <div class="mcp-key-manage__call-top">
                                <code class="mcp-key-manage__mono">{{ call.tool_name }}</code>
                                <v-chip x-small variant="tonal"
                                    :color="callsOk(call.status) ? 'success' : 'error'">
                                    {{ callStatusLabel(call.status) }}
                                </v-chip>
                            </div>
                            <div class="mcp-key-manage__call-meta">
                                <span>{{ call.risk_level }}</span>
                                <span v-if="call.duration_ms > 0"
                                    :title="t('mcp.openapiKey.calls.duration') + ': ' + call.duration_ms + 'ms'">
                                    {{ formatDuration(call.duration_ms) }}
                                </span>
                                <span v-if="call.mcp_task_id">task: {{ truncate(call.mcp_task_id, 14) }}</span>
                                <span>{{ call.created_at ? formatDate(call.created_at) : '' }}</span>
                            </div>
                            <div v-if="call.error_message" class="mcp-key-manage__call-error"
                                :title="call.error_message">
                                {{ truncate(call.error_message, 120) }}
                            </div>
                            <div v-else-if="call.result_summary" class="mcp-key-manage__call-result"
                                :title="call.result_summary">
                                {{ truncate(call.result_summary, 120) }}
                            </div>
                        </li>
                    </ul>
                </div>
            </div>
        </v-navigation-drawer>
    </div>
</template>

<style scoped>
.mcp-key-manage { display: grid; gap: 14px; min-width: 0; }
.mcp-key-manage__toolbar { align-items: center; display: flex; gap: 8px; flex-wrap: wrap; }
.mcp-key-manage__search { flex: 1 1 220px; max-width: 380px; min-width: 160px; }
.mcp-key-manage__filter { flex: 0 0 150px; min-width: 140px; }
.mcp-key-manage__commands { align-items: center; }
.mcp-key-manage__state { align-items: center; display: flex; flex-direction: column; gap: 6px; padding: 32px 0; text-align: center; }
.mcp-key-manage__empty { align-items: center; display: flex; flex-direction: column; gap: 8px; padding: 28px 0; text-align: center; }
.mcp-key-manage__mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; word-break: break-all; }
.mcp-key-manage__name { display: grid; gap: 2px; min-width: 0; }
.mcp-key-manage__pagination { display: flex; justify-content: flex-end; }
.mcp-key-manage__form-grid { display: grid; gap: 14px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.mcp-key-manage__span2 { grid-column: 1 / -1; }
.mcp-key-manage__advanced { grid-column: 1 / -1; }
.mcp-key-manage__secret-box { align-items: center; background: rgba(var(--v-theme-on-surface), 0.055); border: 1px solid rgba(var(--v-theme-on-surface), 0.14); border-radius: 8px; display: flex; gap: 8px; padding: 10px 12px; }
.mcp-key-manage__secret-code { flex: 1 1 auto; }
.mcp-key-manage__guide-code { background: rgba(var(--v-theme-on-surface), 0.055); border: 1px solid rgba(var(--v-theme-on-surface), 0.1); border-radius: 6px; font-size: 12px; line-height: 1.6; margin: 0; max-height: 280px; overflow: auto; padding: 12px; white-space: pre-wrap; word-break: break-all; }
.mcp-key-manage__drawer-content { display: flex; flex-direction: column; height: 100%; }
.mcp-key-manage__drawer-header { align-items: center; border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12); display: flex; gap: 8px; justify-content: space-between; padding: 14px 16px; }
.mcp-key-manage__drawer-heading { display: grid; gap: 2px; min-width: 0; }
.mcp-key-manage__drawer-body { flex: 1 1 auto; overflow-y: auto; padding: 14px 16px; }
.mcp-key-manage__calls-list { display: grid; gap: 10px; list-style: none; margin: 0; padding: 0; }
.mcp-key-manage__call-item { background: rgba(var(--v-theme-on-surface), 0.04); border: 1px solid rgba(var(--v-theme-on-surface), 0.09); border-radius: 8px; display: grid; gap: 4px; padding: 10px 12px; }
.mcp-key-manage__call-top { align-items: center; display: flex; gap: 8px; justify-content: space-between; }
.mcp-key-manage__call-meta { color: rgba(var(--v-theme-on-surface), 0.65); display: flex; flex-wrap: wrap; gap: 12px; font-size: 12px; }
.mcp-key-manage__call-error { color: rgba(var(--v-theme-on-surface), 0.85); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mcp-key-manage__call-result { color: rgba(var(--v-theme-on-surface), 0.75); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (max-width: 700px) { .mcp-key-manage__form-grid { grid-template-columns: minmax(0, 1fr); } .mcp-key-manage__toolbar { align-items: stretch; flex-direction: column; } }
</style>
