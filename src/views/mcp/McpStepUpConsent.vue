<script setup lang="ts">
/**
 * MCP 高危授权（step-up consent）页。
 *
 * 流程：真人（credential subject 本人，登录后）携带
 * `/mcp/stepup?ticket=...` 到达 → check 取载荷展示客户端/scope 风险 →
 * 输入 6 位 TOTP 码批准 → approve 返回一次性 authorization_code 与 302
 * 回跳地址 → 浏览器重定向把 code 交回外部 MCP 客户端，由其兑换
 * 短效 step-up token。身份与 2FA 均由后端二次核验（本人 + trust window
 * 禁用），页面不信任任何前端参数至后端判定之外。
 */
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import {
    approveMcpStepUpApi,
    checkMcpStepUpApi,
    denyMcpStepUpApi,
    type McpStepUpCheckPayload
} from '@/shared/api/mcp_keys'
import { getApiErrorMessage } from '@/scripts/utils/apiError'

const route = useRoute()
const { t, te } = useI18n()

const ticket = ref('')
const loading = ref(true)
const failed = ref(false)
const failMessage = ref('')
const submitting = ref(false)
const denied = ref(false)
const submitted = ref(false)

const info = ref<McpStepUpCheckPayload | null>(null)

const scopeLabelKey = computed(() => `mcp.openapiKey.risks.${info.value?.scope_level ?? ''}`)

onMounted(async () => {
    ticket.value = String(route.query.ticket ?? '')
    if (!ticket.value) {
        loading.value = false
        failed.value = true
        failMessage.value = t('mcp.stepup.loadFailed')
        return
    }
    try {
        info.value = await checkMcpStepUpApi(ticket.value)
    } catch (error) {
        failed.value = true
        // 非 subject 登录 / 票据失效 / 凭据失效均有后端解释文案。
        failMessage.value = getApiErrorMessage(error, t('mcp.stepup.loadFailed'))
    } finally {
        loading.value = false
    }
})

const code = ref('')
const codeError = ref('')

const codeValid = computed(() => code.value.trim().length >= 6)

const denySubmitting = ref(false)

async function approve(): Promise<void> {
    if (!codeValid.value) {
        codeError.value = t('mcp.stepup.codeInvalid')
        return
    }
    codeError.value = ''
    submitting.value = true
    try {
        const result = await approveMcpStepUpApi(ticket.value, code.value.trim())
        if (!result.redirect) {
            throw new Error(t('mcp.stepup.redirectMissing'))
        }
        // 一次性 code：拿到回跳即导航，绝不重复 approve。
        submitted.value = true
        window.location.replace(result.redirect)
    } catch (error) {
        // 2FA 失败：保留输入允许重试（票据未消费，会话仍有效）。
        codeError.value = getApiErrorMessage(error, t('mcp.stepup.approveFailed'))
    } finally {
        submitting.value = false
    }
}

async function deny(): Promise<void> {
    denySubmitting.value = true
    try {
        await denyMcpStepUpApi(ticket.value)
    } catch {
        // 拒绝幂等：票据可能已消费（并发/重放），同样视为已拒绝。
    } finally {
        denySubmitting.value = false
    }
    denied.value = true
}
</script>

<template>
    <div class="mcp-stepup">
        <!-- 承载卡片：居中对齐，无页面标题壳（hide_sidebar 路由） -->
        <div class="mcp-stepup__card sm-panel">
            <div v-if="loading" class="mcp-stepup__state">
                <v-progress-circular indeterminate color="primary" />
                <div class="text-body-2 text-medium-emphasis">{{ t('mcp.stepup.loading') }}</div>
            </div>

            <div v-else-if="failed" class="mcp-stepup__state">
                <v-icon size="40" color="error">mdi-shield-off-outline</v-icon>
                <div class="text-body-1 font-weight-medium">{{ t('mcp.stepup.failedTitle') }}</div>
                <div class="text-body-2 text-medium-emphasis">{{ failMessage }}</div>
                <v-btn variant="outlined" size="small" class="mt-4" to="/">
                    {{ t('mcp.stepup.backToHome') }}
                </v-btn>
            </div>

            <div v-else-if="denied" class="mcp-stepup__state">
                <v-icon size="40" color="warning">mdi-shield-off-outline</v-icon>
                <div class="text-body-1 font-weight-medium">{{ t('mcp.stepup.deniedTitle') }}</div>
                <div class="text-body-2 text-medium-emphasis">{{ t('mcp.stepup.deniedHint') }}</div>
            </div>

            <div v-else-if="submitted" class="mcp-stepup__state">
                <v-progress-circular indeterminate color="success" />
                <div class="text-body-2 text-medium-emphasis">{{ t('mcp.stepup.redirecting') }}</div>
            </div>

            <div v-else-if="!info" class="mcp-stepup__state">
                <v-icon size="40" color="error">mdi-close-circle</v-icon>
                <div class="text-body-1 font-weight-medium">{{ t('mcp.stepup.failedTitle') }}</div>
            </div>

            <!-- 载荷：client 名 + scope 风险 + TOTP 批准 -->
            <form
                v-else
                class="mcp-stepup__form"
                @submit.prevent="approve"
            >
                <v-icon size="40" :color="info.scope_level === 'system' ? 'error' : 'warning'">
                    mdi-shield-account-outline
                </v-icon>
                <h1 class="text-h5 mcp-stepup__heading">{{ t('mcp.stepup.title') }}</h1>
                <div class="text-body-2 text-medium-emphasis">
                    {{ t('mcp.stepup.subtitle', { credential: info.credential_name }) }}
                </div>

                <div class="mcp-stepup__client">
                    <div class="text-caption text-medium-emphasis">{{ t('mcp.stepup.clientLabel') }}</div>
                    <code class="mcp-stepup__mono">{{ info.client_id }}</code>
                </div>

                <div
                    class="mcp-stepup__risk"
                    :class="info.scope_level === 'system' ? 'mcp-stepup__risk--system' : 'mcp-stepup__risk--danger'"
                >
                    <v-icon size="20" color="inherit">mdi-alert-circle</v-icon>
                    <div>
                        <div class="text-body-2 font-weight-medium">
                            {{ te(scopeLabelKey) ? t(scopeLabelKey) : info.scope_level }}
                        </div>
                        <div class="text-caption">{{ t('mcp.stepup.riskHint') }}</div>
                    </div>
                </div>

                <v-alert v-if="!info.has_two_factor" type="error" variant="tonal" density="compact">
                    {{ t('mcp.stepup.noTwoFactor') }}
                </v-alert>

                <div class="mcp-stepup__code-field">
                    <v-text-field
                        v-model="code"
                        maxlength="6"
                        :label="t('mcp.stepup.codeLabel')"
                        :hint="t('mcp.stepup.codeHint')"
                        persistent-hint
                        :error="Boolean(codeError)"
                        :error-messages="codeError ? [codeError] : []"
                        density="compact"
                        variant="outlined"
                        class="mcp-stepup__code-input"
                        autocomplete="one-time-code"
                        inputmode="numeric"
                    />
                </div>

                <div class="mcp-stepup__actions">
                    <v-btn
                        type="button"
                        variant="outlined"
                        :loading="denySubmitting"
                        :disabled="!info.has_two_factor || submitting"
                        @click="deny"
                    >
                        {{ t('mcp.stepup.deny') }}
                    </v-btn>
                    <v-btn
                        type="submit"
                        color="primary"
                        :loading="submitting"
                        :disabled="!codeValid || !info.has_two_factor"
                    >
                        {{ t('mcp.stepup.approve', { scope: te(scopeLabelKey) ? t(scopeLabelKey) : info.scope_level }) }}
                    </v-btn>
                </div>
            </form>
        </div>
    </div>
</template>

<style scoped>
.mcp-stepup { display: flex; min-height: 100%; padding: 16px; }
.mcp-stepup__card { border: 1px solid rgba(var(--v-theme-on-surface), 0.12); border-radius: 12px; flex: 1 1 auto; margin: auto; max-width: 520px; padding: 24px; width: 100%; }
.mcp-stepup__state { align-items: center; display: flex; flex-direction: column; gap: 10px; padding: 24px 0; text-align: center; }
.mcp-stepup__form { display: grid; gap: 14px; }
.mcp-stepup__heading { margin: 0; }
.mcp-stepup__client { display: grid; gap: 4px; }
.mcp-stepup__mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; word-break: break-all; }
.mcp-stepup__risk { align-items: center; background: rgba(var(--v-theme-warning, 245, 158, 11), 0.14); border: 1px solid rgba(var(--v-theme-warning, 245, 158, 11), 0.4); border-radius: 8px; display: flex; gap: 10px; padding: 10px 12px; }
.mcp-stepup__risk--system { background: rgba(var(--v-theme-error, 255, 82, 82), 0.14); border-color: rgba(var(--v-theme-error, 255, 82, 82), 0.4); }
.mcp-stepup__code-field { display: grid; gap: 4px; }
.mcp-stepup__actions { align-items: center; display: flex; gap: 10px; }
</style>
