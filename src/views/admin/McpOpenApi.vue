<script setup lang="ts">
/**
 * 开放 API 凭据管理 — 完整页（设置中心外的深链入口）。
 *
 * 设置中心内嵌走路由 meta.settingsEmbed 声明的 McpKeyManage 面板；
 * 本壳只负责页面级标题与 sm-panel 容器（与 WorkspaceRuntime.vue 同构）。
 */
import { useI18n } from 'vue-i18n'
import McpKeyManage from '@/components/mcpKeyManage/McpKeyManage.vue'

const { t } = useI18n()
</script>

<template>
    <section class="sm-page sm-page--wide">
        <header class="sm-page__header">
            <div class="sm-page__title">
                <div class="sm-page__icon" aria-hidden="true">
                    <v-icon icon="mdi-key-chain-variant" size="24" />
                </div>
                <div>
                    <h1 class="sm-page__heading">{{ t('mcp.openapiKey.pageTitle') }}</h1>
                </div>
            </div>
        </header>
        <section class="sm-panel"><div class="sm-panel__body"><McpKeyManage /></div></section>
    </section>
</template>
