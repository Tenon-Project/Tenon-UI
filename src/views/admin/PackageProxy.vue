<template>
  <section class="sm-page package-proxy-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon icon="mdi-package-variant-closed" size="26" />
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('packageProxy.title') }}</h1>
        </div>
      </div>
      <div class="sm-page__actions">
        <v-btn
          color="primary"
          prepend-icon="mdi-refresh"
          :loading="loading"
          @click="loadPage"
        >
          {{ $t('common.actions.refresh') }}
        </v-btn>
        <v-btn
          v-if="canConfigure"
          color="primary"
          prepend-icon="mdi-plus"
          @click="openGroupDialog()"
        >
          {{ $t('packageProxy.groups.create') }}
        </v-btn>
      </div>
    </header>

    <v-alert v-if="errorMessage" type="error" variant="tonal" density="compact" class="mb-4">
      {{ errorMessage }}
    </v-alert>

    <v-row v-if="loading" aria-live="polite">
      <v-col cols="12" md="6" lg="4">
        <v-skeleton-loader type="card" />
      </v-col>
      <v-col cols="12" md="6" lg="4">
        <v-skeleton-loader type="card" />
      </v-col>
      <v-col cols="12" md="6" lg="4">
        <v-skeleton-loader type="card" />
      </v-col>
    </v-row>

    <template v-else>
      <!-- 用量概览 -->
      <div class="pp-usage-grid mb-6" aria-live="polite">
        <div class="pp-usage-tile">
          <v-icon icon="mdi-database-outline" />
          <div>
            <span>{{ $t('packageProxy.usage.usedBytes') }}</span>
            <strong>{{ formatBytes(usage?.used_bytes ?? 0) }}</strong>
          </div>
        </div>
        <div class="pp-usage-tile">
          <v-icon icon="mdi-arrow-expand-all" />
          <div>
            <span>{{ $t('packageProxy.usage.maxBytes') }}</span>
            <strong>{{ usage?.max_cache_bytes ? formatBytes(usage.max_cache_bytes) : $t('packageProxy.usage.unlimited') }}</strong>
          </div>
        </div>
        <div class="pp-usage-tile">
          <v-icon icon="mdi-file-check-outline" />
          <div>
            <span>{{ $t('packageProxy.usage.readyFiles') }}</span>
            <strong>{{ usage?.ready_files ?? 0 }}</strong>
          </div>
        </div>
        <div class="pp-usage-tile">
          <v-icon icon="mdi-lock-outline" />
          <div>
            <span>{{ $t('packageProxy.usage.lockedFiles') }}</span>
            <strong>{{ usage?.locked_files ?? 0 }}</strong>
          </div>
        </div>
      </div>

      <!-- 权限不足态 -->
      <v-alert
        v-if="!canRead"
        type="info"
        variant="tonal"
        class="mb-4"
      >
        {{ $t('common.feedback.permissionDenied') }}
      </v-alert>

      <template v-else>
        <!-- 源组列表 -->
        <div v-if="groups.length === 0" class="text-center py-8">
          <v-icon icon="mdi-package-variant-closed" size="48" class="mb-2" />
          <p class="text-medium-emphasis">{{ $t('packageProxy.groups.empty') }}</p>
        </div>

        <v-row v-else>
          <v-col v-for="group in groups" :key="group.group_id" cols="12" md="6" lg="4">
            <v-card variant="outlined" class="pp-group-card">
              <v-card-title class="d-flex align-center ga-2">
                <span class="text-truncate">{{ group.name }}</span>
                <v-chip v-if="group.is_default" size="x-small" color="primary">
                  {{ $t('packageProxy.groups.defaultChip') }}
                </v-chip>
                <v-spacer />
                <v-chip
                  size="x-small"
                  :color="group.enabled ? 'success' : 'grey'"
                >
                  {{ group.enabled ? $t('packageProxy.groups.enabledChip') : $t('packageProxy.groups.disabledChip') }}
                </v-chip>
              </v-card-title>
              <v-card-subtitle class="text-truncate">{{ group.group_id }}</v-card-subtitle>
              <v-card-text>
                <div class="text-body-2 text-medium-emphasis mb-2">
                  {{ $t('packageProxy.groups.mirrorCount', { count: group.mirror_count }) }}
                </div>
                <div class="d-flex ga-2 flex-wrap">
                  <v-btn
                    size="small"
                    variant="tonal"
                    prepend-icon="mdi-eye"
                    @click="openGroupDetail(group.group_id)"
                  >
                    {{ $t('common.actions.detail') }}
                  </v-btn>
                  <v-btn
                    v-if="canConfigure"
                    size="small"
                    variant="tonal"
                    prepend-icon="mdi-pencil"
                    @click="openGroupDialog(group)"
                  >
                    {{ $t('common.actions.edit') }}
                  </v-btn>
                  <v-menu v-if="canConfigure">
                    <template #activator="{ props }">
                      <v-btn size="small" variant="tonal" v-bind="props" icon="mdi-dots-vertical" />
                    </template>
                    <v-list density="compact">
                      <v-list-item
                        prepend-icon="mdi-delete-outline"
                        base-color="error"
                        @click="confirmDeleteGroup(group)"
                      >
                        <v-list-item-title>{{ $t('common.actions.delete') }}</v-list-item-title>
                      </v-list-item>
                    </v-list>
                  </v-menu>
                </div>
              </v-card-text>
            </v-card>
          </v-col>
        </v-row>

        <!-- 预热任务 -->
        <div class="d-flex align-center ga-2 mt-8 mb-2">
          <h2 class="text-h6">{{ $t('packageProxy.preheats.title') }}</h2>
          <v-spacer />
          <v-btn
            v-if="canPreheat"
            color="primary"
            size="small"
            prepend-icon="mdi-fire"
            @click="preheatDialog = true"
          >
            {{ $t('packageProxy.preheats.create') }}
          </v-btn>
        </div>
        <v-alert
          v-if="preheats.length === 0"
          type="info"
          variant="tonal"
          density="compact"
        >
          {{ $t('packageProxy.preheats.empty') }}
        </v-alert>
        <v-data-table-server
          v-else
          :headers="preheatHeaders"
          :items="preheats"
          :items-length="preheats.length"
          :loading="loading"
          hide-default-footer
          density="compact"
          class="elevation-0"
        >
          <template #item.status="{ item }">
            <v-chip size="x-small" :color="preheatStatusColor(item.status)">
              {{ $t(`packageProxy.preheats.status.${item.status}`) }}
            </v-chip>
          </template>
          <template #item.created_at="{ item }">
            {{ displayDateTime(item.created_at) }}
          </template>
          <template #item.actions="{ item }">
            <v-btn
              v-if="canPreheat && !isTerminal(item.status)"
              size="x-small"
              variant="text"
              color="error"
              @click="cancelPreheat(item.job_id)"
            >
              {{ $t('common.actions.cancel') }}
            </v-btn>
          </template>
        </v-data-table-server>

        <!-- 清理（危险操作分离） -->
        <div v-if="canCleanup" class="d-flex justify-end mt-8">
          <v-btn
            color="warning"
            variant="tonal"
            prepend-icon="mdi-broom"
            :loading="cleanupRunning"
            @click="confirmCleanup"
          >
            {{ $t('packageProxy.cleanup.trigger') }}
          </v-btn>
        </div>
      </template>
    </template>

    <!-- 新建/编辑源组对话框 -->
    <v-dialog v-model="groupDialog" max-width="560">
      <v-card>
        <v-card-title>
          {{ editingGroup ? $t('packageProxy.groups.editTitle') : $t('packageProxy.groups.createTitle') }}
        </v-card-title>
        <v-form ref="groupForm" @submit.prevent="submitGroup">
          <v-card-text>
            <v-text-field
              v-model="groupFormModel.group_id"
              :label="$t('packageProxy.groups.fields.groupId')"
              :disabled="!!editingGroup"
              :rules="[v => !!v || $t('common.validation.required')]"
            />
            <v-text-field
              v-model="groupFormModel.name"
              :label="$t('packageProxy.groups.fields.name')"
              :rules="[v => !!v || $t('common.validation.required')]"
            />
            <v-switch
              v-model="groupFormModel.enabled"
              :label="$t('packageProxy.groups.fields.enabled')"
              color="primary"
            />
            <v-switch
              v-model="groupFormModel.is_default"
              :label="$t('packageProxy.groups.fields.isDefault')"
              color="primary"
            />
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" @click="groupDialog = false">
              {{ $t('common.actions.close') }}
            </v-btn>
            <v-btn color="primary" type="submit" :loading="saving">
              {{ $t('common.actions.save') }}
            </v-btn>
          </v-card-actions>
        </v-form>
      </v-card>
    </v-dialog>

    <!-- 源组详情（侧拉语义：镜像健康投影） -->
    <v-dialog v-model="detailDialog" max-width="640">
      <v-card>
        <v-card-title class="d-flex align-center ga-2">
          {{ detail?.name }}
          <v-spacer />
          <v-btn icon="mdi-close" variant="text" size="small" @click="detailDialog = false" />
        </v-card-title>
        <v-card-text v-if="detail">
          <div v-if="detail.mirrors.length === 0" class="text-medium-emphasis py-4">
            {{ $t('packageProxy.mirrors.empty') }}
          </div>
          <v-list v-else density="compact">
            <v-list-item
              v-for="mirror in detail.mirrors"
              :key="mirror.index_url"
              :title="mirror.index_url"
            >
              <template #append>
                <v-chip size="x-small" :color="healthColor(mirror.health_status)">
                  {{ $t(`packageProxy.mirrors.health.${mirror.health_status}`) }}
                </v-chip>
              </template>
            </v-list-item>
          </v-list>
        </v-card-text>
      </v-card>
    </v-dialog>

    <!-- 预热创建对话框 -->
    <v-dialog v-model="preheatDialog" max-width="560">
      <v-card>
        <v-card-title>{{ $t('packageProxy.preheats.createTitle') }}</v-card-title>
        <v-form @submit.prevent="submitPreheat">
          <v-card-text>
            <v-textarea
              v-model="preheatForm.requirements_text"
              :label="$t('packageProxy.preheats.fields.requirements')"
              :placeholder="'requests==2.31.0'"
              rows="5"
              :rules="[v => !!v.trim() || $t('common.validation.required')]"
            />
            <v-text-field
              v-model="preheatForm.idempotency_key"
              :label="$t('packageProxy.preheats.fields.idempotencyKey')"
              :rules="[v => !!v.trim() || $t('common.validation.required')]"
            />
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" @click="preheatDialog = false">
              {{ $t('common.actions.close') }}
            </v-btn>
            <v-btn color="primary" type="submit" :loading="saving">
              {{ $t('common.actions.confirm') }}
            </v-btn>
          </v-card-actions>
        </v-form>
      </v-card>
    </v-dialog>

    <!-- 删除确认（危险操作二次确认） -->
    <v-dialog v-model="deleteDialog" max-width="420">
      <v-card>
        <v-card-title>{{ $t('packageProxy.groups.deleteTitle') }}</v-card-title>
        <v-card-text>
          {{ $t('packageProxy.groups.deleteConfirm', { name: deletingGroup?.name }) }}
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="deleteDialog = false">
            {{ $t('common.actions.close') }}
          </v-btn>
          <v-btn color="error" :loading="saving" @click="doDeleteGroup">
            {{ $t('common.actions.delete') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import packageProxyApi from '@/shared/api/package_proxy'
import { hasPermission } from '@/shared/session/user'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import { showRequestError } from '@/scripts/utils/apiError'
import message from '@/scripts/utils/message'

interface SourceGroupRow {
  group_id: string
  name: string
  enabled: boolean
  is_default: boolean
  policy_revision: number
  mirror_count: number
}

interface MirrorRow {
  index_url: string
  enabled: boolean
  health_status: string
  has_credentials: boolean
}

interface GroupDetail {
  group_id: string
  name: string
  enabled: boolean
  is_default: boolean
  policy_revision: number
  mirrors: MirrorRow[]
}

interface PreheatRow {
  job_id: string
  status: string
  requested_by: string
  created_at: string
}

interface UsageInfo {
  used_bytes: number
  max_cache_bytes: number
  ready_files: number
  locked_files: number
}

const { t } = useI18n()
const loading = ref(false)
const saving = ref(false)
const errorMessage = ref('')
const groups = ref<SourceGroupRow[]>([])
const preheats = ref<PreheatRow[]>([])
const usage = ref<UsageInfo | null>(null)
const detail = ref<GroupDetail | null>(null)
const detailDialog = ref(false)

const canRead = computed(() => hasPermission('package_proxy.read'))
const canConfigure = computed(() => hasPermission('package_proxy.configure'))
const canPreheat = computed(() => hasPermission('package_proxy.preheat'))
const canCleanup = computed(() => hasPermission('package_proxy.cleanup'))

const preheatHeaders = computed(() => [
  { title: t('packageProxy.preheats.fields.idempotencyKey'), key: 'requested_by' },
  { title: t('packageProxy.preheats.fields.status'), key: 'status' },
  { title: t('packageProxy.preheats.fields.createdAt'), key: 'created_at' },
  { title: t('common.fields.actions'), key: 'actions', sortable: false },
])

const groupDialog = ref(false)
const editingGroup = ref<SourceGroupRow | null>(null)
const groupFormModel = reactive({ group_id: '', name: '', enabled: true, is_default: false })

const preheatDialog = ref(false)
const preheatForm = reactive({ requirements_text: '', idempotency_key: '' })

const deleteDialog = ref(false)
const deletingGroup = ref<SourceGroupRow | null>(null)
const cleanupRunning = ref(false)

const displayDateTime = (value: string | null | undefined) =>
  displayBrowserDateTime(value, value || '-')

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`
}

function preheatStatusColor(status: string): string {
  if (status === 'succeeded') return 'success'
  if (status === 'failed') return 'error'
  if (status === 'partial') return 'warning'
  if (status === 'cancelled') return 'grey'
  return 'info'
}

function healthColor(status: string): string {
  if (status === 'healthy') return 'success'
  if (status === 'degraded') return 'warning'
  if (status === 'down') return 'error'
  return 'grey'
}

function isTerminal(status: string): boolean {
  return ['succeeded', 'failed', 'cancelled', 'partial'].includes(status)
}

async function loadPage(): Promise<void> {
  if (!canRead.value) return
  loading.value = true
  errorMessage.value = ''
  try {
    const [groupsResp, preheatsResp, usageResp] = await Promise.all([
      packageProxyApi.listGroups(),
      packageProxyApi.listPreheats(),
      packageProxyApi.getUsage(),
    ])
    groups.value = (groupsResp.data?.data ?? []) as SourceGroupRow[]
    preheats.value = (preheatsResp.data?.data ?? []) as PreheatRow[]
    usage.value = (usageResp.data?.data ?? null) as UsageInfo | null
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
    errorMessage.value = t('packageProxy.loadFailed')
  } finally {
    loading.value = false
  }
}

function openGroupDialog(group?: SourceGroupRow): void {
  editingGroup.value = group ?? null
  groupFormModel.group_id = group?.group_id ?? ''
  groupFormModel.name = group?.name ?? ''
  groupFormModel.enabled = group?.enabled ?? true
  groupFormModel.is_default = group?.is_default ?? false
  groupDialog.value = true
}

async function submitGroup(): Promise<void> {
  saving.value = true
  try {
    if (editingGroup.value) {
      await packageProxyApi.updateGroup(editingGroup.value.group_id, {
        name: groupFormModel.name,
        enabled: groupFormModel.enabled,
        is_default: groupFormModel.is_default,
      })
    } else {
      await packageProxyApi.createGroup({
        group_id: groupFormModel.group_id,
        name: groupFormModel.name,
        enabled: groupFormModel.enabled,
        is_default: groupFormModel.is_default,
        index_hosts: [],
        file_hosts: [],
      })
    }
    groupDialog.value = false
    message.showSuccess(null, t('common.feedback.success'))
    await loadPage()
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    saving.value = false
  }
}

async function openGroupDetail(groupId: string): Promise<void> {
  try {
    const resp = await packageProxyApi.getGroupDetail(groupId)
    detail.value = resp.data?.data as GroupDetail
    detailDialog.value = true
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  }
}

function confirmDeleteGroup(group: SourceGroupRow): void {
  deletingGroup.value = group
  deleteDialog.value = true
}

async function doDeleteGroup(): Promise<void> {
  if (!deletingGroup.value) return
  saving.value = true
  try {
    await packageProxyApi.deleteGroup(deletingGroup.value.group_id)
    deleteDialog.value = false
    message.showSuccess(null, t('common.feedback.success'))
    await loadPage()
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    saving.value = false
  }
}

async function submitPreheat(): Promise<void> {
  saving.value = true
  try {
    await packageProxyApi.createPreheat({
      requirements_text: preheatForm.requirements_text,
      idempotency_key: preheatForm.idempotency_key,
    })
    preheatDialog.value = false
    message.showSuccess(null, t('packageProxy.preheats.created'))
    await loadPage()
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    saving.value = false
  }
}

async function cancelPreheat(jobId: string): Promise<void> {
  try {
    await packageProxyApi.preheatAction(jobId, 'cancel')
    message.showSuccess(null, t('packageProxy.preheats.cancelRequested'))
    await loadPage()
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  }
}

async function confirmCleanup(): Promise<void> {
  cleanupRunning.value = true
  try {
    const resp = await packageProxyApi.triggerCleanup()
    const data = resp.data?.data
    message.showSuccess(null, t('packageProxy.cleanup.done', { count: data?.evicted ?? 0 }))
    await loadPage()
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    cleanupRunning.value = false
  }
}

onMounted(loadPage)
</script>

<style scoped>
.pp-usage-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}

.pp-usage-tile {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
}

.pp-usage-tile span {
  display: block;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.pp-group-card {
  height: 100%;
}
</style>
