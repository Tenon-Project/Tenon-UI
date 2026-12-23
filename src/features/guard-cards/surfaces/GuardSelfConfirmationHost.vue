<template>
  <v-dialog v-if="selfConfirmation" :model-value="true" persistent max-width="680" width="calc(100vw - 24px)">
    <GuardOfflineConfirm
      :key="selfConfirmation.id"
      embedded
      :ticket="selfConfirmation.ticket"
      :confirmation-id="selfConfirmation.id"
      @confirmed="accept"
      @cancelled="cancel"
      @deferred="defer"
    />
  </v-dialog>
</template>

<script setup lang="ts">
import { watch } from 'vue'
import { useRoute } from 'vue-router'
import { currentUserSnapshot } from '@/shared/session/user'
import { authenticationRevision } from '@/shared/auth/tokenStorage'
import GuardOfflineConfirm from '@/views/guard/GuardOfflineConfirm.vue'
import { selfConfirmation, selfConfirmationAccepted, selfConfirmationCancelled, selfConfirmationDeferred, closeSelfConfirmationOnContextChange } from './selfConfirmation'

const route = useRoute()
function accept() { const id = selfConfirmation.value?.id; if (id) void selfConfirmationAccepted(id) }
function defer() { const id = selfConfirmation.value?.id; if (id) selfConfirmationDeferred(id) }
function cancel() { const id = selfConfirmation.value?.id; if (id) selfConfirmationCancelled(id) }
watch(() => [route.fullPath, currentUserSnapshot().id, authenticationRevision.value], closeSelfConfirmationOnContextChange, { flush: 'post' })
</script>
