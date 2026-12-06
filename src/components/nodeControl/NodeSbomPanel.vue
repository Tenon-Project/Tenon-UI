<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import message from '@/scripts/utils/message'
import {
  createNodeSbomArtifactApi,
  downloadNodeSbomArtifactApi,
  listNodeSbomArtifactsApi,
  type NodeSbomArtifact,
  type NodeSbomFormat,
} from '@/shared/api/node_manager'

const props = defineProps<{ nodeUuid: string }>()

const artifacts = ref<NodeSbomArtifact[]>([])
const format = shallowRef<NodeSbomFormat>('spdx-json')
const loading = shallowRef(false)
const generating = shallowRef(false)
const downloadingArtifactId = shallowRef('')
const formatOptions = [
  { title: 'SPDX 2.3 JSON', value: 'spdx-json' },
  { title: 'CycloneDX 1.5 JSON', value: 'cyclonedx-json' },
]
const hasArtifacts = computed(() => artifacts.value.length > 0)

function dataOf<T>(response: unknown): T | null {
  const data = (response as { data?: unknown })?.data
  return data && typeof data === 'object' && 'data' in data
    ? (data as { data?: T }).data || null
    : data as T || null
}

async function refresh() {
  if (!props.nodeUuid) return
  loading.value = true
  try {
    artifacts.value = dataOf<{ items?: NodeSbomArtifact[] }>(await listNodeSbomArtifactsApi(props.nodeUuid))?.items || []
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '无法读取节点 SBOM')
  } finally {
    loading.value = false
  }
}

async function generate() {
  if (!props.nodeUuid) return
  generating.value = true
  try {
    const artifact = dataOf<NodeSbomArtifact>(await createNodeSbomArtifactApi(props.nodeUuid, format.value))
    if (artifact) {
      artifacts.value = [...artifacts.value.filter(item => item.format !== artifact.format), artifact]
    }
    message.showSuccess(null, 'OS 软件包 SBOM 已生成')
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || 'SBOM 生成失败，请先采集软件包清单')
  } finally {
    generating.value = false
  }
}

async function download(artifact: NodeSbomArtifact) {
  if (!props.nodeUuid || downloadingArtifactId.value) return
  downloadingArtifactId.value = artifact.artifact_id
  try {
    const response = await downloadNodeSbomArtifactApi(props.nodeUuid, artifact.artifact_id)
    const blob = response instanceof Blob ? response : (response as { data?: Blob }).data
    if (!(blob instanceof Blob)) throw new Error('SBOM 下载响应无效')
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `node-sbom-${artifact.artifact_id}.${artifact.format === 'spdx-json' ? 'spdx.json' : 'cdx.json'}`
    anchor.click()
    URL.revokeObjectURL(url)
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || 'SBOM 下载失败')
  } finally {
    downloadingArtifactId.value = ''
  }
}

onMounted(refresh)
</script>

<template>
  <v-card class="node-sbom-panel" variant="tonal">
    <v-card-title class="text-subtitle-1">OS 软件供应链</v-card-title>
    <v-card-text class="node-sbom-panel__body">
      <div class="node-sbom-panel__actions">
        <v-select
          v-model="format"
          class="node-sbom-panel__format"
          density="compact"
          hide-details
          :items="formatOptions"
          label="SBOM 格式"
        />
        <v-btn data-testid="sbom-generate" color="primary" :loading="generating" @click="generate">生成 SBOM</v-btn>
        <v-btn variant="tonal" :loading="loading" @click="refresh">刷新</v-btn>
      </div>
      <v-alert v-if="!hasArtifacts" density="compact" type="info" variant="tonal">当前软件包快照尚未生成 SBOM。</v-alert>
      <v-list v-else density="compact" class="node-sbom-panel__list">
        <v-list-item v-for="artifact in artifacts" :key="artifact.artifact_id">
          <v-list-item-title>{{ artifact.format === 'spdx-json' ? 'SPDX 2.3' : 'CycloneDX 1.5' }}</v-list-item-title>
          <v-list-item-subtitle>哈希：{{ artifact.content_sha256 }}；生成时间：{{ artifact.created_at }}</v-list-item-subtitle>
          <template #append>
            <v-btn
              :data-testid="`sbom-download-${artifact.artifact_id}`"
              size="small"
              variant="text"
              :loading="downloadingArtifactId === artifact.artifact_id"
              @click="download(artifact)"
            >下载</v-btn>
          </template>
        </v-list-item>
      </v-list>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.node-sbom-panel__body { display: grid; gap: 12px; }
.node-sbom-panel__actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.node-sbom-panel__format { min-width: 180px; max-width: 260px; }
.node-sbom-panel__list { border-top: 1px solid rgba(var(--v-theme-on-surface), .12); }
</style>
