<template>
  <div class="install-bg">
    <div class="install-container">
      <InstallWizardFrame
        :steps="stepItems"
        :model-value="step"
        :submitting="submitting"
        :next-disabled="nextDisabled"
        :next-icon="nextButtonIcon"
        :show-previous="step > 1 && step < 5"
        :previous-text="$t('install.actions.previous')"
        :next-text="nextButtonText"
        @previous="goPrevious"
        @next="handleNext"
        @select-step="goToStep"
      >
        <template #banner>
          <v-alert
            v-if="failedStep"
            type="warning"
            variant="tonal"
            density="comfortable"
            class="install-resume-alert"
          >
            <div class="d-flex flex-wrap align-center justify-space-between ga-3">
              <div>
                <div class="font-weight-bold">{{ t('install.state.resumeTitle') }}</div>
                <div class="text-caption">
                  {{ t('install.state.resumeFailedText', {
                    step: t('install.progress.steps.' + failedStep.step),
                  }) }}
                </div>
                <div class="text-caption">
                  {{ t('install.state.resumeRestartHint') }}
                </div>
              </div>
              <v-btn
                color="primary"
                variant="tonal"
                prepend-icon="mdi-restart"
                @click="restartInstall"
              >
                {{ t('install.state.restartInstall') }}
              </v-btn>
            </div>
          </v-alert>
        </template>

        <KeepAlive :include="['StepInfrastructure', 'StepConnectionTest', 'StepAdmin', 'StepSiteSecurity']">
          <StepInfrastructure
            v-if="step === 1"
            :key="`infra-${wizardSessionKey}`"
            ref="step0"
            :focus-section="focusInfraSection"
          />
          <StepWelcome
            v-else-if="step === 2"
            :key="`conn-${wizardSessionKey}`"
            ref="step1"
            :install-data="installData"
            :active="step === 2"
            @status-change="handleConnectionStatusChange"
            @edit-config="handleEditInfraConfig"
          />
          <StepAdmin
            v-else-if="step === 3"
            :key="`admin-${wizardSessionKey}`"
            ref="step2"
          />
          <StepSiteSecurity
            v-else-if="step === 4"
            :key="`security-${wizardSessionKey}`"
            ref="step3"
            :install-data="installData"
          />
        </KeepAlive>

        <StepComplete
          v-if="step === 5"
          :key="`complete-${wizardSessionKey}-${completeAttemptKey}`"
          ref="step4"
          :install-data="installData"
          @back-to-config="handleBackToConfig"
        />

        <template #footer>
          <div
            v-if="completedBackendSteps.length"
            class="d-flex flex-wrap justify-center align-center ga-2 mt-2"
          >
            <span class="text-caption text-medium-emphasis">{{ t('install.progress.title') }}:</span>
            <v-chip
              v-for="s in completedBackendSteps"
              :key="s.step"
              color="success"
              size="small"
              variant="tonal"
              prepend-icon="mdi-check"
            >
              {{ t('install.progress.steps.' + s.step) }}
            </v-chip>
          </div>
        </template>
      </InstallWizardFrame>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import StepInfrastructure from "@/components/install/StepInfrastructure.vue"
import StepWelcome from "@/components/install/StepWelcome.vue"
import StepAdmin from "@/components/install/StepAdmin.vue"
import StepSiteSecurity from "@/components/install/StepSiteSecurity.vue"
import StepComplete from "@/components/install/StepComplete.vue"
import InstallWizardFrame from "@/components/install/InstallWizardFrame.vue"
import message from "@/scripts/utils/message"
import { getInstallStateApi } from "@/shared/api/install"
import type { InstallStatePayload, InstallProgressStep } from "@/types/install"

const { t } = useI18n()

interface InstallData {
  database: any
  redis: any
  s3: any
  tdengine: any
  admin: any
  basic: any
  security: any
  external: any
}
type StepValidationResult =
  | { valid: true; data?: any }
  | { valid: false; error?: string }
type InstallStepExpose = {
  validate?: () => Promise<StepValidationResult> | StepValidationResult
}

const step = ref<number>(1)
const submitting = ref<boolean>(false)
const wizardSessionKey = ref<number>(1)
const completeAttemptKey = ref<number>(1)
const focusInfraSection = ref<string>('')
const connectionSummary = ref<{ allOk: boolean; checking: boolean }>({ allOk: false, checking: false })

const installData = ref<InstallData>({
  database: null,
  redis: null,
  s3: null,
  tdengine: null,
  admin: null,
  basic: null,
  security: null,
  external: null,
})

const step0 = ref<InstallStepExpose | null>(null)
const step1 = ref<InstallStepExpose | null>(null)
const step2 = ref<InstallStepExpose | null>(null)
const step3 = ref<InstallStepExpose | null>(null)
const step4 = ref<InstallStepExpose | null>(null)

const stepItems = computed(() => [
  t('install.steps.infrastructure'),
  t('install.steps.test'),
  t('install.steps.admin'),
  t('install.steps.security'),
  t('install.steps.complete'),
])

const stepRefs = [step0, step1, step2, step3, step4]

const nextButtonText = computed(() => {
  if (step.value === 1) return t('install.actions.nextTest')
  if (step.value === 4) return t('install.actions.start')
  return t('install.actions.next')
})

const nextButtonIcon = computed(() => (
  step.value === 4 ? 'mdi-rocket-launch-outline' : 'mdi-arrow-right'
))

const nextDisabled = computed(() => (
  step.value === 2 && (connectionSummary.value.checking || !connectionSummary.value.allOk)
))

const installState = ref<InstallStatePayload | null>(null)
const loadingState = ref(false)

/** 后端安装进度：current_step 为后端步骤名，与向导步号是两套编号。 */
const progress = computed<InstallProgressStep[]>(() => installState.value?.progress?.steps || [])

const failedStep = computed<InstallProgressStep | null>(
  () => progress.value.find((item) => item.status === 'failed') || null,
)

const completedBackendSteps = computed<InstallProgressStep[]>(
  () => progress.value.filter((item) => item.status === 'complete'),
)

/** 上次安装中断后表单数据不可恢复（config.json 已回滚），从第一步重新开始，
 *  并清空已收集的各步数据与子步骤校验状态，避免残留态误导下一次填写。 */
function restartInstall() {
  step.value = 1
  focusInfraSection.value = ''
  connectionSummary.value = { allOk: false, checking: false }
  wizardSessionKey.value += 1
  installData.value = {
    database: null,
    redis: null,
    s3: null,
    tdengine: null,
    admin: null,
    basic: null,
    security: null,
    external: null,
  }
}

async function loadInstallState() {
  loadingState.value = true
  try {
    const res: any = await getInstallStateApi()
    installState.value = (res.data || null) as InstallStatePayload | null
  } catch (error) {
    console.error('加载安装状态失败:', error)
  } finally {
    loadingState.value = false
  }
}

onMounted(loadInstallState)

function goPrevious() {
  step.value = Math.max(1, step.value - 1)
}

function goToStep(targetStep: number) {
  if (targetStep >= 1 && targetStep < step.value && step.value < 5) {
    step.value = targetStep
  }
}

function handleConnectionStatusChange(status: { allOk: boolean; checking: boolean }) {
  connectionSummary.value = status
}

async function handleEditInfraConfig(section = '') {
  focusInfraSection.value = ''
  step.value = 1
  if (section) {
    await nextTick()
    focusInfraSection.value = section
  }
}

function handleBackToConfig(targetStep = 1) {
  step.value = Math.min(Math.max(1, targetStep), 4)
}

async function handleNext() {
  const idx = step.value - 1
  const refEl = stepRefs[idx]?.value
  if (!refEl?.validate) {
    step.value = Math.min(step.value + 1, stepItems.value.length)
    return
  }

  submitting.value = true
  try {
    const result = await refEl.validate()
    if (result.valid) {
      if (idx === 0 && result.data) {
        installData.value.database = result.data.database
        installData.value.redis = result.data.redis
        installData.value.s3 = result.data.s3
        installData.value.tdengine = result.data.tdengine
        const external: Record<string, any> = {}
        if (result.data.s3) external.s3 = result.data.s3
        if (result.data.tdengine) external.tdengine = result.data.tdengine
        if (result.data.email) external.email = result.data.email
        installData.value.external = Object.keys(external).length ? external : null
      } else if (idx === 2 && result.data) {
        installData.value.admin = result.data
      } else if (idx === 3 && result.data) {
        installData.value.basic = result.data.site
        installData.value.security = result.data.security
        completeAttemptKey.value += 1
      }
      step.value = Math.min(step.value + 1, stepItems.value.length)
    } else if (result.error) {
      message.showError(null, result.error)
    }
  } catch (e) {
    message.showError(null, t('common.feedback.operationFailed'))
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.install-bg {
  min-height: 100vh;
  overflow-y: auto;
  background: rgb(var(--v-theme-background));
}

.install-container {
  width: 100%;
  min-height: 100vh;
}

.install-resume-alert {
  border-radius: 10px;
}
</style>
