<script setup lang="ts">
import { ref, watch, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import userList from "@/components/tables/users/userList.vue"
import EditUserPermission from "@/components/dialogs/users/editUserPermission.vue"
import NewUser from "@/components/dialogs/users/newUser.vue"
import dialogs from "@/scripts/utils/dialogs"
import user, {
  resetUserTwoFactorApi,
  updateUserInfoApi,
  getPasswordResetRequestsApi,
  approvePasswordResetRequestApi,
  rejectPasswordResetRequestApi,
} from "@/shared/api/users"
import confirmDialog from "@/scripts/utils/confirmDialog"
import message from "@/scripts/utils/message"
import { showRequestError } from "@/scripts/utils/apiError"
import { displayBrowserDateTime } from "@/shared/time/datetime"
import { protectPassword } from "@/scripts/utils/passwordTransport"
import { debounce } from '@/scripts/utils/debounce'
import type { PasswordResetRequestId, PasswordResetRequestListItem } from "@/types/user"

const { t } = useI18n()

interface ApiListResponse<T> {
  data?: {
    list?: T[]
    maxPage?: number
    currentPage?: number
  }
}

interface UserListItem {
  uid?: number
  user_id?: number
  userName?: string
  realName?: string
  email?: string
  [key: string]: unknown
}

const search = ref<string>("")
const userListData = ref<UserListItem[]>([])
const currentPage = ref<number>(1)
const maxPage = ref<number>(0)
const newUser = ref<{ flag: boolean }>({ flag: false })
const editUserName = ref<{ flag: boolean; uid: number | null }>({ flag: false, uid: null })
const editUserRealName = ref<{ flag: boolean; uid: number | null }>({ flag: false, uid: null })
const editUserPermission = ref<{ flag: boolean; uid: number }>({ flag: false, uid: 0 })
const editUserEmail = ref<{ flag: boolean; uid: number | null }>({ flag: false, uid: null })
const resetPassword = ref<{ flag: boolean; uid: number | null }>({ flag: false, uid: null })
const activeTab = ref<string>('users')
const passwordResetRequests = ref<PasswordResetRequestListItem[]>([])
const passwordResetLoading = ref<boolean>(false)
const passwordResetPage = ref<number>(1)
const passwordResetMaxPage = ref<number>(0)
const displayDateTime = (value: string | null | undefined) => displayBrowserDateTime(value, value || '-')
let unmounted = false
let userListRequestSeq = 0
let passwordResetRequestSeq = 0

const debouncedUserSearch = debounce(() => {
  if (currentPage.value === 1) {
    getUserList(search.value, 1)
  } else {
    currentPage.value = 1
  }
}, 300)

function getUserList(searchVal = search.value, page = currentPage.value, pageSize = 20) {
  const requestSeq = ++userListRequestSeq
  user.getUserList(null, searchVal, page, pageSize).then((res: ApiListResponse<UserListItem>) => {
    if (unmounted || requestSeq !== userListRequestSeq) return
    const data = res.data
    userListData.value = Array.isArray(data?.list) ? data.list : []
    maxPage.value = Number(data?.maxPage ?? 0)
    currentPage.value = Number(data?.currentPage ?? page)
  }).catch((err: unknown) => {
    if (unmounted || requestSeq !== userListRequestSeq) return
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  })
}

function loadPasswordResetRequests(page = passwordResetPage.value, pageSize = 20) {
  const requestSeq = ++passwordResetRequestSeq
  passwordResetLoading.value = true
  getPasswordResetRequestsApi({ page, pageSize }).then((res: ApiListResponse<PasswordResetRequestListItem>) => {
    if (unmounted || requestSeq !== passwordResetRequestSeq) return
    const data = res.data
    passwordResetRequests.value = Array.isArray(data?.list) ? data.list : []
    passwordResetMaxPage.value = Number(data?.maxPage ?? 0)
    passwordResetPage.value = Number(data?.currentPage ?? page)
  }).catch((err: unknown) => {
    if (unmounted || requestSeq !== passwordResetRequestSeq) return
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }).finally(() => {
    if (!unmounted && requestSeq === passwordResetRequestSeq) passwordResetLoading.value = false
  })
}

function handleApproveRequest(id: PasswordResetRequestId) {
  confirmDialog(
    t('passwordReset.admin.messages.approveConfirmTitle'),
    t('passwordReset.admin.messages.approveConfirmText'),
    async () => {
      try {
        await approvePasswordResetRequestApi(id)
        message.showSuccess(null, t('passwordReset.admin.messages.approved'))
        loadPasswordResetRequests(passwordResetPage.value)
      } catch (err: unknown) {
        showRequestError(message, null, err, t('common.feedback.operationFailed'))
      }
    }
  )
}

function handleRejectRequest(id: PasswordResetRequestId) {
  confirmDialog(
    t('passwordReset.admin.messages.rejectConfirmTitle'),
    t('passwordReset.admin.messages.rejectConfirmText'),
    async () => {
      try {
        await rejectPasswordResetRequestApi(id)
        message.showSuccess(null, t('passwordReset.admin.messages.rejected'))
        loadPasswordResetRequests(passwordResetPage.value)
      } catch (err: unknown) {
        showRequestError(message, null, err, t('common.feedback.operationFailed'))
      }
    }
  )
}

async function submitUserField(uid: number, data: Record<string, unknown>) {
  const password = typeof data.password === 'string' ? data.password : ''
  const protectedData = password
    ? { ...data, ...await protectPassword(password, 'password', 'encrypted_password') }
    : data
  if (password) delete protectedData.password
  await updateUserInfoApi(uid, protectedData)
  getUserList()
}

function editUser(uid: number, action: string, current_value: string | null = null) {
  switch (action) {
    case "editUsername":
      dialogs.showInput_Dialog(
        t('userManagement.dialogs.editUsername'),
        t('userManagement.placeholders.newUsername'),
        t('userManagement.validation.usernameLength'),
        "text", true, current_value, 20, 3,
        (value: string) => submitUserField(uid, { userName: value })
      ).catch((err: unknown) => { if (err !== 'close') showRequestError(message, null, err, t('common.feedback.operationFailed')) })
      break
    case "editRealName":
      dialogs.showInput_Dialog(
        t('userManagement.dialogs.editRealName'),
        t('userManagement.placeholders.realName'),
        t('userManagement.validation.realNameLength'),
        "text", true, current_value, 20, 2,
        (value: string) => submitUserField(uid, { realName: value })
      ).catch((err: unknown) => { if (err !== 'close') showRequestError(message, null, err, t('common.feedback.operationFailed')) })
      break
    case "editEmail":
      dialogs.showInput_Dialog(
        t('userManagement.dialogs.editEmail'),
        t('userManagement.placeholders.email'),
        "", "email", true, current_value, null, null,
        (value: string) => submitUserField(uid, { email: value })
      ).catch((err: unknown) => { if (err !== 'close') showRequestError(message, null, err, t('common.feedback.operationFailed')) })
      break
    case "editPermission":
      editUserPermission.value.uid = uid
      editUserPermission.value.flag = true
      break
    case "resetPassword":
      dialogs.showInput_Dialog(
        t('userManagement.dialogs.resetPassword'),
        t('userManagement.placeholders.newPassword'),
        "", "password", true, null, 128, 6,
        (value: string) => submitUserField(uid, { password: value })
      ).catch((err: unknown) => { if (err !== 'close') showRequestError(message, null, err, t('common.feedback.operationFailed')) })
      break
    case "editMaxLoginDevices":
      dialogs.showInput_Dialog(
        t('userManagement.dialogs.editMaxLoginDevices'),
        t('userManagement.fields.maxLoginDevices'),
        t('userManagement.validation.maxLoginDevices'),
        "number", true, current_value, 50, 1,
        (value: string | number) => submitUserField(uid, { maxLoginDevices: Number(value) })
      ).catch((err: unknown) => { if (err !== 'close') showRequestError(message, null, err, t('common.feedback.operationFailed')) })
      break
    case "reset2FA":
      confirmDialog(
        t('userManagement.messages.reset2FAConfirmTitle'),
        t('userManagement.messages.reset2FAConfirmText'),
        async () => {
          try {
            await resetUserTwoFactorApi(uid)
            message.showSuccess(null, t('userManagement.messages.reset2FASuccess'))
            getUserList()
          } catch (err) {
            showRequestError(message, null, err, t('common.feedback.operationFailed'))
          }
        }
      )
      break
  }
}

function closeEditUserPermissionWindow() {
  editUserPermission.value.uid = 0
  editUserPermission.value.flag = false
  getUserList()
}

function closeNewUserWindow() {
  newUser.value.flag = false
  getUserList()
}

onMounted(() => {
  getUserList()
})

watch(currentPage, (val: number) => {
  getUserList(search.value, val)
})

watch(search, (val: string) => {
  void val
  // 输入变化时立即废弃在途旧搜索；仅在停顿后发起当前条件请求。
  userListRequestSeq += 1
  debouncedUserSearch()
})

watch(passwordResetPage, (val: number) => {
  if (activeTab.value === 'passwordReset') loadPasswordResetRequests(val)
})

onBeforeUnmount(() => {
  unmounted = true
  userListRequestSeq += 1
  passwordResetRequestSeq += 1
  debouncedUserSearch.cancel()
})
</script>

<template>
  <v-tabs v-model="activeTab" class="mb-4" density="comfortable" color="primary">
    <v-tab value="users">{{ $t('passwordReset.admin.tabs.userList') }}</v-tab>
    <v-tab value="passwordReset">{{ $t('passwordReset.admin.tabs.pendingRequests') }}</v-tab>
  </v-tabs>

  <v-tabs-window v-model="activeTab" @update:model-value="(tab) => { if (tab === 'passwordReset') loadPasswordResetRequests(passwordResetPage) }">
    <v-tabs-window-item value="users">
      <div class="toolsBar">
        <v-btn
          id="addUser"
          color="success"
          @click="newUser.flag = true">
          {{ $t('userManagement.actions.add') }}
        </v-btn>
        <v-text-field
          id="searchUser"
          class="search"
          density="compact"
          :label="$t('userManagement.placeholders.search')"
          variant="solo-filled"
          single-line
          hide-details
          v-model="search">
        </v-text-field>
      </div>
      <div class="sm-list-table--page-frame">
        <div class="sm-page-table__body"><user-List :user-list="userListData" @action="editUser" @update="getUserList()"/></div>
      <v-pagination
        v-model="currentPage"
        v-if="maxPage > 1"
        :length="maxPage"
        :total-visible="6"
        prev-icon="mdi:mdi-menu-left"
        next-icon="mdi:mdi-menu-right"
        rounded="circle"
      ></v-pagination>
      </div>
    </v-tabs-window-item>

    <v-tabs-window-item value="passwordReset">
      <div class="password-reset-panel sm-list-table--page-frame">
        <v-table v-if="passwordResetRequests.length > 0" class="sm-page-table__body">
          <thead>
          <tr>
            <th class="text-left">{{ $t('passwordReset.admin.fields.email') }}</th>
            <th class="text-left">{{ $t('passwordReset.admin.fields.username') }}</th>
            <th class="text-left">{{ $t('passwordReset.admin.fields.realName') }}</th>
            <th class="text-left">{{ $t('passwordReset.admin.fields.requestIp') }}</th>
            <th class="text-left">{{ $t('passwordReset.admin.fields.status') }}</th>
            <th class="text-left">{{ $t('passwordReset.admin.fields.requestedAt') }}</th>
            <th class="text-left">{{ $t('common.fields.actions') }}</th>
          </tr>
          </thead>
          <tbody>
          <tr v-for="item in passwordResetRequests" :key="item.id">
            <td>{{ item.email || '-' }}</td>
            <td>{{ item.userName || '-' }}</td>
            <td>{{ item.realName || '-' }}</td>
            <td>{{ item.requestIp || '-' }}</td>
            <td>
              <v-chip size="small" variant="tonal" :color="item.status === 'pending' ? 'warning' : item.status === 'approved' ? 'success' : 'error'">
                {{ $t(`passwordReset.admin.status.${item.status || 'pending'}`) }}
              </v-chip>
            </td>
            <td class="text-no-wrap">{{ displayDateTime(item.createdAt) }}</td>
            <td>
              <div class="sm-row-actions sm-row-actions--start">
              <v-btn
                v-if="item.status === 'pending'"
                variant="text"
                size="small"
                color="success"
                @click="handleApproveRequest(item.id)">
                {{ $t('passwordReset.admin.actions.approve') }}
              </v-btn>
              <v-btn
                v-if="item.status === 'pending'"
                variant="text"
                size="small"
                color="error"
                @click="handleRejectRequest(item.id)">
                {{ $t('passwordReset.admin.actions.reject') }}
              </v-btn>
              </div>
            </td>
          </tr>
          </tbody>
        </v-table>
        <div v-else-if="!passwordResetLoading" class="sm-page-table__body pa-4 text-center text-medium-emphasis">
          {{ $t('passwordReset.admin.empty') }}
        </div>
        <v-pagination
          v-model="passwordResetPage"
          v-if="passwordResetMaxPage > 1"
          :length="passwordResetMaxPage"
          :total-visible="6"
          prev-icon="mdi:mdi-menu-left"
          next-icon="mdi:mdi-menu-right"
          rounded="circle"
        ></v-pagination>
        <v-progress-linear v-if="passwordResetLoading" indeterminate color="primary"/>
      </div>
    </v-tabs-window-item>
  </v-tabs-window>

  <div class="dialogs">
    <edit-user-permission
      :uid="editUserPermission.uid"
      :flag="editUserPermission.flag"
      @close="closeEditUserPermissionWindow()"/>
    <new-user
      :flag="newUser.flag"
      @close="closeNewUserWindow()"/>
  </div>

</template>

<style scoped>

</style>
