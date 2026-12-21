<script setup lang="ts">
import { ref, onUnmounted } from 'vue'
import Node_list_layout from "@/layouts/Node/node_list_layout.vue"
import outUtil from "@/scripts/utils/outUtil"
import NodeConfigGuide from "@/components/dialogs/node/NodeConfigGuide.vue"

interface ShowMsg {
  flag: boolean
  key: string | null
}

interface NodeConfigGuideState {
  flag: boolean
  node: any
  mode: 'create' | 'reset'
}

const show_msg = ref<ShowMsg>({ flag: false, key: null })
const nodeToken = ref<string | null>(null)
const nodeConfigGuide = ref<NodeConfigGuideState>({ flag: false, node: null, mode: 'create' })

function show_token(type: string, token: any) {
  if (!token?.token) return
  switch (type) {
    case "new_node":
      show_msg.value.key = "node.list.tokenCreated"
      nodeToken.value = token.token
      show_msg.value.flag = true
      nodeConfigGuide.value.node = token
      nodeConfigGuide.value.mode = 'create'
      nodeConfigGuide.value.flag = true
      break
    case "reset_token":
      show_msg.value.key = "node.list.tokenReset"
      nodeToken.value = token.token
      show_msg.value.flag = true
      nodeConfigGuide.value.node = token
      nodeConfigGuide.value.mode = 'reset'
      break
  }
}

onUnmounted(() => {
  show_msg.value.flag = false
  show_msg.value.key = null
})
</script>

<template>
  <section class="sm-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-server-network</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('node.list.title') }}</h1>
        </div>
      </div>
    </header>

    <v-alert
      variant="tonal"
      v-if="show_msg.flag"
      type="success"
      closable
      class="node-list-page__alert"
    >
      <template #default>
        <span>
          {{ show_msg.key ? $t(show_msg.key) : '' }}
          <span v-if="nodeToken">{{ $t('node.list.tokenTip') }}</span>
          <span
            @click="outUtil.copyToken(nodeToken)"
            class="cursor-pointer text-decoration-underline"
            v-if="nodeToken">
            {{ $t('node.list.token') }}
          </span>
          <span
            @click="nodeConfigGuide.flag = true"
            class="cursor-pointer text-decoration-underline ml-2"
            v-if="nodeConfigGuide.node">
            {{ $t('node.list.configGuide') }}
          </span>
        </span>
      </template>
    </v-alert>

    <node_list_layout @show_token="show_token"/>

    <node-config-guide
      :flag="nodeConfigGuide.flag"
      :node="nodeConfigGuide.node"
      :mode="nodeConfigGuide.mode"
      @close="nodeConfigGuide.flag = false"
    />
  </section>
</template>

<style scoped>
.node-list-page__alert {
  margin: 0;
}

</style>
