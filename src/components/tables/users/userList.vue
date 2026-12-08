<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import user from "@/shared/api/users"
import confirmDialog from '@/scripts/utils/confirmDialog'
import users from "@/shared/api/users";
import NotData from "@/components/emptyState/notData.vue";
import message from "@/scripts/utils/message"
import { showRequestError } from "@/scripts/utils/apiError"
import { getUserCascadePreviewApi } from "@/shared/api/users"
import { displayBrowserDateTime } from "@/shared/time/datetime"

export default defineComponent({
  name: "userList",
  components: {NotData},
  emits: ['action', 'update'],
  props: {
    userList: {
      type: Array,
      required: true
    }
  },
  data() {
    return {
      disableDialog: false,
      disableTargetUid: null as number | string | null,
      disableTargetName: '',
      cascadePreview: null as Record<string, any> | null,
      cascadePreviewLoading: false,
    }
  },
  computed: {
    cascadeItems(): { key: string; count: number; label: string }[] {
      const preview = this.cascadePreview || {}
      const map = [
        { key: 'sessions', label: this.$t('userManagement.messages.disableCascadeSessions') },
        { key: 'ws_connections', label: this.$t('userManagement.messages.disableCascadeWsConnections') },
        { key: 'drift_profiles', label: this.$t('userManagement.messages.disableCascadeDriftProfiles') },
        { key: 'scheduled_tasks', label: this.$t('userManagement.messages.disableCascadeScheduledTasks') },
      ]
      return map
        .map((item) => ({
          ...item,
          count: Number(preview[item.key]) || 0,
        }))
        .filter((item) => item.count > 0)
    },
  },
  methods: {
    displayDateTime(value) {
      return displayBrowserDateTime(value)
    },
    roleLabel(item) {
      const names = Array.isArray(item?.groups)
        ? item.groups.map(group => String(group?.name || '').trim()).filter(Boolean)
        : []
      if (names.length) return names.join(' / ')
      const primary = String(item?.primaryGroupName || item?.roleName || '').trim()
      return primary || this.$t('userManagement.empty.noPermission')
    },
    delUser(uid) {
      /**
       * 删除用户
       */
      confirmDialog(this.$t('userManagement.messages.deleteConfirmTitle'), this.$t('userManagement.messages.deleteConfirmText'), async () => {
        users.deleteUser(this, uid).then(() => {
          this.$emit('update')
        })
      })
    },
    openDisableDialog(uid, userName) {
      this.disableTargetUid = uid
      this.disableTargetName = userName || ''
      this.cascadePreview = null
      this.cascadePreviewLoading = true
      this.disableDialog = true
      getUserCascadePreviewApi(uid).then((res: any) => {
        this.cascadePreview = res?.data || {}
      }).catch(() => {
        this.cascadePreview = null
      }).finally(() => {
        this.cascadePreviewLoading = false
      })
    },
    closeDisableDialog() {
      this.disableDialog = false
      this.disableTargetUid = null
      this.disableTargetName = ''
      this.cascadePreview = null
    },
    confirmDisable() {
      const uid = this.disableTargetUid
      if (uid === null) return
      user.updateUserInfo(this, uid, { disable: true }).then(() => {
        this.closeDisableDialog()
        this.$emit('update')
      }).catch((err) => {
        showRequestError(message, this, err)
      })
    },
    async updateUserStatus(uid, status, userName) {
      if (status) {
        this.openDisableDialog(uid, userName)
        return
      }
      confirmDialog(
        this.$t('userManagement.messages.enableConfirm'),
        this.$t('userManagement.messages.enableConfirmText'),
        async () => {
          try {
            await user.updateUserInfo(this, uid, {disable: false})
            this.$emit('update')
          } catch (err) {
            showRequestError(message, this, err)
          }
        }
      )
    }
  }
})
</script>

<template>
  <template v-if="userList.length > 0">
    <v-table class="user-list-table">
      <thead>
    <tr>
      <th class="text-left">
        UID
      </th>
      <th class="text-left">
        {{ $t('userManagement.fields.username') }}
      </th>
      <th class="text-left">
        {{ $t('userManagement.fields.realName') }}
      </th>
      <th class="text-left">
        {{ $t('common.fields.email') }}
      </th>
      <th class="text-left">
        {{ $t('userManagement.fields.permission') }}
      </th>
      <th class="text-left">
        {{ $t('userManagement.fields.enabled') }}
      </th>
      <th class="text-left user-list-table__nowrap">
        {{ $t('userManagement.fields.maxLoginDevices') }}
      </th>
      <th class="text-left">
        2FA
      </th>
      <th class="text-left">
        {{ $t('common.fields.createdAt') }}
      </th>
      <th class="text-left">
        {{ $t('userManagement.fields.lastLogin') }}
      </th>
      <th class="text-left">
        {{ $t('common.fields.actions') }}
      </th>
    </tr>
    </thead>
    <tbody>
    <tr
      v-for="item in userList"
      :key="item.id"
    >
      <td>
        {{ item.id }}
      </td>
      <td>
        <div class="user-list-table__editable-cell">
          <span class="sm-cell-ellipsis" :title="item.userName">{{ item.userName }}</span>
          <v-icon
            icon="mdi:mdi-square-edit-outline"
            size="x-small"
            @click="$emit('action', item.id, 'editUsername', item.userName)">
          </v-icon>
        </div>
      </td>
      <td>
        <div class="user-list-table__editable-cell">
          <span class="sm-cell-ellipsis" :title="item.realName || $t('userManagement.empty.notSet')">
            {{ item.realName ? item.realName : $t('userManagement.empty.notSet') }}
          </span>
          <v-icon
            icon="mdi:mdi-square-edit-outline"
            size="x-small"
            @click="$emit('action', item.id, 'editRealName', item.realName)">
          </v-icon>
        </div>
      </td>
      <td>
        <div class="user-list-table__editable-cell user-list-table__editable-cell--wide">
          <span class="sm-cell-ellipsis" :title="item.email || $t('userManagement.empty.notSet')">
            {{ item.email ? item.email : $t('userManagement.empty.notSet') }}
          </span>
          <v-icon
            icon="mdi:mdi-square-edit-outline"
            size="x-small"
            @click="$emit('action', item.id, 'editEmail', item.email)">
          </v-icon>
        </div>
      </td>
      <td>
        <div class="user-list-table__editable-cell">
          <span class="sm-cell-ellipsis" :title="roleLabel(item)">
            {{ roleLabel(item) }}
          </span>
          <v-icon
            icon="mdi:mdi-square-edit-outline"
            size="x-small"
            @click="$emit('action', item.id, 'editPermission')">
          </v-icon>
        </div>
      </td>
      <td>
        <v-checkbox
          hide-details
          v-model="item.disable"
          :value="false"
          @change="updateUserStatus(item.id, !$event.target.checked, item.userName)"
        />
      </td>
      <td>
        {{ item.maxLoginDevices }}
        <v-icon
          icon="mdi:mdi-square-edit-outline"
          size="x-small"
          @click="$emit('action', item.id, 'editMaxLoginDevices', item.maxLoginDevices)">
        </v-icon>
      </td>
      <td>
        <v-chip
          :color="item.enable2FA ? 'success' : 'default'"
          size="small"
          variant="tonal"
        >
          {{ item.enable2FA ? (item.twoFactorMethodNames?.join(', ') || $t('twoFactor.status.bound')) : $t('twoFactor.status.notBound') }}
        </v-chip>
      </td>
      <td class="user-list-table__datetime">
        {{ item.createdAt ? displayDateTime(item.createdAt) : $t('common.fields.unknown') }}
      </td>
      <td class="user-list-table__login-cell">
        <template v-if="item.lastLoginTime">
          <div class="user-list-table__datetime">{{ displayDateTime(item.lastLoginTime) }}</div>
          <div v-if="item.lastLoginIP" class="user-list-table__ip text-caption text-medium-emphasis">
            IP: {{ item.lastLoginIP }}
          </div>
        </template>
        <span v-else>{{ $t('userManagement.empty.neverLogin') }}</span>
      </td>
      <td class="user-list-table__actions-cell">
        <div class="sm-row-actions sm-row-actions--start">
          <v-btn variant="text" size="small" @click="$emit('action', item.id, 'resetPassword')">{{ $t('userManagement.actions.resetPassword') }}</v-btn>
          <v-btn v-if="item.enable2FA" variant="text" size="small" color="warning" @click="$emit('action', item.id, 'reset2FA')">{{ $t('userManagement.actions.reset2FA') }}</v-btn>
          <v-btn variant="text" size="small" color="error" @click="delUser(item.id)">{{ $t('common.actions.delete') }}</v-btn>
        </div>
      </td>
    </tr>
    </tbody>
  </v-table>

  <v-dialog v-model="disableDialog" max-width="520">
    <v-card>
      <v-card-title class="d-flex align-center">
        <v-icon icon="mdi-account-cancel" color="warning" class="mr-2"/>
        {{ $t('userManagement.messages.disableCascadeTitle') }}
      </v-card-title>
      <v-card-text>
        <p class="text-body-2 mb-4">
          {{ $t('userManagement.messages.disableCascadeSubtitle') }}
        </p>
        <p v-if="disableTargetName" class="text-subtitle-2 mb-3">
          {{ disableTargetName }}
        </p>
        <v-progress-linear v-if="cascadePreviewLoading" indeterminate color="primary" class="mb-4"/>
        <v-list v-else-if="cascadeItems.length > 0" density="compact" class="bg-surface-variant rounded-lg">
          <v-list-item v-for="item in cascadeItems" :key="item.key">
            <template v-slot:prepend>
              <v-icon icon="mdi-alert-circle-outline" color="warning" size="18"/>
            </template>
            <v-list-item-title>{{ item.label }}</v-list-item-title>
            <template v-slot:append>
              <v-chip size="small" color="warning" variant="tonal">{{ item.count }}</v-chip>
            </template>
          </v-list-item>
        </v-list>
        <v-alert v-else type="info" variant="tonal" density="compact" class="mt-2">
          {{ $t('userManagement.messages.disableCascadeGenericWarning') }}
        </v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer/>
        <v-btn variant="text" @click="closeDisableDialog">
          {{ $t('common.actions.cancel') }}
        </v-btn>
        <v-btn color="warning" variant="flat" :loading="cascadePreviewLoading" @click="confirmDisable">
          {{ $t('common.actions.confirm') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
  </template>

  <not-data v-else/>
</template>

<style scoped>
.user-list-table :deep(.v-table__wrapper) {
  overflow-x: auto;
}

.user-list-table :deep(th) {
  white-space: nowrap;
}

.user-list-table :deep(th),
.user-list-table :deep(td) {
  vertical-align: middle;
}

.user-list-table__nowrap {
  min-width: 112px;
  white-space: nowrap;
}

.user-list-table__editable-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 180px;
}

.user-list-table__editable-cell--wide {
  max-width: 240px;
}

.user-list-table__editable-cell .v-icon {
  flex-shrink: 0;
}

.user-list-table__datetime {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.user-list-table__ip {
  margin-top: 2px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  line-height: 1.3;
}
</style>
