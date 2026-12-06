<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import bus from 'vue3-eventbus'
import notice from '@/scripts/utils/notice'
import bus_constant from "@/scripts/constant/bus_constant"
import { getUnreadCountApi } from "@/shared/api/message"
import format from "@/scripts/utils/format"
import { createMessageNotificationStreamClient, type MessageNotificationStreamClient, type MessageNotifyEvent } from "@/shared/realtime/messageNotificationStream"
import { apiUsersPath } from "@/shared/api/paths"
import { currentUserSnapshot, refreshCurrentUser } from "@/shared/session/user"
import { withDownloadTicket } from "@/scripts/utils/webSocketUtil"
import { tokenStorage } from "@/shared/auth/tokenStorage"
import { generatedAvatarDataUrl } from "@/shared/users/avatar"

const router = useRouter()
const { t } = useI18n()
const props = defineProps<{
  /** 仅用于独立预览和组件单测，生产入口不传递，避免绕开真实数据流。 */
  previewState?: {
    avatar?: string
    unread?: number
  }
}>()

let sseClient: MessageNotificationStreamClient | null = null
let mounted = false
const avatarPath = () => apiUsersPath('/me/avatar')
const avatar = ref<string>('')
const unread = ref<number>(0)
const hasUnread = computed(() => unread.value > 0)
const unreadLabel = computed(() => format.maximumNumber(unread.value, 1000))
const currentUser = computed(() => currentUserSnapshot())
const userSeed = computed(() => currentUser.value.realName || currentUser.value.userName || 'tenon-user')
const displayAvatar = computed(() => avatar.value || generatedAvatarDataUrl(userSeed.value))

async function refreshAvatar(force = false) {
  const snapshot = currentUserSnapshot()
  if (!force && !snapshot.avatar) {
    avatar.value = ''
    return
  }
  try {
    avatar.value = await withDownloadTicket(`${avatarPath()}?v=${Math.random()}`)
  } catch {
    avatar.value = ''
  }
}

function connectMessageStream() {
  if (!mounted || sseClient) return
  if (!tokenStorage.getAccess()) return
  const client = createMessageNotificationStreamClient()
  client.onEvent(handleMessageEvent)
  client.connect()
  if (!mounted) {
    client.close()
    return
  }
  sseClient = client
}

function handleMessageEvent(event: MessageNotifyEvent) {
  if (event.type === 'newMessage') {
    notice.info(t('header.user.newMessage'))
    unread.value = Number.isSafeInteger(event.data) ? event.data : 0
    bus.emit(bus_constant.UPDATE_MESSAGE, unread.value)
  } else if (event.type === 'unread') {
    unread.value = Number.isSafeInteger(event.data) ? event.data : 0
  }
}

function toUserInfo() {
  router.push({ name: 'userInfo' })
}

function toMessage() {
  bus.emit(bus_constant.TO_MESSAGE)
  router.push({ name: 'message' })
}

function getUnread() {
  getUnreadCountApi().then((res: any) => {
    const count = res.data; unread.value = typeof count === 'number' ? count : 0
  }).catch((err) => { console.warn('获取未读数失败:', err) })
}

const handleAvatarUpdate = () => {
  return Promise.resolve(refreshCurrentUser()).finally(() => refreshAvatar(true))
}

const handleUserInfoUpdate = () => {
  refreshCurrentUser()
}

onMounted(() => {
  mounted = true
  if (props.previewState) {
    avatar.value = props.previewState.avatar || ''
    unread.value = typeof props.previewState.unread === 'number' ? props.previewState.unread : 0
    return
  }
  refreshAvatar()
  getUnread()
  bus.on(bus_constant.UPDATE_AVATAR, handleAvatarUpdate)
  bus.on(bus_constant.UPDATE_USER_INFO, handleUserInfoUpdate)
  connectMessageStream()
})

onUnmounted(() => {
  mounted = false
  bus.off(bus_constant.UPDATE_AVATAR, handleAvatarUpdate)
  bus.off(bus_constant.UPDATE_USER_INFO, handleUserInfoUpdate)
  if (sseClient) sseClient.close()
  sseClient = null
})
</script>

<template>
  <v-menu location="bottom end" :offset="8" content-class="user-info-menu">
    <template v-slot:activator="{ props }">
      <v-btn
        class="userInfoCard user-info-card"
        :aria-label="$user.userName || t('header.user.info')"
        data-test="user-info-menu-button"
        rounded="lg"
        size="auto"
        variant="text"
        v-bind="props">
        <template v-slot:prepend>
          <v-badge
            :model-value="hasUnread"
            dot
            color="error"
            location="top end"
            offset-x="1"
            offset-y="1"
          >
            <v-avatar
              class="user-info-card__avatar"
              :image="displayAvatar"
              size="32"
            />
          </v-badge>
        </template>
        <span class="username">{{ $user.userName }}</span>
      </v-btn>
    </template>
    <v-list
      class="user-info-menu__list"
      density="compact"
      min-width="200"
      rounded="lg"
      data-test="user-info-menu-list"
    >
      <v-list-item
        class="user-info-menu__item"
        data-test="user-info-profile-item"
        rounded="lg"
        :title="t('header.user.info')"
        @click="toUserInfo"
      >
        <template #prepend>
          <v-icon icon="mdi-account-outline" size="20"/>
        </template>
      </v-list-item>

      <v-divider/>

      <v-list-item
        class="user-info-menu__item"
        data-test="user-info-message-item"
        rounded="lg"
        :title="t('header.user.messages')"
        @click="toMessage"
      >
        <template #prepend>
          <v-icon icon="mdi-bell-outline" size="20"/>
        </template>
        <template v-slot:append>
          <v-badge
            v-if="hasUnread"
            :content="unreadLabel"
            class="user-info-menu__badge"
            color="error"
            inline
          />
        </template>
      </v-list-item>
    </v-list>
  </v-menu>
</template>

<style scoped>
.userInfoCard {
  margin-right: 5px;
}

:global(.user-info-card) {
  min-width: 0;
  padding: 6px 10px;
  border-radius: 8px;
  text-transform: none;
}

:global(.user-info-card .username) {
  max-width: 140px;
  margin-left: 10px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-transform: none;
}

:global(.user-info-card__avatar) {
  background: #fff;
  box-shadow: inset 0 0 0 1px rgba(var(--v-theme-on-surface), 0.08);
}

:global(.v-overlay__content.user-info-menu) {
  overflow: visible;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 12px 28px rgba(15, 23, 42, 0.14);
}

:global(.user-info-menu .user-info-menu__list) {
  padding: 6px;
  border-radius: 8px;
}

:global(.user-info-menu .user-info-menu__item) {
  min-height: 40px;
  border-radius: 8px;
  font-size: 14px;
}

:global(.user-info-menu .user-info-menu__item .v-list-item-title) {
  font-size: 14px;
  font-weight: 500;
}

:global(.user-info-menu .user-info-menu__badge) {
  margin-right: 8px;
}

@media screen and (max-width: 600px) {
  .userInfoCard {
    margin-right: 0;
    padding-inline: 4px !important;
  }

  .userInfoCard .username {
    display: none;
  }
}
</style>
