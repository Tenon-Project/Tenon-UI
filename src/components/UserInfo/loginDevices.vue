<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import dialogs from '@/scripts/utils/dialogs'
import message from '@/scripts/utils/message'
import { getLoginDevicesApi, revokeLoginDeviceApi } from '@/shared/api/users'
import { displayBrowserDateTime } from '@/shared/time/datetime'

type LoginDevice = {
  sessionId: string
  deviceName: string
  loginIp: string | null
  loginAt: string
  lastSeenAt: string
  current: boolean
}

const { t } = useI18n()
const loading = ref(false)
const revokingSessionId = ref<string | null>(null)
const devices = ref<LoginDevice[]>([])

async function loadDevices() {
  loading.value = true
  try {
    const res: any = await getLoginDevicesApi()
    devices.value = res.data?.devices || []
  } catch (err: any) {
    message.showApiErrorMsg(null, err)
  } finally {
    loading.value = false
  }
}

async function revokeDevice(device: LoginDevice) {
  if (device.current) return
  try {
    await dialogs.confirm(
      t('userInfo.loginDevices.revokeConfirmTitle'),
      t('userInfo.loginDevices.revokeConfirmText', { device: device.deviceName }),
      t('common.actions.confirm'),
      t('common.actions.cancel'),
    )
  } catch {
    return
  }
  revokingSessionId.value = device.sessionId
  try {
    const res = await revokeLoginDeviceApi(device.sessionId)
    message.showApiSuccess(null, res, 'api.user.loginDeviceRevoked')
    await loadDevices()
  } catch (err: any) {
    message.showApiErrorMsg(null, err)
  } finally {
    revokingSessionId.value = null
  }
}

onMounted(loadDevices)
</script>

<template>
  <v-card class="login-devices-card" elevation="0">
    <v-card-title class="login-devices-card__title">
      <v-icon icon="mdi-devices" size="20" />
      <span>{{ $t('userInfo.loginDevices.title') }}</span>
    </v-card-title>

    <v-divider/>

    <v-card-text class="login-devices-card__body">
      <div class="login-devices__table">
        <v-table v-if="devices.length > 0" class="login-devices__v-table">
          <thead>
          <tr>
            <th class="text-caption font-weight-bold text-uppercase">{{ $t('userInfo.loginDevices.fields.deviceName') }}</th>
            <th class="text-caption font-weight-bold text-uppercase">{{ $t('userInfo.loginDevices.fields.loginIp') }}</th>
            <th class="text-caption font-weight-bold text-uppercase">{{ $t('userInfo.loginDevices.fields.lastSeenAt') }}</th>
            <th class="text-caption font-weight-bold text-uppercase text-right">{{ $t('common.fields.actions') }}</th>
          </tr>
          </thead>
          <tbody>
          <tr v-for="device in devices" :key="device.sessionId" class="table-row-hover">
            <td class="py-3">
              <div class="login-devices__device">
                <v-icon :icon="device.current ? 'mdi-laptop' : 'mdi-laptop-off'" 
                        :color="device.current ? 'primary' : 'grey'" 
                        size="small" class="mr-1"></v-icon>
                <span class="font-weight-medium">{{ device.deviceName || $t('userInfo.loginDevices.unknownDevice') }}</span>
                <v-chip v-if="device.current" size="small" color="primary" variant="tonal" class="ml-2 font-weight-medium">
                  {{ $t('userInfo.loginDevices.current') }}
                </v-chip>
              </div>
            </td>
            <td class="text-medium-emphasis">{{ device.loginIp || $t('common.fields.unknown') }}</td>
            <td class="text-medium-emphasis text-caption">{{ displayBrowserDateTime(device.lastSeenAt || device.loginAt, '-') }}</td>
            <td class="text-right">
              <v-btn
                v-if="!device.current"
                icon="mdi-logout"
                variant="text"
                size="small"
                color="error"
                :loading="revokingSessionId === device.sessionId"
                @click="revokeDevice(device)"
              >
                <v-tooltip activator="parent" location="top">{{ $t('userInfo.loginDevices.revokeConfirmTitle') }}</v-tooltip>
                <v-icon>mdi-logout</v-icon>
              </v-btn>
            </td>
          </tr>
          </tbody>
        </v-table>
        <div v-else class="login-devices__empty pa-6 text-center">
          <v-icon icon="mdi-laptop-off" size="40" color="grey" class="mb-2 opacity-50"></v-icon>
          <div class="text-medium-emphasis">{{ $t('userInfo.loginDevices.empty') }}</div>
        </div>
      </div>
    </v-card-text>
    <v-divider></v-divider>
    <v-card-actions class="login-devices-card__actions">
      <v-spacer></v-spacer>
      <v-btn
        prepend-icon="mdi-refresh"
        color="primary"
        variant="text"
        :loading="loading"
        @click="loadDevices"
      >
        {{ $t('common.actions.refresh') }}
      </v-btn>
    </v-card-actions>
  </v-card>
</template>

<style scoped>
.login-devices-card {
  overflow: hidden;
}

.login-devices-card__title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 0;
  padding: 14px 20px;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.4;
}

.login-devices-card__body {
  padding: 20px;
}

.login-devices-card__actions {
  min-height: 0;
  padding: 12px 20px;
}

.login-devices__table {
  overflow-x: auto;
}

.login-devices__v-table {
  border: 0;
  border-radius: 0;
  background: transparent;
}

.login-devices__v-table table {
  min-width: 540px;
}

.table-row-hover:hover td {
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.login-devices__device {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
}

.login-devices__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border: 1px dashed rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.2));
  background: rgba(var(--v-theme-on-surface), 0.025);
  border-radius: var(--sm-radius, 8px);
}

@media (max-width: 640px) {
  .login-devices-card__title {
    padding: 14px 16px;
  }

  .login-devices-card__body {
    padding: 16px;
  }

  .login-devices-card__actions {
    padding: 12px 16px;
  }
}
</style>
