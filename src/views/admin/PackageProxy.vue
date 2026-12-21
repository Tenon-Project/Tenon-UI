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

        <v-expansion-panels class="mt-6" variant="accordion">
          <v-expansion-panel :title="t('packageProxy.cache')" @group:selected="onCachePanel">
            <v-expansion-panel-text>
              <v-form v-if="canConfigure" class="d-flex align-center flex-wrap ga-3 mb-4" @submit.prevent="savePolicy">
                <v-text-field v-model.number="capacity" type="number" min="0" step="any" :label="t('packageProxy.capacity')" hide-details />
                <v-switch v-model="autoClean" :label="t('packageProxy.autoClean')" hide-details />
                <v-btn type="submit" :loading="saving">{{ t('common.actions.save') }}</v-btn>
              </v-form>
              <v-text-field v-model="query" :label="t('packageProxy.search')" append-inner-icon="mdi-magnify" @click:append-inner="loadFiles(1)" @keyup.enter="loadFiles(1)" />
              <v-list density="compact">
                <v-list-item v-for="file in files" :key="file.id" :title="file.filename" :subtitle="formatBytes(file.size)">
                  <template #append>
                    <v-btn v-if="canLock" :icon="file.locked ? 'mdi-lock' : 'mdi-lock-open-outline'" :aria-label="t(file.locked ? 'packageProxy.unlock' : 'packageProxy.lock')" variant="text" :disabled="saving" @click="toggleLock(file)" />
                  </template>
                </v-list-item>
              </v-list>
              <v-btn icon="mdi-chevron-left" variant="text" :disabled="filePage <= 1" @click="loadFiles(filePage - 1)" />
              {{ filePage }}
              <v-btn icon="mdi-chevron-right" variant="text" :disabled="files.length < 20" @click="loadFiles(filePage + 1)" />
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>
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
            <v-btn variant="text" size="small" @click="showJob(item.job_id)">{{ t('packageProxy.details') }}</v-btn>
            <v-btn v-if="canPreheat && ['failed', 'partial'].includes(item.status)" variant="text" size="small" @click="retry(item.job_id)">{{ t('packageProxy.retry') }}</v-btn>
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
            :loading="cleanupRunning || !!cleanupTicket"
            @click="cleanupDialog = true"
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
            <v-textarea v-model="groupFormModel.index" rows="2" :label="t('packageProxy.indexHosts')" placeholder="https://pypi.org" />
            <v-textarea v-model="groupFormModel.files" rows="2" :label="t('packageProxy.fileHosts')" placeholder="https://files.pythonhosted.org" />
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
                <v-btn v-if="canConfigure" icon="mdi-key" size="small" variant="text" :aria-label="t('packageProxy.rotate')" @click="rotationUrl = mirror.index_url" />
              </template>
            </v-list-item>
          </v-list>
          <template v-if="canConfigure">
            <v-form class="mt-4" @submit.prevent="addSource('mirror')">
              <v-text-field v-model="source.url" :label="t('packageProxy.mirror')" placeholder="https://pypi.org/simple/" />
              <v-btn type="submit" :disabled="!source.url" :loading="saving">{{ t('common.actions.save') }}</v-btn>
            </v-form>
            <v-form class="mt-5" @submit.prevent="addSource('rule')">
              <v-text-field v-model="source.pattern" :label="t('packageProxy.pattern')" placeholder="torch*" />
              <v-btn type="submit" :disabled="!source.pattern" :loading="saving">{{ t('common.actions.save') }}</v-btn>
            </v-form>
            <v-form class="mt-5" @submit.prevent="addSource('origin')">
              <v-text-field v-model="source.origin" :label="t('packageProxy.origin')" />
              <v-text-field v-model="source.sha" label="SHA-256" />
              <v-btn type="submit" :disabled="!source.origin || !source.sha" :loading="saving">{{ t('common.actions.save') }}</v-btn>
            </v-form>
          </template>
          <v-form class="mt-5" @submit.prevent="preview">
            <v-text-field v-model="sample" :label="t('packageProxy.preview')" append-inner-icon="mdi-magnify" @click:append-inner="preview" @update:model-value="match = ''" />
            <strong>{{ match }}</strong>
          </v-form>
        </v-card-text>
      </v-card>
    </v-dialog>

    <GuardConfirmDialog v-if="confirmPreflight" v-model="confirmOpen" :preflight="confirmPreflight"
      :kind-label="t('packageProxy.cleanup.trigger')" :summary="t('packageProxy.cleanup.trigger')"
      @confirmed="completeConfirm" @cancelled="cancelConfirm" />
    <v-dialog v-model="cleanupDialog" max-width="460">
      <v-card>
        <v-card-text>
          <v-text-field v-model.number="cleanupMiB" type="number" min="0" step="1" :label="t('packageProxy.cleanupSize')" />
          {{ t('packageProxy.confirmCleanup') }}
        </v-card-text>
        <v-card-actions>
          <v-btn @click="cleanupDialog = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="error" :loading="cleanupRunning" :disabled="!validTarget" @click="confirmCleanup">{{ t('packageProxy.cleanup.trigger') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    <v-dialog :model-value="!!rotationUrl" max-width="460" @update:model-value="closeRotation">
      <v-card :title="t('packageProxy.rotate')">
        <v-form @submit.prevent="rotate">
          <v-card-text>
            <p class="text-break mb-4">{{ rotationUrl }}</p>
            <v-text-field v-model="account" autocomplete="off" :label="t('packageProxy.mirrorUser')" />
            <v-text-field v-model="secret" autocomplete="new-password" type="password" :label="t('packageProxy.mirrorSecret')" />
          </v-card-text>
          <v-card-actions>
            <v-btn @click="closeRotation">{{ t('common.actions.cancel') }}</v-btn>
            <v-btn type="submit" :disabled="!account.trim() || !secret.trim()" :loading="saving">{{ t('common.actions.save') }}</v-btn>
          </v-card-actions>
        </v-form>
      </v-card>
    </v-dialog>
    <v-dialog v-model="jobVisible" max-width="640">
      <v-card :title="t('packageProxy.details')">
        <v-card-text>
          <v-chip v-if="job" :color="preheatStatusColor(job.status)">{{ t(`packageProxy.preheats.status.${job.status}`) }}</v-chip>
          <v-progress-linear v-if="job && !isTerminal(job.status)" indeterminate class="my-3" />
          <v-alert v-if="job?.failure_reason" type="error">{{ job.failure_reason }}</v-alert>
          <v-list-item v-for="row in job?.items" :key="row.filename" :title="row.filename" :subtitle="row.failure_reason || row.result" />
        </v-card-text>
        <v-card-actions><v-btn @click="jobVisible = false">{{ t('common.actions.close') }}</v-btn></v-card-actions>
      </v-card>
    </v-dialog>
    <!-- 预热创建对话框 -->
    <v-dialog v-model="preheatDialog" max-width="560">
      <v-card>
        <v-card-title>{{ $t('packageProxy.preheats.createTitle') }}</v-card-title>
        <v-form @submit.prevent="submitPreheat">
          <v-card-text>
            <v-select v-model="target.architecture" :items="['x86_64', 'aarch64', 'loongarch64']" :label="t('packageProxy.arch')" />
            <v-text-field v-model="target.python_version" label="Python" />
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
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { PollingClient } from '@/shared/polling'
import GuardConfirmDialog from '@/features/guard-cards/surfaces/GuardConfirmDialog.vue'
import { useGuard } from '@/views/guard/composables/useGuard'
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
  index_hosts: string[]
  file_hosts: string[]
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
  lru_eviction_enabled: boolean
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
const groupFormModel = reactive({ group_id: '', name: '', index: '', files: '', enabled: true, is_default: false })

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
    groups.value = (groupsResp.data ?? []) as SourceGroupRow[]
    preheats.value = (preheatsResp.data ?? []) as PreheatRow[]
    usage.value = (usageResp.data ?? null) as UsageInfo | null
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
  groupFormModel.index = group?.index_hosts.join('\n') ?? ''
  groupFormModel.files = group?.file_hosts.join('\n') ?? ''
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
        expected_revision: editingGroup.value.policy_revision,
        index_hosts: groupFormModel.index.trim().split(/\s+/).filter(Boolean),
        file_hosts: groupFormModel.files.trim().split(/\s+/).filter(Boolean),
        name: groupFormModel.name,
        enabled: groupFormModel.enabled,
        is_default: groupFormModel.is_default,
      })
    } else {
      await packageProxyApi.createGroup({
        group_id: groupFormModel.group_id,
        index_hosts: groupFormModel.index.trim().split(/\s+/).filter(Boolean),
        file_hosts: groupFormModel.files.trim().split(/\s+/).filter(Boolean),
        name: groupFormModel.name,
        enabled: groupFormModel.enabled,
        is_default: groupFormModel.is_default,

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
    Object.assign(source, { url: '', pattern: '', origin: '', sha: '' })
    match.value = ''
    const resp = await packageProxyApi.getGroupDetail(groupId)
    detail.value = resp.data as GroupDetail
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
      target: { ...target },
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

const { run, confirmPreflight, confirmOpen, completeConfirm, cancelConfirm } = useGuard()
const cleanupMiB = ref(0)
const validTarget = computed(() => Number.isInteger(cleanupMiB.value) && cleanupMiB.value >= 0 &&
  Number.isSafeInteger(cleanupMiB.value * 1048576))
const cleanupTicket = ref('')
let cleanupDeadline = 0
const cacheOpen = ref(false)
async function confirmCleanup(): Promise<void> {
  if (cleanupRunning.value || cleanupTicket.value || !validTarget.value) return
  cleanupDialog.value = false
  cleanupRunning.value = true
  try {
    const payload = { target_free_bytes: cleanupMiB.value * 1048576 }
    const submit = async (token?: string) => {
      const { data } = await packageProxyApi.triggerCleanup(payload, token)
      if (data.pending_approval) {
        message.showSuccess(null, t('packageProxy.pendingApproval'))
        return
      }
      if (!data.accepted || !data.ticket) throw new Error(t('common.feedback.operationFailed'))
      cleanupTicket.value = data.ticket
      cleanupDeadline = Date.now() + 300000
      message.showSuccess(null, t('packageProxy.cleanup.accepted'))
    }
    const result = await run({ kind: 'package_proxy.cleanup', payload,
      submit: receipt => submit(receipt.token), submitPending: () => submit() })
    if (result.state === 'denied') throw new Error(result.message)
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    cleanupRunning.value = false
  }
}

interface CacheFile { id: string; filename: string; size: number; locked: boolean }
interface JobDetail { job_id: string; status: string; failure_reason: string; items: { filename: string; result: string; failure_reason: string }[] }
const canLock = computed(() => hasPermission('package_proxy.lock'))
const target = reactive({ platform: 'linux', architecture: 'x86_64', python_version: '3.11' })
const source = reactive({ url: '', pattern: '', origin: '', sha: '' })
const sample = ref('')
const match = ref('')
const capacity = ref(0)
const autoClean = ref(true)
const files = ref<CacheFile[]>([])
const filePage = ref(1)
const query = ref('')
const job = ref<JobDetail>()
const jobVisible = ref(false)
const cleanupDialog = ref(false)
const rotationUrl = ref('')
const account = ref('')
const secret = ref('')
function closeRotation() {
  rotationUrl.value = account.value = secret.value = ''
}
function rotate() {
  const group = detail.value
  if (!group || !rotationUrl.value || !canConfigure.value) return
  return action(async () => {
    try {
      await packageProxyApi.rotateMirror(group.group_id, {
        index_url: rotationUrl.value, expected_revision: group.policy_revision,
        username: account.value, secret: secret.value,
      })
      message.showSuccess(null, t('common.feedback.success'))
    } finally {
      closeRotation()
      await openGroupDetail(group.group_id)
      await loadPage()
    }
  })
}

async function action(fn: () => Promise<void>) {
  if (saving.value) return
  saving.value = true
  try { await fn() }
  catch (error) { showRequestError(message, null, error, t('common.feedback.operationFailed')) }
  finally { saving.value = false }
}

function addSource(kind: 'mirror' | 'rule' | 'origin') {
  const group_id = detail.value?.group_id
  if (!group_id) return
  return action(async () => {
    if (kind === 'mirror') await packageProxyApi.createMirror(group_id, { index_url: source.url.trim() })
    if (kind === 'rule') await packageProxyApi.createRule({ group_id, rule_kind: 'package_rule', package_pattern: source.pattern.trim() })
    if (kind === 'origin') await packageProxyApi.createOrigin({ group_id, url: source.origin.trim(), sha256: source.sha.trim() })
    message.showSuccess(null, t('common.feedback.success'))
    await openGroupDetail(group_id)
    await loadPage()
  })
}

function preview() {
  match.value = ''
  const input = sample.value.trim()
  if (!input) return
  return action(async () => {
    const response = await packageProxyApi.match(input)
    if (sample.value.trim() === input && detailDialog.value) match.value = response.data.name
  })
}
function showJob(id: string) {
  return action(async () => {
    job.value = (await packageProxyApi.getPreheatDetail(id)).data
    jobVisible.value = true
  })
}
function retry(id: string) {
  return action(async () => { await packageProxyApi.preheatAction(id, 'retry'); await loadPage() })
}
async function fetchFiles(page: number) {
  files.value = (await packageProxyApi.artifacts(query.value, page)).data
  filePage.value = page
}
function loadFiles(page: number) { return action(() => fetchFiles(page)) }
function onCachePanel({ value }: { value: boolean }) {
  cacheOpen.value = value
  if (!value) return
  capacity.value = (usage.value?.max_cache_bytes ?? 0) / 1073741824
  autoClean.value = usage.value?.lru_eviction_enabled ?? true
  void loadFiles(1)
}
function toggleLock(file: CacheFile) {
  return action(async () => {
    if (file.locked) await packageProxyApi.unlockArtifact(file.id)
    else await packageProxyApi.lockArtifact(file.id)
    await fetchFiles(filePage.value)
    usage.value = (await packageProxyApi.getUsage()).data
  })
}
function savePolicy() {
  return action(async () => {
    await packageProxyApi.updatePolicy({ max_cache_bytes: Math.round(capacity.value * 1073741824), lru_eviction_enabled: autoClean.value })
    usage.value = (await packageProxyApi.getUsage()).data
    message.showSuccess(null, t('common.feedback.success'))
  })
}
const cleanupUpdates = new PollingClient(async signal => {
  if (Date.now() > cleanupDeadline) {
    cleanupTicket.value = ''
    showRequestError(message, null, new Error(t('packageProxy.cleanupTimeout')), t('packageProxy.cleanupTimeout'))
    return
  }
  const { data } = await packageProxyApi.cleanupResult(cleanupTicket.value, signal)
  if (signal.aborted || data.status === 'pending') return
  cleanupTicket.value = ''
  if (data.status === 'done') {
    const summary = t('packageProxy.cleanupResult', { count: data.evicted, size: formatBytes(data.freed_bytes), failed: data.failed_skipped })
    if (data.failed_skipped) showRequestError(message, null, new Error(summary), summary)
    else message.showSuccess(null, summary)
  } else {
    showRequestError(message, null, new Error(t('common.feedback.operationFailed')), t('common.feedback.operationFailed'))
  }
  await loadPage()
  if (cacheOpen.value) await loadFiles(filePage.value)
}, { interval: 3000, enabled: () => !!cleanupTicket.value && !document.hidden && canCleanup.value && !saving.value })
const updates = new PollingClient(async signal => {
  const current = jobVisible.value ? job.value : undefined
  const rows = preheats.value
  const [list, info] = await Promise.all([
    packageProxyApi.listPreheats({}, signal),
    current && !isTerminal(current.status) ? packageProxyApi.getPreheatDetail(current.job_id, signal) : undefined,
  ])
  if (signal.aborted || !canRead.value || rows !== preheats.value || loading.value || saving.value) return
  preheats.value = list.data
  if (info && jobVisible.value && job.value === current) job.value = info.data
}, {
  interval: 5000,
  enabled: () => !document.hidden && canRead.value && !loading.value && !saving.value &&
    (preheats.value.some(row => !isTerminal(row.status)) ||
      Boolean(jobVisible.value && job.value && !isTerminal(job.value.status))),
})
onMounted(() => { void loadPage(); updates.start(); cleanupUpdates.start() })
onUnmounted(() => { updates.stop(); cleanupUpdates.stop(); cancelConfirm(); closeRotation() })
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
