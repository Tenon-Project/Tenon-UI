<script setup lang="ts">
/**
 * 终端登录表单（本机 PTY 模式）。
 *
 * 不再需要 SSH 主机/端口/密码——节点 Agent 直接在本机开 PTY。
 * 只需选择目标用户名（默认 root）。
 */
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const props = defineProps<{
  sendRequest: (action: string, data?: unknown) => boolean | void
}>()

const username = ref<string>('root')

function login() {
  send({
    action: 'terminal:login',
    data: { username: username.value }
  })
}

function send(data: { action: string; data?: unknown }) { props.sendRequest(data.action, data.data) }
</script>

<template>
  <v-sheet class="mx-auto" width="300">
    <div class="text-body-2 text-medium-emphasis mb-4">
      <v-icon size="16" class="mr-1">mdi-information</v-icon>
      使用节点 Agent 打开本机终端。
    </div>
    <v-text-field
      v-model="username"
      hide-details="auto"
      :label="$t('node.control.terminal.username')"
      prepend-inner-icon="mdi-account"
    ></v-text-field>
    <v-btn class="mt-2" block color="primary" @click="login">
      <v-icon start>mdi-console</v-icon>
      {{ $t('node.control.terminal.login') }}
    </v-btn>
  </v-sheet>
</template>

<style scoped>

</style>
