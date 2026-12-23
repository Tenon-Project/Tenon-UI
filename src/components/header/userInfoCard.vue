<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import bus from 'vue3-eventbus'
import bus_constant from "@/scripts/constant/bus_constant"
import { apiUsersPath } from "@/shared/api/paths"
import { currentUserSnapshot, refreshCurrentUser } from "@/shared/session/user"
import { withDownloadTicket } from "@/scripts/utils/webSocketUtil"
import { generatedAvatarDataUrl, resolveAvatarSeed } from "@/shared/users/avatar"
import HeaderAccountTools from "./HeaderAccountTools.vue"
import LogoutBtn from "@/components/header/logout.vue"

const router = useRouter()
const { t } = useI18n()
const props = withDefaults(defineProps<{
  showAgent?: boolean
  showPreferences?: boolean
  showPlugins?: boolean
  /** 仅用于独立预览和组件单测，生产入口不传递，避免绕开真实数据流。 */
  previewState?: {
    avatar?: string
  }
}>(), { showPreferences: true })
const emit = defineEmits<{ 'open-agent': [] }>()
const open = ref(false)
const guardPending = ref(0)
const badgeLabel = computed(() => guardPending.value > 99 ? '99+' : String(guardPending.value))
function closeMenu() { open.value = false }
function openAgent() { closeMenu(); emit('open-agent') }

const avatarPath = () => apiUsersPath('/me/avatar')
const avatar = ref<string>('')
const currentUser = computed(() => currentUserSnapshot())
const userSeed = computed(() => resolveAvatarSeed(currentUser.value))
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

function toUserInfo() {
  closeMenu()
  router.push({ name: 'userInfo' })
}

const handleAvatarUpdate = () => {
  return Promise.resolve(refreshCurrentUser()).finally(() => refreshAvatar(true))
}

const handleUserInfoUpdate = () => {
  refreshCurrentUser()
}

onMounted(() => {
  if (props.previewState) {
    avatar.value = props.previewState.avatar || ''
    return
  }
  refreshAvatar()
  bus.on(bus_constant.UPDATE_AVATAR, handleAvatarUpdate)
  bus.on(bus_constant.UPDATE_USER_INFO, handleUserInfoUpdate)
})

onUnmounted(() => {
  bus.off(bus_constant.UPDATE_AVATAR, handleAvatarUpdate)
  bus.off(bus_constant.UPDATE_USER_INFO, handleUserInfoUpdate)
})
</script>

<template>
  <v-menu v-model="open" eager :close-on-content-click="false" location="bottom end" :offset="8" content-class="user-info-menu">
    <template v-slot:activator="{ props }">
      <v-btn
        class="userInfoCard user-info-card"
        :aria-label="($user.userName || t('header.user.info')) + (guardPending > 0 ? ' · ' + t('header.tools.pending', { count: guardPending }) : '')"
        :title="guardPending > 0 ? t('header.tools.pending', { count: guardPending }) : t('header.user.info')"
        data-test="user-info-menu-button"
        rounded="lg"
        size="auto"
        variant="text"
        v-bind="props">
        <template v-slot:prepend>
          <v-badge :model-value="guardPending > 0" :content="badgeLabel" color="warning" location="top end" data-test="user-info-guard-badge">
            <v-avatar class="user-info-card__avatar" :image="displayAvatar" size="32" />
          </v-badge>
        </template>
        <span class="username">{{ $user.userName }}</span>
      </v-btn>
    </template>
    <v-list
      class="user-info-menu__list"
      density="compact"
      min-width="240"
      max-width="calc(100vw - 24px)"
      role="menu"
      rounded="lg"
      data-test="user-info-menu-list"
    >
      <v-list-item
        class="user-info-menu__item"
        data-test="user-info-profile-item"
        role="menuitem"
        rounded="lg"
        :title="t('header.user.info')"
        @click="toUserInfo"
      >
        <template #prepend>
          <v-icon icon="mdi-account-outline" size="20"/>
        </template>
      </v-list-item>

      <v-divider/>

      <HeaderAccountTools :show-agent="showAgent" :show-preferences="showPreferences" :show-plugins="showPlugins"
        @pending="guardPending = $event" @selected="closeMenu" @open-agent="openAgent" />
      <v-divider/>
      <LogoutBtn menu-item @selected="closeMenu" />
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

:global(.user-info-menu .v-list-item) {
  min-height: 44px;
  border-radius: 8px;
  font-size: 14px;
}

:global(.user-info-menu .v-list-item .v-list-item-title) {
  font-size: 14px;
  font-weight: 500;
}

:global(.user-info-menu .v-list-item__prepend > .v-icon) { margin-inline-end: 12px; }
:global(.user-info-menu .v-divider) { margin-block: 4px; }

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
