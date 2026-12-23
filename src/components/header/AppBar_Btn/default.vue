<script setup lang="ts">
import MessageBellPopover from "@/components/header/MessageBellPopover.vue"
import UserInfoCard from "@/components/header/userInfoCard.vue"

withDefaults(defineProps<{ showAgent?: boolean; showPreferences?: boolean; showPlugins?: boolean }>(), { showPreferences: true })
const emit = defineEmits<{ 'open-agent': [] }>()
</script>

<template>
  <MessageBellPopover />
  <UserInfoCard :show-agent="showAgent" :show-preferences="showPreferences" :show-plugins="showPlugins" @open-agent="emit('open-agent')" />
</template>
