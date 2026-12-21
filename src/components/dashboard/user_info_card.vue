<script lang="ts">
import { defineComponent } from 'vue'
import {getInfoApi} from "@/shared/api/users";
import {withDownloadTicket} from "@/scripts/utils/webSocketUtil";
import { apiUsersPath } from "@/shared/api/paths";
import { generatedAvatarDataUrl, resolveAvatarSeed } from "@/shared/users/avatar";

export default defineComponent({
  name: "user_info_card",
  data: () => {
    return {
      username: "UserName",
      group: "",
      avatarUrl: '',
    }
  },
  mounted() {
    this.getUserInfo()
  },
  computed: {
    displayAvatar(): string {
      return this.avatarUrl || generatedAvatarDataUrl(resolveAvatarSeed({ username: this.username }))
    },
  },
  methods: {
    async refreshAvatar() {
      try {
        this.avatarUrl = await withDownloadTicket(`${apiUsersPath('/me/avatar')}?v=${Math.random()}`)
      } catch {
        this.avatarUrl = ''
      }
    },
    getUserInfo() {
      getInfoApi().then(res => {
        const data = res.data
        if (data) {
          this.username = data.userName || 'UserName'
          this.group = data.group || ''
          if (data.avatar) this.refreshAvatar()
          else this.avatarUrl = ''
        }
      }).catch((err) => { console.warn('获取用户信息失败:', err) })
    },
  }
})
</script>

<template>
  <div class="user_info">
    <div class="user_info__avatar-wrap">
      <v-avatar class="user_info__avatar" size="72" :image="displayAvatar"></v-avatar>
      <span class="user_info__status"></span>
    </div>
    <div class="user_info__content">
      <p class="username">{{ username }}</p>
      <p class="user_group">{{ group || $t('common.fields.unknown') }}</p>
      <v-btn
        class="user_info__action"
        color="primary"
        size="small"
        variant="tonal"
        prepend-icon="mdi-account-cog-outline"
        @click="$router.push({ name: 'userInfo' })"
      >
        {{ $t('dashboard.actions.profile') }}
      </v-btn>
    </div>
  </div>
</template>

<style scoped>
.user_info {
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 104px;
  padding: 14px;
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.26);
}

.user_info__avatar-wrap {
  position: relative;
  flex: 0 0 auto;
}

.user_info__avatar {
  background: rgb(var(--v-theme-surface-variant));
  box-shadow: inset 0 0 0 1px rgba(var(--v-theme-on-surface), 0.08);
}

.user_info__status {
  position: absolute;
  right: 2px;
  bottom: 2px;
  width: 15px;
  height: 15px;
  border: 3px solid rgb(var(--v-theme-surface));
  border-radius: 50%;
  background: rgb(var(--v-theme-success));
}

.user_info__content {
  min-width: 0;
}

.username {
  margin: 0;
  overflow: hidden;
  font-size: 20px;
  font-weight: 750;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user_group {
  margin: 4px 0 12px;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 13px;
  line-height: 1.35;
}

.user_info__action {
  min-width: auto;
}

@media (max-width: 480px) {
  .user_info {
    align-items: flex-start;
  }
}
</style>
