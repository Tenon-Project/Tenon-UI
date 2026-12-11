<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import {
  getPluginDetailApi,
  getPermissionRisksApi,
  approvePermissionsApi
} from "@/shared/api/plugins";
import message from "@/scripts/utils/message";
import { showRequestError } from "@/scripts/utils/apiError";

const RISK_COLORS = {
  low: 'success',
  medium: 'warning',
  high: 'error',
  critical: 'error',
}

export default defineComponent({
  name: "PermissionApproveDialog",
  props: {
    modelValue: { type: Boolean, default: false },
    pluginId: { type: String, default: null },
    pluginName: { type: String, default: '' },
    approvalMode: { type: String, default: 'manual' },
    permissionDetails: { type: Array, default: () => [] },
    pluginApprovals: { type: Array, default: () => [] },
    deferSave: { type: Boolean, default: false },
  },
  emits: ['update:modelValue', 'updated'],
  data() {
    return {
      loading: false,
      plugin: null,
      riskInfo: {},
      approvedPermissions: [],
      requestedPermissions: [],
      approvalGroups: [],
      permissionError: '',
    }
  },
  computed: {
    isEnableApproval() {
      return this.approvalMode === 'enable' || this.approvalMode === 'continue'
    },
    isContinueApproval() {
      return this.approvalMode === 'continue'
    },
    isUpgradeApproval() {
      return this.approvalMode === 'upgrade'
    },
    dialogTitle() {
      if (this.approvalGroups.length > 1) {
        return this.$t('plugin.permission.batchEnableTitle', { name: this.pluginName })
      }
      const key = this.isUpgradeApproval
        ? 'plugin.permission.upgradeTitle'
        : this.isEnableApproval
          ? 'plugin.permission.enableTitle'
          : 'plugin.permission.title'
      return this.$t(key, { name: this.pluginName })
    },
    instruction() {
      if (this.approvalGroups.length > 1) {
        return this.$t('plugin.permission.batchEnableInstruction')
      }
      const key = this.isUpgradeApproval
        ? 'plugin.permission.upgradeInstruction'
        : this.isEnableApproval
          ? 'plugin.permission.enableInstruction'
          : 'plugin.permission.instruction'
      return this.$t(key)
    },
    requestedPermissionCount() {
      return this.approvalGroups.reduce((count, group) => count + group.requestedPermissions.length, 0)
    },
    missingRequiredPermissions() {
      if (!this.isEnableApproval) return []
      return this.approvalGroups.flatMap(group => group.requestedPermissions
        .filter(item => item.required !== false && !group.approvedPermissions.includes(item.permission))
        .map(item => `${group.pluginId}:${item.permission}`))
    },
    canSavePermissions() {
      return !this.isEnableApproval || this.missingRequiredPermissions.length === 0
    },
  },
  watch: {
    modelValue(val) {
      if (val && this.pluginId) {
        this.loadData()
      }
    }
  },
  methods: {
    permissionGroupsFor(group) {
      const categories = {}
      for (const detail of group.requestedPermissions) {
        const risk = detail.risk || this.getPermissionRisk(detail.permission)
        const category = detail.group || 'permission'
        if (!categories[category]) categories[category] = {}
        if (!categories[category][risk]) categories[category][risk] = []
        categories[category][risk].push({ ...detail, risk })
      }
      return ['system', 'data', 'cache', 'permission']
        .filter(category => categories[category])
        .map(category => ({
          id: category,
          label: this.capabilityGroupLabel(category),
          risks: Object.fromEntries(['critical', 'high', 'medium', 'low']
            .filter(risk => categories[category][risk])
            .map(risk => [risk, categories[category][risk]])),
        }))
    },
    capabilityGroupLabel(group) {
      return {
        system: '系统服务',
        data: '插件数据',
        cache: '缓存命名空间',
        permission: '插件权限',
      }[group] || group
    },
    requiredApprovalPermissions(group) {
      return group.requestedPermissions
        .filter(item => item.required !== false)
        .map(item => item.permission)
    },
    async loadData() {
      this.loading = true
      try {
        const requestedApprovals = this.pluginApprovals.length > 0
          ? this.pluginApprovals
          : [{
              plugin_id: this.pluginId,
              plugin_name: this.pluginName,
              permission_details: this.permissionDetails,
            }]
        const [detailResponses, riskRes] = await Promise.all([
          Promise.all(requestedApprovals.map(item => getPluginDetailApi(item.plugin_id))),
          getPermissionRisksApi()
        ])
        this.riskInfo = riskRes.data || {}
        this.approvalGroups = requestedApprovals.map((approval, index) => {
          const plugin = detailResponses[index].data
          return {
            pluginId: approval.plugin_id,
            pluginName: approval.plugin_name || plugin?.name || approval.plugin_id,
            plugin,
            approvedPermissions: [...(plugin?.approved_permissions || approval.approved_permissions || [])],
            requestedPermissions: this.buildPermissionDetails(
              plugin,
              approval.permission_details || [],
            ),
          }
        })
        this.plugin = this.approvalGroups[0]?.plugin || null
        this.approvedPermissions = this.approvalGroups[0]?.approvedPermissions || []
        this.requestedPermissions = this.approvalGroups[0]?.requestedPermissions || []
        this.permissionError = ''
        this.lockRequiredPermissions()
      } catch (e) {
        showRequestError(message, this, e, this.$t('plugin.messages.permissionLoadFailed'))
      } finally {
        this.loading = false
      }
    },
    buildPermissionDetails(plugin, permissionDetails = []) {
      const manifestDetails = plugin?.permission_requirements || []
      const manifestMap = new Map(manifestDetails.map(item => [item.permission, item]))
      const source = permissionDetails.length > 0
        ? permissionDetails.map(item => ({ ...(manifestMap.get(item.permission) || {}), ...item }))
        : manifestDetails

      if (source.length > 0) {
        return source.map(item => this.normalizePermissionDetail(item)).filter(item => item.permission)
      }

      return (plugin?.permissions || [])
        .map(permission => this.normalizePermissionDetail({ permission }))
        .filter(item => item.permission)
    },
    normalizePermissionDetail(item) {
      const permission = typeof item === 'string' ? item : (item.capability_id || item.permission)
      const risk = item.risk || this.getPermissionRisk(permission)
      return {
        permission,
        required: item.required !== false,
        purpose: item.purpose || '',
        effect: item.effect || '',
        risk,
        risk_label: item.risk_label || this.getRiskLabel(risk),
        warning: item.warning || this.getPermissionWarning(permission),
        group: item.group || 'permission',
      }
    },
    currentLocale() {
      const locale = this.$i18n?.locale
      if (locale && typeof locale === 'object' && 'value' in locale) return locale.value
      return locale || 'zh-CN'
    },
    localizeText(value) {
      if (!value) return ''
      if (typeof value === 'string') return value
      if (typeof value !== 'object') return String(value)
      const locale = this.currentLocale()
      return value[locale] || value['zh-CN'] || value.en || Object.values(value).find(Boolean) || ''
    },
    getPermissionRisk(perm) {
      for (const [riskLevel, info] of Object.entries(this.riskInfo)) {
        if (info.permissions && info.permissions[perm] !== undefined) {
          return riskLevel
        }
      }
      return 'low'
    },
    getRiskColor(risk) {
      return RISK_COLORS[risk] || 'grey'
    },
    getRiskLabel(risk) {
      return this.$te(`plugin.permission.risk.${risk}`) ? this.$t(`plugin.permission.risk.${risk}`) : risk
    },
    getPermissionWarning(perm) {
      for (const info of Object.values(this.riskInfo)) {
        if (info.permissions && info.permissions[perm]) {
          return info.permissions[perm]
        }
      }
      return ''
    },
    isApproved(group, detail) {
      return group.approvedPermissions.includes(detail.permission)
    },
    isRequiredLocked(detail) {
      return this.isEnableApproval && detail?.required !== false
    },
    lockRequiredPermissions() {
      if (!this.isEnableApproval) return
      for (const group of this.approvalGroups) {
        for (const permission of this.requiredApprovalPermissions(group)) {
          if (!group.approvedPermissions.includes(permission)) {
            group.approvedPermissions.push(permission)
          }
        }
      }
    },
    setPermission(group, permission, approved) {
      const detail = group.requestedPermissions.find(item => item.permission === permission)
      if (!approved && this.isRequiredLocked(detail)) return
      const idx = group.approvedPermissions.indexOf(permission)
      if (approved && idx < 0) {
        group.approvedPermissions.push(permission)
      } else if (!approved && idx >= 0) {
        group.approvedPermissions.splice(idx, 1)
      }
      this.permissionError = ''
    },
    togglePermission(group, detail) {
      if (this.isRequiredLocked(detail)) return
      this.setPermission(group, detail.permission, !this.isApproved(group, detail))
    },
    async savePermissions() {
      if (!this.canSavePermissions) {
        this.permissionError = this.$t('plugin.permission.requiredMissing')
        return
      }
      try {
        this.lockRequiredPermissions()
        if (!this.deferSave) {
          for (const group of this.approvalGroups) {
            await approvePermissionsApi(group.pluginId, group.approvedPermissions, {
              require_required: this.isEnableApproval
            })
          }
          message.showSuccess(this, this.$t('plugin.messages.permissionSaved'))
        } else {
          message.showSuccess(this, this.$t('plugin.messages.permissionApprovedForUpgrade'))
        }
        this.$emit('updated', {
          pluginId: this.pluginId,
          approvalMode: this.approvalMode,
          approvedPermissions: [...(this.approvalGroups[0]?.approvedPermissions || [])],
          approvedPermissionsByPlugin: Object.fromEntries(
            this.approvalGroups.map(group => [group.pluginId, [...group.approvedPermissions]])
          ),
        })
        this.$emit('update:modelValue', false)
      } catch (e) {
        showRequestError(message, this, e, this.$t('plugin.messages.permissionSaveFailed'))
      }
    }
  }
})
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    @update:model-value="$emit('update:modelValue', $event)"
    max-width="760"
    scrollable
  >
    <v-card class="permission-dialog">
      <v-card-title class="permission-dialog__header">
        <v-icon size="20" color="primary" class="flex-shrink-0">mdi-shield-key</v-icon>
        <span class="permission-dialog__title">{{ dialogTitle }}</span>
        <v-btn
          icon
          variant="text"
          size="small"
          rounded="lg"
          class="permission-dialog__close"
          :aria-label="$t('common.actions.close')"
          @click="$emit('update:modelValue', false)"
        >
          <v-icon size="18">mdi-close</v-icon>
        </v-btn>
      </v-card-title>

      <v-card-text v-if="loading" class="text-center py-8">
        <v-progress-circular indeterminate color="primary"/>
      </v-card-text>

      <v-card-text v-else-if="requestedPermissionCount === 0" class="text-center py-8">
        <v-icon size="48" color="grey-lighten-1">mdi-shield-check</v-icon>
        <div class="mt-2 text-grey">{{ $t('plugin.empty.noPermissions') }}</div>
      </v-card-text>

      <v-card-text v-else class="permission-dialog__body">
        <v-alert :type="isEnableApproval ? 'warning' : 'info'" variant="tonal" class="mb-4" density="compact">
          {{ instruction }}
        </v-alert>

        <div v-for="group in approvalGroups" :key="group.pluginId" class="permission-group mb-5">
          <div v-if="approvalGroups.length > 1" class="permission-group__plugin-title mb-3">
            <span>{{ group.pluginName }}</span>
            <span class="text-caption text-medium-emphasis">({{ group.pluginId }})</span>
          </div>
          <div v-for="category in permissionGroupsFor(group)" :key="`${group.pluginId}:${category.id}`" class="permission-category mb-4">
            <div class="permission-category__title">{{ category.label }}</div>
            <div v-for="(details, risk) in category.risks" :key="`${group.pluginId}:${category.id}:${risk}`" class="permission-risk mb-4">
              <div class="permission-risk__header">
                <v-chip :color="getRiskColor(risk)" size="small" variant="tonal" rounded="lg">
                  {{ getRiskLabel(risk) }}
                </v-chip>
                <span class="permission-risk__count">{{ $t('plugin.permission.count', {count: details.length}) }}</span>
              </div>
              <v-list density="comfortable" class="sm-outlined-list permission-list">
                <template v-for="detail in details" :key="detail.permission">
                  <v-list-item
                    class="permission-item"
                    :class="{ 'permission-item--locked': isRequiredLocked(detail) }"
                    @click="togglePermission(group, detail)"
                  >
                    <template v-slot:prepend>
                      <v-checkbox-btn
                        :model-value="isApproved(group, detail)"
                        color="primary"
                        class="permission-item__checkbox"
                        :disabled="isRequiredLocked(detail)"
                        :aria-label="detail.permission"
                        @click.stop
                        @update:model-value="setPermission(group, detail.permission, $event)"
                      />
                    </template>
                    <v-list-item-title class="permission-item__title">
                      <span class="permission-item__code">{{ detail.permission }}</span>
                      <v-chip size="x-small" :color="detail.required === false ? 'grey' : 'primary'" variant="tonal" rounded="lg">
                        {{ detail.required === false ? $t('plugin.permission.optional') : $t('plugin.permission.required') }}
                      </v-chip>
                    </v-list-item-title>
                    <v-list-item-subtitle class="permission-detail">
                      <div v-if="localizeText(detail.purpose)" class="permission-detail__row">
                        <span class="permission-detail__label">{{ $t('plugin.permission.purpose') }}:</span>
                        <span class="permission-detail__value">{{ localizeText(detail.purpose) }}</span>
                      </div>
                      <div v-if="localizeText(detail.effect)" class="permission-detail__row">
                        <span class="permission-detail__label">{{ $t('plugin.permission.effect') }}:</span>
                        <span class="permission-detail__value">{{ localizeText(detail.effect) }}</span>
                      </div>
                      <div v-if="detail.warning" class="permission-detail__warning">
                        <v-icon size="14" color="warning" class="permission-detail__warning-icon">mdi-alert-outline</v-icon>
                        <div class="permission-detail__warning-text">
                          <span class="permission-detail__label">{{ $t('plugin.permission.systemWarning') }}:</span>
                          <span class="permission-detail__value">{{ detail.warning }}</span>
                        </div>
                      </div>
                    </v-list-item-subtitle>
                  </v-list-item>
                </template>
              </v-list>
            </div>
          </div>
        </div>

        <v-alert
          v-if="missingRequiredPermissions.length > 0 || permissionError"
          type="error"
          variant="tonal"
          density="compact"
        >
          {{ permissionError || $t('plugin.permission.requiredMissing') }}
        </v-alert>
      </v-card-text>

      <v-card-actions v-if="!loading && requestedPermissionCount > 0">
        <v-spacer/>
        <v-btn variant="text" rounded="lg" @click="$emit('update:modelValue', false)">
          {{ $t('common.actions.cancel') }}
        </v-btn>
        <v-btn color="primary" variant="tonal" rounded="lg" :disabled="!canSavePermissions" @click="savePermissions">
          {{ isContinueApproval ? $t('plugin.actions.approveAndContinue') : isEnableApproval ? $t('plugin.actions.approveAndEnable') : $t('plugin.actions.savePermissions') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.permission-dialog__header {
  display: flex;
  align-items: center;
  gap: 8px;
}

.permission-dialog__title {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.permission-dialog__close {
  flex: 0 0 auto;
  margin-inline-start: auto;
}

.permission-group__plugin-title {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 0.9375rem;
  font-weight: 600;
}

.permission-category__title {
  margin-bottom: 8px;
  font-size: 0.875rem;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}

.permission-risk__header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.permission-risk__count {
  font-size: 0.78rem;
  color: var(--sm-muted);
}

.permission-item:hover {
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.permission-item--locked {
  cursor: default;
}

.permission-item :deep(.v-list-item__prepend) {
  align-self: flex-start;
  padding-top: 0;
}

.permission-item :deep(.v-list-item__spacer) {
  width: 10px;
}

.permission-item__checkbox {
  margin-top: -6px;
  margin-bottom: -6px;
  margin-inline-start: -6px;
}

.permission-item__title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 6px;
  font-size: 0.875rem;
  font-weight: 500;
}

.permission-item__code {
  min-inline-size: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 0.84rem;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
  overflow-wrap: anywhere;
  word-break: break-word;
}

.permission-detail {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-inline-size: 0;
  max-width: 100%;
  -webkit-line-clamp: unset;
  -webkit-box-orient: initial;
  overflow: visible;
  text-overflow: clip;
  white-space: normal;
  overflow-wrap: anywhere;
  word-break: break-word;
  font-size: 0.78rem;
  line-height: 1.5;
  opacity: 1;
}

.permission-detail__row {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 6px;
  min-inline-size: 0;
}

.permission-detail__label {
  font-weight: 600;
  color: var(--sm-muted);
  flex: 0 0 auto;
}

.permission-detail__value {
  min-inline-size: 0;
  color: rgba(var(--v-theme-on-surface), 0.86);
  overflow-wrap: anywhere;
  word-break: break-word;
}

.permission-detail__warning {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 2px;
  padding: 5px 8px;
  border-radius: 6px;
  border-inline-start: 2px solid rgba(var(--v-theme-warning), 0.72);
  background: rgba(var(--v-theme-warning), 0.08);
}

.permission-detail__warning-icon {
  flex: 0 0 auto;
  margin-top: 2px;
}

.permission-detail__warning-text {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 6px;
  min-inline-size: 0;
}

@media screen and (max-width: 600px) {
  .permission-item :deep(.v-list-item__spacer) {
    width: 6px;
  }
}
</style>
