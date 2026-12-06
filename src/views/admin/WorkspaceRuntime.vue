<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import WorkspaceRuntimeManager from '@/components/workspaceRuntime/WorkspaceRuntimeManager.vue'

const { t } = useI18n()
</script>

<template>
  <section class="sm-page sm-page--wide">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon" aria-hidden="true">
          <v-icon icon="mdi-laptop" size="24" />
        </div>
        <div>
          <h1 class="sm-page__heading">{{ t('workspaceRuntime.title') }}</h1>
        </div>
      </div>
    </header>
    <section class="sm-panel"><div class="sm-panel__body"><WorkspaceRuntimeManager /></div></section>
  </section>
</template>
