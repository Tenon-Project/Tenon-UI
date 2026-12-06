<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import permissionApi from '@/shared/api/permission'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import type { PermissionCatalogItem, PermissionCheckResult } from '@/types/permission'

const props = defineProps<{
  catalog: PermissionCatalogItem[]
}>()

const { t } = useI18n()

const userId = ref<number | null>(null)
const permissionCode = ref('')
const ctxKey = ref('')
const ctxValue = ref('')
const checking = ref(false)
const result = ref<PermissionCheckResult | null>(null)

async function runCheck(): Promise<void> {
  if (!userId.value || !permissionCode.value.trim()) {
    message.showWarning(null, t('permissionManagement.inspector.inputRequired'))
    return
  }
  checking.value = true
  try {
    const contexts: Record<string, string> = {}
    if (ctxKey.value && ctxValue.value.trim()) {
      contexts[ctxKey.value] = ctxValue.value.trim()
    }
    result.value = await permissionApi.checkPermission(userId.value, permissionCode.value.trim(), contexts)
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    checking.value = false
  }
}
</script>

<template>
  <div>
    <v-card variant="outlined" class="pa-4 mb-4">
      <v-row dense align="center">
        <v-col cols="12" sm="3">
          <v-text-field
            v-model.number="userId"
            type="number"
            :label="t('permissionManagement.inspector.userId')"
            density="compact"
            variant="outlined"
            hide-details
          />
        </v-col>
        <v-col cols="12" sm="4">
          <v-combobox
            v-model="permissionCode"
            :items="props.catalog.map((c) => c.code)"
            :label="t('permissionManagement.inspector.permissionCode')"
            density="compact"
            variant="outlined"
            hide-details
          />
        </v-col>
        <v-col cols="6" sm="2">
          <v-select
            v-model="ctxKey"
            :items="[
              { title: t('permissionManagement.contexts.global'), value: '' },
              { title: t('permissionManagement.contexts.nodeGroup'), value: 'node_group' },
              { title: t('permissionManagement.contexts.node'), value: 'node' },
            ]"
            density="compact"
            variant="outlined"
            hide-details
          />
        </v-col>
        <v-col cols="6" sm="2">
          <v-text-field
            v-model="ctxValue"
            :disabled="!ctxKey"
            :label="t('permissionManagement.fields.contextValue')"
            density="compact"
            variant="outlined"
            hide-details
          />
        </v-col>
        <v-col cols="12" sm="1">
          <v-btn color="primary" block :loading="checking" @click="runCheck">
            {{ t('permissionManagement.inspector.check') }}
          </v-btn>
        </v-col>
      </v-row>
    </v-card>

    <v-card v-if="result" variant="outlined" class="pa-4">
      <div class="d-flex align-center ga-3 mb-3">
        <v-chip :color="result.allowed ? 'success' : 'error'" variant="flat">
          {{ result.allowed ? t('permissionManagement.triState.allow') : t('permissionManagement.triState.deny') }}
        </v-chip>
        <span class="font-weight-medium">{{ result.userName }} (#{{ result.userId }})</span>
        <code>{{ result.code }}</code>
        <v-chip size="small" variant="tonal">
          {{ t(`permissionManagement.inspector.reason.${result.reason}`) }}
        </v-chip>
      </div>

      <div v-if="result.matchedRule" class="mb-3">
        <div class="text-subtitle-2 mb-1">{{ t('permissionManagement.inspector.matchedRule') }}</div>
        <v-alert :type="result.matchedRule.value ? 'success' : 'error'" variant="tonal" density="compact">
          <div>
            <strong>{{ result.matchedRule.node }}</strong>
            ({{ result.matchedRule.sourceType === 'user' ? t('permissionManagement.inspector.userDirect') : `${result.matchedRule.sourceGroupName} · w:${result.matchedRule.weight}` }})
          </div>
          <div v-if="result.matchedRule.inheritanceChain.length > 0" class="text-caption mt-1">
            {{ t('permissionManagement.inspector.inheritanceChain') }}:
            {{ result.matchedRule.inheritanceChain.join(' → ') }}
          </div>
        </v-alert>
      </div>

      <div v-if="result.overriddenRules.length > 0">
        <div class="text-subtitle-2 mb-1">{{ t('permissionManagement.inspector.overriddenRules') }}</div>
        <v-table density="compact">
          <thead>
            <tr>
              <th>{{ t('permissionManagement.fields.nodeExpression') }}</th>
              <th>{{ t('permissionManagement.fields.effect') }}</th>
              <th>{{ t('permissionManagement.inspector.source') }}</th>
              <th>{{ t('permissionManagement.fields.weight') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(rule, idx) in result.overriddenRules" :key="idx">
              <td><code>{{ rule.node }}</code></td>
              <td>{{ rule.value ? t('permissionManagement.triState.allow') : t('permissionManagement.triState.deny') }}</td>
              <td>{{ rule.sourceType === 'user' ? t('permissionManagement.inspector.userDirect') : rule.sourceGroupName }}</td>
              <td>{{ rule.weight }}</td>
            </tr>
          </tbody>
        </v-table>
      </div>
    </v-card>
  </div>
</template>
