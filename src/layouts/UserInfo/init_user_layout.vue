<script setup lang="ts">
import { computed, ref, onBeforeMount } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import bus from 'vue3-eventbus'
import Init_user_finish from "@/components/initUser/finish.vue"
import Init_user_info from "@/components/initUser/edit_info.vue"
import InitUserBindTwoFactor from "@/components/initUser/bind_two_factor.vue"
import InitUserFlowFrame from "@/components/initUser/InitUserFlowFrame.vue"
import bus_constant from "@/scripts/constant/bus_constant"
import {
  currentUserSnapshot,
  markCurrentUserInitialized,
  markCurrentUserTwoFactorEnabled,
  refreshCurrentUser,
} from "@/shared/session/user"
import message from "@/scripts/utils/message"
import { showRequestError } from "@/scripts/utils/apiError"

const router = useRouter()
const { t } = useI18n()

const step = ref<number>(1)
const submitting = ref(false)
const twoFactorBindContext = ref<Record<string, any>>({})
const initializedProfile = ref<{ username: string; email: string }>({
  username: '',
  email: '',
})
const edit_user_info = ref<InstanceType<typeof Init_user_info> | null>(null)
const bind_two_factor = ref<InstanceType<typeof InitUserBindTwoFactor> | null>(null)
const forceTwoFactorBind = computed(() => !!((window as any).$web_config?.serverConfig?.forceTwoFactorBind))
const step_item = computed<string[]>(() => {
  if (forceTwoFactorBind.value) {
    return [
      t('userInfo.init.steps.editInfo'),
      t('userInfo.init.steps.bindToken'),
      t('userInfo.init.steps.complete'),
    ]
  }
  return [
    t('userInfo.init.steps.editInfo'),
    t('userInfo.init.steps.complete'),
  ]
})

onBeforeMount(() => {
  const snapshot = currentUserSnapshot()
  initializedProfile.value = {
    username: snapshot.userName || '',
    email: snapshot.email || '',
  }
  if (!snapshot.isNewUser) {
    router.push({ name: "dashboard" })
  }
})

function isThenable(value: unknown): value is Promise<unknown> {
  return !!value && typeof (value as Promise<unknown>).then === 'function'
}

async function submit_and_next() {
  if (submitting.value) return
  submitting.value = true
  try {
    const canAdvance = await submitCurrentStep(step.value)
    if (canAdvance) {
      step.value = Math.min(step.value + 1, step_item.value.length)
    }
  } finally {
    submitting.value = false
  }
}

async function submitCurrentStep(stepNum: number) {
  switch (stepNum) {
    case 1: {
      const formInstance = edit_user_info.value as any
      const submit = formInstance?.submit()
      if (isThenable(submit)) {
        try {
          const res: any = await submit
          initializedProfile.value = {
            username: String(formInstance?.user_name || initializedProfile.value.username || ''),
            email: String(formInstance?.email || initializedProfile.value.email || ''),
          }
          if (forceTwoFactorBind.value) {
            twoFactorBindContext.value = res.data || {}
          } else {
            markCurrentUserInitialized()
            refreshCurrentUser()
          }
          bus.emit(bus_constant.UPDATE_USER_INFO)
          return true
        } catch (err: any) {
          if (err !== 'close') showRequestError(message, null, err)
        }
      }
      return false
    }
    case 2: {
      const submit = bind_two_factor.value?.submit()
      if (isThenable(submit)) {
        try {
          const res: any = await submit
          if (!res) return false
          markCurrentUserInitialized()
          markCurrentUserTwoFactorEnabled()
          refreshCurrentUser()
          bus.emit(bus_constant.UPDATE_USER_INFO)
          return true
        } catch (err: any) {
          if (err !== 'close') showRequestError(message, null, err)
        }
      }
      return false
    }
    default:
      return false
  }
}

function finish() {
  router.push({ name: "dashboard" })
}
</script>

<template>
  <InitUserFlowFrame
    :steps="step_item"
    :model-value="step"
    :submitting="submitting"
    :next-text="$t('twoFactor.actions.submitNext')"
    :finish-text="$t('userInfo.init.enterSystem')"
    @next="submit_and_next"
    @finish="finish"
  >
    <init_user_info v-if="step === 1" ref="edit_user_info" />
    <InitUserBindTwoFactor
      v-else-if="step === 2 && forceTwoFactorBind"
      ref="bind_two_factor"
      :context="twoFactorBindContext"
      @request-submit="submit_and_next"
    />
    <init_user_finish
      v-else
      :username="initializedProfile.username"
      :email="initializedProfile.email"
    />
  </InitUserFlowFrame>
</template>

<style scoped>

</style>
