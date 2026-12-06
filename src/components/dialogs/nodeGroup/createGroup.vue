<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SelectUser from '@/components/input/selectUser.vue'
import SelectNode from '@/components/input/selectNode.vue'
import NodeGroupUseRules from '@/components/input/nodeGroupsUseRules.vue'
import message from '@/scripts/utils/message'
import nodeGroupApi from '@/shared/api/node_group'
import type { GroupRule } from '@/types/node'

type Identifier = string | number
type FormField = 'group_name' | 'group_leader' | 'group_nodes'
type RuleField = 'users' | 'week' | 'start_time' | 'end_time'

interface UserOption {
  id: Identifier
  userName?: string
}

interface WeekOption {
  title?: string
  value: string
}

interface PermissionRule extends GroupRule {
  users: Array<Identifier | UserOption>
  week: Array<string | WeekOption>
  start_time: string
  end_time: string
}

type FormErrors = Record<FormField, string[]>
type RuleErrors = Record<RuleField, string[]>

withDefaults(defineProps<{
  flag?: boolean
}>(), {
  flag: false,
})

const emit = defineEmits<{
  close: []
  success: []
}>()

const { t } = useI18n()

const groupName = ref('')
const groupDescription = ref('')
const groupLeader = ref<Identifier | null>(null)
const groupNodes = ref<Identifier[]>([])
const permissionRules = ref<PermissionRule[]>([])
const submitting = ref(false)
const errors = ref<FormErrors>(emptyFormErrors())
const ruleErrors = ref<RuleErrors[]>([])
const formVersion = ref(0)

function emptyFormErrors(): FormErrors {
  return {
    group_name: [],
    group_leader: [],
    group_nodes: [],
  }
}

function emptyRuleErrors(): RuleErrors {
  return {
    users: [],
    week: [],
    start_time: [],
    end_time: [],
  }
}

function valueId(value: Identifier | UserOption): Identifier {
  return typeof value === 'object' ? value.id : value
}

function weekValue(value: string | WeekOption): string {
  return typeof value === 'object' ? value.value : value
}

function formatRules(rules: PermissionRule[]): PermissionRule[] {
  return rules.map(rule => ({
    users: rule.users.map(valueId),
    week: rule.week.map(weekValue),
    start_time: rule.start_time,
    end_time: rule.end_time,
  }))
}

function clearError(field: FormField): void {
  errors.value[field] = []
}

function clearErrors(): void {
  errors.value = emptyFormErrors()
  ruleErrors.value = permissionRules.value.map(emptyRuleErrors)
}

function setRuleError(index: number, field: RuleField, text: string): void {
  if (!ruleErrors.value[index]) {
    ruleErrors.value[index] = emptyRuleErrors()
  }
  ruleErrors.value[index][field] = [text]
}

function validateForm(): boolean {
  clearErrors()
  let valid = true

  if (!groupName.value.trim()) {
    errors.value.group_name = [t('cluster.group.validation.nameRequired')]
    valid = false
  }
  if (groupLeader.value === null || groupLeader.value === '') {
    errors.value.group_leader = [t('cluster.group.validation.leaderRequired')]
    valid = false
  }
  if (groupNodes.value.length === 0) {
    errors.value.group_nodes = [t('cluster.group.validation.nodesRequired')]
    valid = false
  }

  permissionRules.value.forEach((rule, index) => {
    if (rule.users.length === 0) {
      setRuleError(index, 'users', t('cluster.group.validation.ruleUsersRequired', { index: index + 1 }))
      valid = false
    } else if (groupLeader.value !== null && rule.users.some(user => String(valueId(user)) === String(groupLeader.value))) {
      setRuleError(index, 'users', t('cluster.group.validation.ruleUserLeaderDuplicated', { index: index + 1 }))
      valid = false
    }
    if (rule.week.length === 0) {
      setRuleError(index, 'week', t('cluster.group.validation.ruleWeekRequired', { index: index + 1 }))
      valid = false
    }
    if (!rule.start_time) {
      setRuleError(index, 'start_time', t('cluster.group.validation.ruleStartRequired', { index: index + 1 }))
      valid = false
    }
    if (!rule.end_time) {
      setRuleError(index, 'end_time', t('cluster.group.validation.ruleEndRequired', { index: index + 1 }))
      valid = false
    }
  })

  return valid
}

function resetForm(): void {
  groupName.value = ''
  groupDescription.value = ''
  groupLeader.value = null
  groupNodes.value = []
  permissionRules.value = []
  formVersion.value += 1
  clearErrors()
}

function close(shouldEmit = true): void {
  resetForm()
  if (shouldEmit) emit('close')
}

async function submit(): Promise<void> {
  if (submitting.value || !validateForm() || groupLeader.value === null) return

  submitting.value = true
  try {
    const response = await nodeGroupApi.create_group(
      groupName.value.trim(),
      groupDescription.value,
      groupLeader.value,
      groupNodes.value,
      formatRules(permissionRules.value),
    )
    void message.showApiSuccess(null, response, 'api.group.created')
    emit('success')
    close()
  } catch (error: unknown) {
    void message.showApiError(null, error)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <v-dialog
    activator="parent"
    :model-value="flag"
    width="calc(100% - 24px)"
    max-width="720"
    content-class="node-group-dialog"
    persistent
    scrollable
  >
    <v-card class="node-group-dialog__card" data-test="create-group-dialog">
      <v-card-title class="node-group-dialog__title">
        {{ t('cluster.group.createTitle') }}
      </v-card-title>
      <v-card-text class="node-group-dialog__content">
        <v-text-field
          v-model="groupName"
          required
          data-test="group-name"
          variant="outlined"
          density="comfortable"
          class="mb-3"
          hide-details="auto"
          type="text"
          :label="t('cluster.group.name')"
          :error-messages="errors.group_name"
          maxlength="20"
          @update:model-value="clearError('group_name')"
        />
        <v-text-field
          v-model="groupDescription"
          data-test="group-description"
          variant="outlined"
          density="comfortable"
          class="mb-3"
          hide-details
          type="text"
          :label="t('cluster.group.description')"
          maxlength="100"
        />
        <SelectUser
          :key="`leader-${formVersion}`"
          class="mb-3"
          required
          :label="t('cluster.group.leader')"
          :value="groupLeader"
          :error-messages="errors.group_leader"
          @update:select_user="value => { groupLeader = value; clearError('group_leader') }"
        />
        <SelectNode
          :key="`nodes-${formVersion}`"
          class="mb-3"
          required
          :label="t('cluster.group.selectNodesWithHint')"
          :error-messages="errors.group_nodes"
          @update="value => { groupNodes = value; clearError('group_nodes') }"
        />
        <section aria-labelledby="create-group-rules-title">
          <div id="create-group-rules-title" class="text-caption mb-2">
            {{ t('cluster.group.permissionRules') }}
          </div>
          <NodeGroupUseRules :rules="permissionRules" :rule-errors="ruleErrors" />
        </section>
      </v-card-text>
      <v-card-actions class="node-group-dialog__actions">
        <v-spacer />
        <v-btn
          data-test="submit-group"
          color="green"
          :loading="submitting"
          :disabled="submitting"
          @click="submit"
        >
          {{ t('common.actions.confirm') }}
        </v-btn>
        <v-btn
          data-test="cancel-group"
          color="red"
          :disabled="submitting"
          @click="close()"
        >
          {{ t('common.actions.cancel') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.node-group-dialog__card {
  max-height: min(88vh, 900px);
}

.node-group-dialog__title {
  min-height: 48px;
  padding: 11px 18px;
  white-space: normal;
  overflow-wrap: anywhere;
}

.node-group-dialog__content {
  min-height: 0;
  padding: 16px 18px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.node-group-dialog__actions {
  flex-wrap: wrap;
  gap: 8px;
  min-height: 48px;
  padding: 10px 18px;
}

@media (max-width: 600px) {
  .node-group-dialog__card {
    max-height: calc(100dvh - 16px);
  }

  .node-group-dialog__title {
    padding: 10px 14px;
  }

  .node-group-dialog__content {
    padding: 14px;
  }

  .node-group-dialog__actions {
    padding: 10px 14px;
  }

  .node-group-dialog__actions :deep(.v-spacer) {
    display: none;
  }

  .node-group-dialog__actions :deep(.v-btn) {
    flex: 1 1 140px;
  }
}
</style>
