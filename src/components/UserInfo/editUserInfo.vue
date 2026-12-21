<script setup lang="ts">
import { computed, ref, watch, onMounted, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import Cropper from "cropperjs"
import bus from 'vue3-eventbus'
import 'cropperjs/dist/cropper.css'
import message from "@/scripts/utils/message"
import fileUtils from "@/scripts/utils/fileUtils"
import bus_constant from "@/scripts/constant/bus_constant"
import { confirmAvatarUploadApi, editInfoApi, presignAvatarUploadApi } from "@/shared/api/users"
import { withDownloadTicket } from "@/scripts/utils/webSocketUtil"
import { apiUsersPath } from "@/shared/api/paths"
import { currentUserSnapshot, refreshCurrentUser } from "@/shared/session/user"
import { useMessageCenter } from "@/shared/composables/useMessageCenter"
import { generatedAvatarDataUrl, resolveAvatarSeed } from "@/shared/users/avatar"
import type { EditCurrentUserInfoPayload } from "@/types/user"

const { t } = useI18n()
const { phoneBindingEnabled, refreshMeta } = useMessageCenter()

interface PreviewUserInfo {
  id?: number | string | null
  userName?: string | null
  realName?: string | null
  email?: string | null
  phone?: string | null
  roleName?: string | null
}

const props = defineProps<{
  /** 仅用于独立预览和组件单测，生产入口不传递，避免触发真实后端请求。 */
  previewUser?: PreviewUserInfo
  previewAvatarUrl?: string
  previewPhoneEnabled?: boolean
  previewSave?: (payload: EditCurrentUserInfoPayload) => Promise<unknown> | unknown
}>()

const showPhoneField = computed(() => (
  props.previewUser ? Boolean(props.previewPhoneEnabled) : phoneBindingEnabled.value
))

const id = ref<string>("")
const userName = ref<string>("")
const realName = ref<string>("")
const email = ref<string>("")
const phone = ref<string>("")
const initialPhone = ref<string>("")
const roleName = ref<string>("")
const formRef = ref<{ validate: () => Promise<{ valid: boolean }> } | null>(null)
const avatarPath = () => apiUsersPath('/me/avatar')
const avatarUrl = ref<string>('')
const saving = ref(false)
const saveError = ref('')
const uploadAvatar = ref<{ flag: boolean; file: File | null; cropper: Cropper | null }>({ flag: false, file: null, cropper: null })
const usernameRules = computed(() => [
  (value: string) => Boolean(value?.trim()) || t('userInfo.basic.validation.usernameRequired'),
])
const emailRules = computed(() => [
  (value: string) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) || t('userInfo.basic.validation.emailInvalid'),
])
const userSeed = computed(() => resolveAvatarSeed({ id: id.value, userName: userName.value, realName: realName.value, email: email.value }))
const displayAvatar = computed(() => avatarUrl.value || generatedAvatarDataUrl(userSeed.value))

async function refreshAvatar(force = false) {
  if (!force && !currentUserSnapshot().avatar) {
    avatarUrl.value = ''
    return
  }
  try {
    avatarUrl.value = await withDownloadTicket(`${avatarPath()}?v=${Math.random()}`)
  } catch {
    avatarUrl.value = ''
  }
}

async function saveUserInfo() {
  const validation = await formRef.value?.validate()
  if (validation && !validation.valid) return

  const payloadData: EditCurrentUserInfoPayload['data'] = {
    userName: userName.value,
    email: email.value,
  }
  if (showPhoneField.value && (phone.value !== initialPhone.value || phone.value)) {
    payloadData.phone = phone.value
  }
  const payload: EditCurrentUserInfoPayload = { data: payloadData }
  saving.value = true
  saveError.value = ''
  try {
    if (props.previewSave) {
      await props.previewSave(payload)
    } else {
      await editInfoApi(payload)
      refreshCurrentUser()
    }
    message.showSuccess(null, t("userInfo.basic.messages.saved"))
    bus.emit(bus_constant.UPDATE_USER_INFO)
  } catch (error: any) {
    saveError.value = t('userInfo.basic.messages.saveFailed')
    message.showApiErrorMsg(null, error)
  } finally {
    saving.value = false
  }
}

function openAvatarUploader() { document.getElementById("uploadAvatar")?.click() }

function avatarCut() {
  if (uploadAvatar.value.file && uploadAvatar.value.file.type.startsWith('image/')) {
    uploadAvatar.value.cropper = null; uploadAvatar.value.flag = true
    nextTick(() => {
      const previewImage = document.getElementById('previewImage') as HTMLImageElement
      if (previewImage) {
        previewImage.src = URL.createObjectURL(uploadAvatar.value.file!)
        uploadAvatar.value.cropper = new Cropper(previewImage, {
          aspectRatio: 1, viewMode: 1, dragMode: 'move', autoCropArea: 1,
          responsive: true, cropBoxResizable: false, rotatable: false,
        })
        uploadAvatar.value.cropper.setCropBoxData({ width: 512, height: 512 })
      }
    })
  } else { uploadAvatar.value.flag = false }
}

function canvasToBlob(canvas: HTMLCanvasElement, type = "image/webp", quality = 0.8): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error("头像裁剪失败"))
    }, type, quality)
  })
}

function unwrapApiPayload(response: any) {
  const payload = response?.data ?? response
  if (payload?.status === 1 && Object.prototype.hasOwnProperty.call(payload, "data")) return payload.data
  return payload
}

function s3PutHeaders(payload: any) {
  const headers = payload?.headers || {}
  const contentType = headers["Content-Type"] || headers["content-type"] || payload?.content_type || "image/webp"
  return { "Content-Type": contentType }
}

async function uploadAvatarImg() {
  try {
    const canvas = uploadAvatar.value.cropper!.getCroppedCanvas({ maxHeight: 512, maxWidth: 512 })
    const avatarBlob = await canvasToBlob(canvas, "image/webp", 0.8)
    const avatarHash = await fileUtils.calculateBlobSha256(avatarBlob)
    const presignPayload = unwrapApiPayload(await presignAvatarUploadApi({
      avatarHash,
      size: avatarBlob.size,
      contentType: avatarBlob.type || "image/webp",
    }))
    if (!presignPayload?.exists) {
      // 后端契约字段为 presigned_url（本地存储模式下是 Panel 票据代理的
      // 站内相对路径，浏览器 PUT 走同源代理/反代）；upload_url 为历史别名。
      const uploadUrl = presignPayload?.presigned_url || presignPayload?.upload_url
      if (!uploadUrl) throw new Error("头像上传授权生成失败")
      const uploadResponse = await fetch(uploadUrl, {
        method: "PUT",
        headers: s3PutHeaders(presignPayload),
        body: avatarBlob,
      })
      if (!uploadResponse.ok) throw new Error("头像直传 S3存储 失败")
    }
    await confirmAvatarUploadApi({
      avatarHash,
      size: avatarBlob.size,
      // 后端以 presign 返回的 object_key 校验归属（avatar/<uid>_ 前缀）。
      object_key: presignPayload?.object_key,
    })
    message.showSuccess(null, t("userInfo.basic.messages.avatarUploaded"))
    uploadAvatar.value.flag = false; uploadAvatar.value.file = null
    await Promise.resolve(refreshCurrentUser()).finally(() => refreshAvatar(true))
    bus.emit(bus_constant.UPDATE_AVATAR)
  } catch (error: any) {
    message.showApiError(null, error, "userInfo.basic.messages.avatarInvalid")
  }
}

function onAvatarFileChange(event: Event) {
  const input = event.target as HTMLInputElement | null
  uploadAvatar.value.file = input?.files?.[0] || null
}

function applyUserSnapshot(user: PreviewUserInfo) {
  id.value = String(user.id ?? '')
  userName.value = String(user.userName ?? '')
  realName.value = String(user.realName ?? '')
  email.value = String(user.email ?? '')
  phone.value = String(user.phone ?? '')
  initialPhone.value = phone.value
  roleName.value = String(user.roleName ?? '')
}

onMounted(() => {
  const user = props.previewUser || currentUserSnapshot()
  applyUserSnapshot(user)
  if (props.previewUser) {
    avatarUrl.value = props.previewAvatarUrl || ''
  } else {
    refreshAvatar()
    void refreshMeta(true)
  }
})

watch(() => uploadAvatar.value.file, (val) => {
  if (val !== null && val.type.startsWith('image/')) avatarCut()
})
</script>

<template>
  <v-card class="profile-basic-card" elevation="0">
    <v-card-title class="profile-basic-card__title">
      <v-icon icon="mdi-account-outline" size="20" />
      <span>{{ $t('userInfo.basic.title') }}</span>
    </v-card-title>

    <v-divider/>

    <v-card-text class="profile-basic-card__body">
      <div class="profile-basic-layout">
        <section class="profile-basic-layout__avatar" :aria-label="$t('userInfo.basic.avatar')">
          <div class="avatar-wrapper">
            <v-avatar
              :image="displayAvatar"
              size="144"
              class="profile-avatar"
            />
            <button class="editAvatar" type="button" @click="openAvatarUploader()">
              <v-icon icon="mdi-camera-outline" size="30"></v-icon>
              <span>{{ $t('userInfo.basic.avatar') }}</span>
            </button>
            <input
              type="file"
              accept="image/*"
              id="uploadAvatar"
              data-test="profile-avatar-input"
              @change="onAvatarFileChange"
              hidden>
          </div>
        </section>

        <v-form ref="formRef" class="profile-basic-layout__form" data-test="profile-basic-form">
          <div class="profile-basic-field">
            <label class="profile-basic-field__label" for="profile-basic-id">
              {{ $t('userInfo.basic.fields.id') }}
            </label>
            <div class="profile-basic-field__control">
              <v-text-field
                id="profile-basic-id"
                v-model="id"
                :aria-label="$t('userInfo.basic.fields.id')"
                type="number"
                disabled
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              ></v-text-field>
            </div>
          </div>

          <div class="profile-basic-field">
            <label class="profile-basic-field__label" for="profile-basic-group">
              {{ $t('userInfo.basic.fields.group') }}
            </label>
            <div class="profile-basic-field__control">
              <v-text-field
                id="profile-basic-group"
                v-model="roleName"
                :aria-label="$t('userInfo.basic.fields.group')"
                type="text"
                disabled
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              ></v-text-field>
            </div>
          </div>

          <div class="profile-basic-field">
            <label class="profile-basic-field__label" for="profile-basic-username">
              {{ $t('userInfo.basic.fields.username') }}<span class="sm-required-star" aria-hidden="true">*</span>
            </label>
            <div class="profile-basic-field__control">
              <v-text-field
                id="profile-basic-username"
                v-model="userName"
                :aria-label="$t('userInfo.basic.fields.username')"
                type="text"
                clearable
                :rules="usernameRules"
                variant="outlined"
                density="comfortable"
                color="primary"
                required
                hide-details="auto"
                data-test="profile-username-input"
              ></v-text-field>
            </div>
          </div>

          <div class="profile-basic-field">
            <label class="profile-basic-field__label" for="profile-basic-real-name">
              {{ $t('userInfo.basic.fields.realName') }}
            </label>
            <div class="profile-basic-field__control">
              <v-text-field
                id="profile-basic-real-name"
                v-model="realName"
                :aria-label="$t('userInfo.basic.fields.realName')"
                type="text"
                disabled
                clearable
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              ></v-text-field>
            </div>
          </div>

          <div class="profile-basic-field">
            <label class="profile-basic-field__label" for="profile-basic-email">
              {{ $t('userInfo.basic.fields.email') }}
            </label>
            <div class="profile-basic-field__control">
              <v-text-field
                id="profile-basic-email"
                v-model="email"
                :aria-label="$t('userInfo.basic.fields.email')"
                type="email"
                clearable
                :rules="emailRules"
                variant="outlined"
                density="comfortable"
                color="primary"
                hide-details="auto"
                data-test="profile-email-input"
              ></v-text-field>
            </div>
          </div>

          <div v-if="showPhoneField" class="profile-basic-field">
            <label class="profile-basic-field__label" for="profile-basic-phone">
              {{ $t('messages.fields.phone') }}
            </label>
            <div class="profile-basic-field__control">
              <v-text-field
                id="profile-basic-phone"
                v-model="phone"
                :aria-label="$t('messages.fields.phone')"
                type="tel"
                clearable
                placeholder="+8613800138000"
                variant="outlined"
                density="comfortable"
                color="primary"
                hide-details="auto"
                data-test="profile-phone-input"
              ></v-text-field>
            </div>
          </div>

          <v-alert
            v-if="saveError"
            class="profile-basic-layout__error"
            density="comfortable"
            type="error"
            variant="tonal"
            data-test="profile-save-error"
          >
            {{ saveError }}
          </v-alert>
        </v-form>
      </div>
    </v-card-text>

    <v-divider/>

    <v-card-actions class="profile-basic-card__actions">
      <v-spacer></v-spacer>
      <v-btn
        color="primary"
        variant="flat"
        class="profile-basic-card__save font-weight-medium"
        :loading="saving"
        :disabled="saving"
        data-test="profile-save-button"
        @click="saveUserInfo()"
      >
        {{ $t('common.actions.saveChanges') }}
      </v-btn>
    </v-card-actions>
  </v-card>

  <div>
    <v-dialog
      v-model="uploadAvatar.flag"
      activator="parent"
      max-width="500px"
      width="auto"
      persistent
      transition="dialog-bottom-transition"
    >
      <v-card>
        <v-card-title class="d-flex align-center">
          <v-icon icon="mdi-crop" size="20" color="primary"/>
          <span>{{ $t('userInfo.basic.cropAvatar') }}</span>
        </v-card-title>
        <v-card-text>
          <div class="crop-container bg-surface-variant rounded-lg overflow-hidden">
             <img id="previewImage">
          </div>
        </v-card-text>
        <v-card-actions>
          <v-spacer/>
          <v-btn variant="text" @click="uploadAvatar.flag = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" rounded="lg" @click="uploadAvatarImg()">{{ $t('common.actions.confirm') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.profile-basic-card {
  overflow: hidden;
}

.profile-basic-card__title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 0;
  padding: 14px 20px;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.4;
}

.profile-basic-card__body {
  padding: 0;
}

.profile-basic-layout {
  display: grid;
  grid-template-columns: minmax(190px, 240px) minmax(0, 1fr);
}

.profile-basic-layout__avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 20px;
  border-right: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.14));
}

.profile-basic-layout__form {
  display: grid;
  gap: 14px;
  padding: 20px;
}

.profile-basic-field {
  display: grid;
  grid-template-columns: 112px minmax(0, 1fr);
  align-items: start;
  gap: 16px;
}

.profile-basic-field__label {
  padding-top: 10px;
  color: rgba(var(--v-theme-on-surface), 0.78);
  font-size: 13px;
  font-weight: 600;
  line-height: 20px;
}

.profile-basic-field__control {
  min-width: 0;
}

.profile-basic-layout__error {
  margin-left: 128px;
}

.avatar-wrapper {
  position: relative;
  width: 144px;
  height: 144px;
  border-radius: 50%;
  overflow: hidden;
}

.profile-avatar {
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.16));
  background: rgb(var(--v-theme-surface-variant));
  box-shadow: inset 0 0 0 1px rgba(var(--v-theme-on-surface), 0.08);
}

.editAvatar {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  opacity: 0;
  border: 0;
  border-radius: 50%;
  background-color: rgba(0, 0, 0, 0.52);
  color: white;
  cursor: pointer;
  font: inherit;
  transition: opacity 0.2s ease;
}

.avatar-wrapper:hover .editAvatar,
.editAvatar:focus-visible {
  opacity: 1;
}

.editAvatar span {
  margin-top: 8px;
  font-size: 13px;
  font-weight: 600;
}

.profile-basic-card__actions {
  min-height: 0;
  padding: 12px 20px;
}

.profile-basic-card__save {
  min-width: 120px;
}

@media (max-width: 900px) {
  .profile-basic-layout {
    grid-template-columns: 1fr;
  }

  .profile-basic-layout__avatar {
    padding: 20px;
    border-right: 0;
    border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.14));
  }

  .profile-basic-layout__form {
    padding: 20px;
  }
}

@media (max-width: 640px) {
  .profile-basic-card__title {
    padding: 14px 16px;
  }

  .profile-basic-layout__form {
    padding: 16px;
  }

  .profile-basic-field {
    grid-template-columns: 1fr;
    gap: 6px;
  }

  .profile-basic-field__label {
    padding-top: 0;
    font-size: 13px;
    line-height: 20px;
  }

  .profile-basic-layout__error {
    margin-left: 0;
  }

  .profile-basic-card__actions {
    padding: 12px 16px;
  }

  .profile-basic-card__save {
    width: 100%;
  }
}

.crop-container {
  min-height: 300px;
  display: flex;
  align-items: center;
  justify-content: center;
}

#previewImage {
  width: 100%;
  max-height: 500px;
  object-fit: contain;
}
</style>
