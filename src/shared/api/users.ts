import axios from "@/shared/api/http";
import {apiUsersPath} from "@/shared/api/paths";
import message from "@/scripts/utils/message";
import type { UpdateUserInfoPayload, AddUserPayload, InitSendEmailPayload, SaveUserInfoPayload, UpdatePasswordPayload, EditCurrentUserInfoPayload, PasswordResetRequestId } from "@/types/user";

type ApiPayload = Record<string, unknown>

function updateUserInfo(_el: unknown, uid: string | number, data: UpdateUserInfoPayload) {
  return updateUserInfoApi(uid, data).catch(error => {
    message.showApiError(_el, error, 'common.feedback.operationFailed')
    throw error
  })
}

function getUserInfo(_el: unknown, uid: string | number) {
  return getUserInfoByIdApi(uid)
}

function getUserList(_el: unknown, search = "", pageIndex = 1, pageSize = 20) {
  return axios.get(apiUsersPath('/'), {
    params: {
      page: pageIndex,
      pageSize,
      search: search
    }
  })
}

function deleteUser(_el: unknown, uid: string | number, code = "") {
  return deleteUserApi(uid, code)
}

export const sendEmailCodeApi = (params: InitSendEmailPayload) => {
  return axios.get(apiUsersPath('/init/send-email'), {params})
}

export const saveUserInfoApi = (data: SaveUserInfoPayload) => {
  return axios.post(apiUsersPath('/init/save'), data)
}

export const getInfoApi = () => {
  return axios.get(apiUsersPath('/me'))
}

export const editInfoApi = (data: EditCurrentUserInfoPayload) => {
  return axios.put(apiUsersPath('/me'), data)
}

export const uploadAvatarApi = (data: FormData) => {
  return axios.post(apiUsersPath('/me/avatar/upload'), data)
}

export const presignAvatarUploadApi = (data: Record<string, unknown>) => {
  return axios.post(apiUsersPath('/me/avatar/upload/presign'), data)
}

export const confirmAvatarUploadApi = (data: Record<string, unknown>) => {
  return axios.post(apiUsersPath('/me/avatar/upload/confirm'), data)
}

export const updatePasswordApi = (data: UpdatePasswordPayload) => {
  const payload =
    'data' in data && data.data && typeof data.data === 'object'
      ? data
      : { data }
  return axios.post(apiUsersPath('/me/password'), payload)
}

export const getLoginDevicesApi = () => {
  return axios.get(apiUsersPath('/me/login-devices'))
}

export const revokeLoginDeviceApi = (sessionId: string) => {
  return axios.delete(apiUsersPath(`/me/login-devices/${sessionId}`))
}

export const addUserApi = (data: AddUserPayload) => {
  return axios.post(apiUsersPath('/'), data)
}

export const getUserListPageApi = (params: Record<string, unknown>) => {
  return axios.get(apiUsersPath('/'), {params})
}

export const getUserInfoByIdApi = (userId: string | number) => {
  return axios.get(apiUsersPath(String(userId)))
}

export const updateUserInfoApi = (userId: string | number, data: UpdateUserInfoPayload) => {
  return axios.put(apiUsersPath(String(userId)), {data})
}

export const deleteUserApi = (userId: string | number, code = '') => {
  return axios.delete(apiUsersPath(String(userId)), {
    data: {code}
  })
}

export const resetUserTwoFactorApi = (userId: string | number) => {
  return axios.post(apiUsersPath(`${userId}/reset-2fa`))
}

export const getUserCascadePreviewApi = (userId: string | number) => {
  return axios.get(apiUsersPath(`${userId}/cascade-preview`))
}

export const getPasswordResetRequestsApi = (params: Record<string, unknown> = {}) => {
  return axios.get(apiUsersPath('/password-reset-requests'), {params})
}

export const approvePasswordResetRequestApi = (id: PasswordResetRequestId) => {
  return axios.post(apiUsersPath(`/password-reset-requests/${id}/approve`))
}

export const rejectPasswordResetRequestApi = (id: PasswordResetRequestId) => {
  return axios.post(apiUsersPath(`/password-reset-requests/${id}/reject`))
}

export default {
  updateUserInfo,
  getUserInfo,
  getUserList,
  deleteUser
}
