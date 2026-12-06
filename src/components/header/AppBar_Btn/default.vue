<script setup lang="ts">
import GuardInboxBell from "@/components/header/GuardInboxBell.vue"
import MessageBellPopover from "@/components/header/MessageBellPopover.vue"
import UserInfoCard from "@/components/header/userInfoCard.vue"
import LogoutBtn from "@/components/header/logout.vue"
</script>

<template>
  <GuardInboxBell />
  <MessageBellPopover />
  <userInfoCard />
  <logout-btn />
</template>

<style scoped>

</style>
