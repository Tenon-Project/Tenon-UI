<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import ForceBindVerifyEmail from "@/components/dialogs/TwoFactor/force_bind/verify_email.vue";
import ForceBindVerifyCode from "@/components/dialogs/TwoFactor/force_bind/verify_code.vue";
import {useUserStore} from "@/store/userInfo";
import message from "@/scripts/utils/message";

export default defineComponent({
  name: "ForceBindTwoFactor",
  components: {ForceBindVerifyCode, ForceBindVerifyEmail},
  data() {
    return {
      flag: true,
      step: 1,
      bindContext: {},
      submitting: false,
    }
  },
  props: {
    close: { type: Function, default: () => {} },
    confirm: { type: Function, default: () => {} },
    previewSendEmailCode: { type: Function, default: null },
    previewVerifyEmailCode: { type: Function, default: null },
    previewConfirmCode: { type: Function, default: null },
    previewEmail: { type: String, default: '' },
  },
  methods: {
    async submitCurrentStep() {
      /**
       * 提交并下一步
       */
      if (this.submitting) return
      this.submitting = true
      try {
        switch (this.step) {
        case 1: {
          const res = this.$refs.verify_email.submit()
          if (!res) {
            return
          }
          const response = await res
          if (!response) return
          const data = response.data; if (!data) return;
          this.bindContext = data
          this.step = 2
          break
        }
        case 2: {
          const res = this.$refs.verify_code.submit()
          if (!res) {
            return
          }
          const response = await res
          if (!response) return
          this.bindContext = {}
          useUserStore().enable2FA = true
          this.step = 3
          break
        }
      }
      } catch (err) {
        message.showApiError(this, err)
      } finally {
        this.submitting = false
      }
    },
    finish() {
      this.close()
    }
  },
  computed: {
    steps() {
      return [
        this.$t('twoFactor.steps.email'),
        this.$t('twoFactor.steps.token'),
        this.$t('twoFactor.steps.complete'),
      ]
    }
  }
})
</script>

<template>
  <v-dialog
    v-model="flag"
    @close="close()"
    persistent
    max-width="760"
  >
    <v-card
      class="force-bind-dialog"
      rounded="lg"
      data-test="force-bind-dialog"
    >
      <v-card-text class="force-bind-dialog__content">
        <div class="force-bind-dialog__heading">
          <h3 class="text-h5 font-weight-bold">{{ $t('twoFactor.bind.title') }}</h3>
          <p class="text-body-2 text-medium-emphasis">
          {{ $t('twoFactor.bind.forceSubtitle') }}
          </p>
        </div>


        <div class="force-bind-dialog__steps" aria-label="绑定步骤">
          <template v-for="(label, index) in steps" :key="label">
            <div
              class="force-bind-dialog__step"
              :class="{ 'is-active': step === index + 1, 'is-complete': step > index + 1 }"
            >
              <span class="force-bind-dialog__step-index">
                <v-icon v-if="step > index + 1" icon="mdi-check" size="18" />
                <span v-else>{{ index + 1 }}</span>
              </span>
              <strong>{{ label }}</strong>
            </div>
            <div
              v-if="index < steps.length - 1"
              class="force-bind-dialog__connector"
              :class="{ 'is-complete': step > index + 1 }"
              aria-hidden="true"
            />
          </template>
        </div>

        <div class="force-bind-dialog__body">
          <ForceBindVerifyEmail
            v-if="step === 1"
            ref="verify_email"
            :disabled="submitting"
            :send-email-code="previewSendEmailCode"
            :verify-email-code="previewVerifyEmailCode"
            :preview-email="previewEmail"
          />

          <ForceBindVerifyCode
            v-else-if="step === 2"
            ref="verify_code"
            :context="bindContext"
            :disabled="submitting"
            :loading="submitting"
            :confirm-code="previewConfirmCode"
          />

          <v-empty-state v-else icon="mdi-check-decagram" data-test="force-bind-complete">
              <template v-slot:media>
                <v-icon color="green"></v-icon>
              </template>

              <template v-slot:title>
                <div class="text-h6">
                  {{ $t('twoFactor.bind.completeTitle') }}
                </div>
              </template>

              <template v-slot:text>
                <div class="text-medium-emphasis text-caption">
                  {{ $t('twoFactor.bind.completeText') }}
                </div>
              </template>
            </v-empty-state>
        </div>

        <div class="force-bind-dialog__actions">
          <v-btn
            v-if="step < steps.length"
            color="primary"
            variant="flat"
            block
            :loading="submitting"
            :disabled="submitting"
            data-test="force-bind-submit"
            @click="submitCurrentStep"
          >
            {{ $t('twoFactor.actions.submitNext') }}
          </v-btn>
          <v-btn
            v-else
            color="primary"
            variant="flat"
            block
            data-test="force-bind-finish"
            @click="finish"
          >
            {{ $t('twoFactor.bind.completeTitle') }}
          </v-btn>
        </div>

      </v-card-text>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.force-bind-dialog__content {
  display: grid;
  gap: 20px;
  padding: 32px;
}

.force-bind-dialog__heading {
  display: grid;
  gap: 8px;
  text-align: center;
}

.force-bind-dialog__heading p {
  margin: 0;
}

.force-bind-dialog__steps {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  overflow-x: auto;
  scrollbar-width: none;
}

.force-bind-dialog__steps::-webkit-scrollbar {
  display: none;
}

.force-bind-dialog__step {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex: 0 0 auto;
  color: rgba(var(--v-theme-on-surface), 0.56);
  text-align: left;
}

.force-bind-dialog__step-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: rgba(var(--v-theme-on-surface), 0.1);
  color: rgb(var(--v-theme-on-surface));
  font-weight: 700;
}

.force-bind-dialog__step strong {
  font-weight: 700;
}

.force-bind-dialog__step.is-active {
  color: rgb(var(--v-theme-primary));
}

.force-bind-dialog__step.is-active .force-bind-dialog__step-index,
.force-bind-dialog__step.is-complete .force-bind-dialog__step-index {
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
}

.force-bind-dialog__connector {
  height: 2px;
  flex: 1 1 64px;
  max-width: 96px;
  min-width: 32px;
  background: rgba(var(--v-theme-on-surface), 0.24);
}

.force-bind-dialog__connector.is-complete {
  background: rgb(var(--v-theme-primary));
}

.force-bind-dialog__body {
  min-height: 0;
}

.force-bind-dialog__actions {
  display: grid;
}

.force-bind-dialog__actions :deep(.v-btn__content) {
  min-width: 0;
  white-space: normal;
  line-height: 1.25;
}

@media (max-width: 640px) {
  .force-bind-dialog__content {
    gap: 18px;
    padding: 24px;
  }

  .force-bind-dialog__steps {
    gap: 8px;
    justify-content: flex-start;
  }

  .force-bind-dialog__step strong {
    font-size: 13px;
    white-space: nowrap;
  }

  .force-bind-dialog__step {
    gap: 8px;
  }

  .force-bind-dialog__step-index {
    width: 34px;
    height: 34px;
  }

  .force-bind-dialog__connector {
    flex: 0 0 28px;
    min-width: 28px;
    max-width: 28px;
  }
}
</style>
