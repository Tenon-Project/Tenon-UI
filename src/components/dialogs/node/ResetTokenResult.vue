<script lang="ts">
import { defineComponent } from 'vue'
import message from "@/scripts/utils/message"

export default defineComponent({
  name: "ResetTokenResult",
  props: {
    flag: {
      type: Boolean,
      required: true
    },
    token: {
      type: String,
      default: ''
    },
    nodeName: {
      type: String,
      default: ''
    }
  },
  emits: ['close'],
  methods: {
    async copyToken() {
      if (!this.token) return
      try {
        await navigator.clipboard.writeText(this.token)
        message.showSuccess(this, this.$t('common.feedback.copySuccess'))
      } catch (e) {
        message.showError(this, this.$t('node.configGuide.messages.copyFailed'))
      }
    },
    close() {
      this.$emit('close')
    }
  }
})
</script>

<template>
  <v-dialog
    :model-value="flag"
    max-width="560px"
    width="min(560px, calc(100vw - 24px))"
    persistent
    scrollable
  >
    <v-card class="reset-token-result">
      <v-card-title class="d-flex align-center justify-space-between">
        <span>{{ $t('node.list.resetTokenResult.title') }}</span>
        <v-btn icon="mdi-close" size="small" variant="text" rounded="lg" @click="close"></v-btn>
      </v-card-title>

      <v-card-text>
        <v-alert type="warning" variant="tonal" density="comfortable" class="mb-4">
          {{ $t('node.list.resetTokenResult.warning') }}
        </v-alert>

        <div v-if="nodeName" class="mb-3">
          <span class="text-subtitle-2 text-medium-emphasis">{{ $t('node.configGuide.fields.nodeName') }}</span>
          <div class="text-body-1 mt-1">{{ nodeName }}</div>
        </div>

        <div class="mb-2">
          <span class="text-subtitle-2 text-medium-emphasis">{{ $t('node.list.resetTokenResult.newToken') }}</span>
        </div>
        <v-sheet class="token-box" border rounded>
          <code class="token-text">{{ token }}</code>
          <v-btn size="small" variant="tonal" prepend-icon="mdi-content-copy" @click="copyToken" class="ml-2">
            {{ $t('common.actions.copy') }}
          </v-btn>
        </v-sheet>
      </v-card-text>

      <v-card-actions>
        <v-spacer/>
        <v-btn color="primary" variant="flat" rounded="lg" @click="close">{{ $t('common.actions.confirm') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.reset-token-result {
  border-radius: 8px;
}

.token-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 14px;
  background: rgb(var(--v-theme-surface-variant));
}

.token-text {
  font-size: 13px;
  line-height: 1.5;
  word-break: break-all;
  white-space: pre-wrap;
  color: rgb(var(--v-theme-on-surface-variant));
}
</style>
