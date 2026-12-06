<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import NodeControlView from '@/modules/nodes/node-control/views/NodeControlView.vue'
import { resolveNodeControlNodeUuid } from './nodeControlRoute'

const route = useRoute()
const router = useRouter()
const nodeUuid = computed(() => resolveNodeControlNodeUuid(route))
</script>

<template>
  <section class="sm-page sm-page--wide node-control-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <v-btn
          class="node-control-page__back"
          variant="tonal"
          size="small"
          icon
          :title="$t('common.actions.back')"
          @click="router.push({ name: 'nodeList' })"
        >
          <v-icon icon="mdi-arrow-left" />
        </v-btn>
        <div class="sm-page__icon" aria-hidden="true">
          <v-icon icon="mdi-console-network-outline" size="24" />
        </div>
        <div>
          <h1 class="sm-page__heading">{{ $t('node.control.title') }}</h1>
        </div>
      </div>
    </header>
    <node-control-view :key="nodeUuid" :node-uuid="nodeUuid" />
  </section>
</template>

<style scoped>
.node-control-page__back {
  flex: 0 0 auto;
}
</style>
