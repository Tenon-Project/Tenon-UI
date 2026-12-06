<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import QRCode from 'qrcode'
import type { TwoFactorMethod, TwoFactorVerifierStyle } from '../model'
import { inputLengthForStyle } from '../model'

const props = withDefaults(defineProps<{
  modelValue: string
  method?: TwoFactorMethod | null
  style?: TwoFactorVerifierStyle | null
  context?: Record<string, any>
  error?: boolean
  errorMessage?: string
  disabled?: boolean
  loading?: boolean
}>(), {
  modelValue: '',
  method: null,
  style: null,
  context: () => ({}),
  error: false,
  errorMessage: '',
  disabled: false,
  loading: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
  complete: [value: string]
  submit: []
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
const qrcodeField = computed(() => String(props.style?.props?.qrcode_field || 'qrcode'))
const secretField = computed(() => String(props.style?.props?.secret_field || 'secret'))
const qrcode = computed(() => String(props.context?.[qrcodeField.value] || props.context?.qrcode || ''))
const secret = computed(() => String(props.context?.[secretField.value] || props.context?.secret || ''))
const inputLength = computed(() => inputLengthForStyle(props.style, Number(props.method?.client_config?.code_length) || 6))

async function renderQrCode() {
  await nextTick()
  if (!canvasRef.value || !qrcode.value) return
  await QRCode.toCanvas(canvasRef.value, qrcode.value, { width: 180, margin: 1 })
}

function update(value: string) {
  const next = String(value || '')
  emit('update:modelValue', next)
  if (next.length >= inputLength.value) emit('complete', next)
}

watch(qrcode, renderQrCode, { immediate: true })
</script>

<template>
  <div class="two-factor-bind-qrcode">
    <canvas v-if="qrcode" ref="canvasRef" class="two-factor-bind-qrcode__canvas"></canvas>
    <v-text-field
      v-if="secret"
      :model-value="secret"
      class="two-factor-bind-qrcode__secret mt-3"
      density="compact"
      variant="outlined"
      readonly
      hide-details
      prepend-inner-icon="mdi-key-outline"
    />
    <v-otp-input
      :model-value="modelValue"
      class="two-factor-bind-qrcode__otp mt-4"
      :length="inputLength"
      type="password"
      variant="outlined"
      :disabled="disabled || loading"
      :error="error"
      @update:model-value="update"
      @keydown.enter.prevent="$emit('submit')"
    />
    <div v-if="errorMessage" class="text-error text-caption mt-2">
      {{ errorMessage }}
    </div>
  </div>
</template>

<style scoped>
.two-factor-bind-qrcode {
  display: flex;
  width: 100%;
  flex-direction: column;
  align-items: center;
}

.two-factor-bind-qrcode__canvas {
  width: 180px;
  height: 180px;
}

.two-factor-bind-qrcode__secret {
  inline-size: min(100%, 320px);
  min-inline-size: min(100%, 240px);
}

.two-factor-bind-qrcode__otp {
  inline-size: 100%;
}

.two-factor-bind-qrcode__otp :deep(.v-otp-input__content) {
  justify-content: center;
  gap: 8px;
  width: 100%;
}

.two-factor-bind-qrcode__otp :deep(.v-otp-input__field) {
  flex: 1 1 40px;
  min-width: 0;
  max-width: 48px;
}

@media (max-width: 640px) {
  .two-factor-bind-qrcode__secret {
    inline-size: 100%;
    min-inline-size: 0;
  }

  .two-factor-bind-qrcode__otp :deep(.v-otp-input__content) {
    gap: 6px;
  }
}
</style>
