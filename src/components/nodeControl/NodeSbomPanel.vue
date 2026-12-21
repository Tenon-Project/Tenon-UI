<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import {
  createNodeSbomArtifactApi,
  downloadNodeSbomArtifactApi,
  listNodeSbomArtifactsApi,
  type NodeSbomArtifact,
  type NodeSbomFormat,
} from '@/shared/api/node_manager'

const props = defineProps<{ nodeUuid: string }>()
const { t } = useI18n()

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

async function copySha256(hash: string) {
  if (!hash) return
  try {
    await navigator.clipboard.writeText(hash)
    message.showSuccess(null, t('node.control.assetsSecurity.sbom.copiedHash'))
  } catch {
    message.showError(null, t('common.feedback.operationFailed'))
  }
}

async function refresh() {
  if (!props.nodeUuid) return
  loading.value = true
  try {
    artifacts.value = dataOf<{ items?: NodeSbomArtifact[] }>(await listNodeSbomArtifactsApi(props.nodeUuid))?.items || []
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.assetsSecurity.sbom.loadFailed'))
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
    message.showSuccess(null, t('node.control.assetsSecurity.sbom.generated'))
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.assetsSecurity.sbom.generateFailed'))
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
    if (!(blob instanceof Blob)) throw new Error(t('node.control.assetsSecurity.sbom.downloadFailed'))
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `node-sbom-${artifact.artifact_id}.${artifact.format === 'spdx-json' ? 'spdx.json' : 'cdx.json'}`
    anchor.click()
    URL.revokeObjectURL(url)
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.assetsSecurity.sbom.downloadFailed'))
  } finally {
    downloadingArtifactId.value = ''
  }
}

onMounted(refresh)
defineExpose({ refresh })
</script>

<template>
  <v-card class="node-sbom-panel" variant="tonal">
    <v-card-title class="text-subtitle-1">{{ $t('node.control.assetsSecurity.sbom.title') }}</v-card-title>
    <v-card-text class="node-sbom-panel__body">
      <div class="node-sbom-panel__actions">
        <v-select
          v-model="format"
          class="node-sbom-panel__format"
          density="compact"
          variant="outlined"
          hide-details
          :items="formatOptions"
          :label="$t('node.control.assetsSecurity.sbom.formatLabel')"
        />
        <v-btn data-testid="sbom-generate" size="small" color="primary" :loading="generating" @click="generate">
          {{ $t('node.control.assetsSecurity.sbom.generate') }}
        </v-btn>
        <v-btn size="small" variant="tonal" :loading="loading" @click="refresh">
          {{ $t('common.actions.refresh') }}
        </v-btn>
      </div>
      <v-alert v-if="!hasArtifacts" density="compact" type="info" variant="tonal">
        {{ $t('node.control.assetsSecurity.sbom.empty') }}
      </v-alert>
      <v-list v-else density="compact" class="node-sbom-panel__list">
        <v-list-item v-for="artifact in artifacts" :key="artifact.artifact_id">
          <v-list-item-title>{{ artifact.format === 'spdx-json' ? 'SPDX 2.3' : 'CycloneDX 1.5' }}</v-list-item-title>
          <v-list-item-subtitle>
            <div class="sbom-meta-row">
              <span class="sbom-hash-wrap">
                <span>{{ $t('node.control.assetsSecurity.sbom.hashLabel') }}:</span>
                <code class="sbom-hash" :title="artifact.content_sha256">{{ artifact.content_sha256 }}</code>
                <v-btn
                  v-if="artifact.content_sha256"
                  :data-testid="`sbom-copy-${artifact.artifact_id}`"
                  icon="mdi-content-copy"
                  size="x-small"
                  variant="text"
                  :title="$t('node.control.assetsSecurity.sbom.copyHash')"
                  :aria-label="$t('node.control.assetsSecurity.sbom.copyHash')"
                  @click.stop="copySha256(artifact.content_sha256)"
                />
              </span>
              <span>{{ $t('node.control.assetsSecurity.sbom.generatedAt') }}: {{ displayBrowserDateTime(artifact.created_at, artifact.created_at) }}</span>
            </div>
          </v-list-item-subtitle>
          <template #append>
            <v-btn
              :data-testid="`sbom-download-${artifact.artifact_id}`"
              size="small"
              variant="text"
              prepend-icon="mdi-download"
              :loading="downloadingArtifactId === artifact.artifact_id"
              @click="download(artifact)"
            >
              {{ $t('node.control.assetsSecurity.sbom.download') }}
            </v-btn>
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
.sbom-meta-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
.sbom-hash-wrap { display: inline-flex; align-items: center; gap: 4px; max-width: 280px; }
.sbom-hash { display: inline-block; max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 11.5px; }
</style>
