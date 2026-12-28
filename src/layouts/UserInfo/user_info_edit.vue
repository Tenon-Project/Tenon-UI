<script setup lang="ts">
import ChangePassword from "@/components/UserInfo/changePassword.vue"
import EditUserInfo from "@/components/UserInfo/editUserInfo.vue"
import LoginDevices from "@/components/UserInfo/loginDevices.vue"
import TwoFactorStatus from "@/components/UserInfo/TwoFactorStatus.vue"
import HostSlot from "@/shared/plugin-sdk/HostSlot.vue"
import { useSessionUserStore } from "@/shared/session/user"

const sessionUser = useSessionUserStore()
</script>

<template>
  <div class="user-info-grid">
    <div class="main-column">
      <EditUserInfo/>
      <host-slot v-if="sessionUser.id != null" :key="sessionUser.id" slot-id="user.profile.tabs" :props="{ user: { id: sessionUser.id } }" />
      <login-devices/>
    </div>
    <div class="side-column">
      <change-password/>
      <TwoFactorStatus/>
    </div>
  </div>
</template>

<style scoped>
.user-info-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.8fr) minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}

.main-column, .side-column {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
}

@media (max-width: 960px) {
  .user-info-grid {
    grid-template-columns: 1fr;
    gap: 16px;
  }

  .main-column, .side-column {
    gap: 16px;
  }
}
</style>
