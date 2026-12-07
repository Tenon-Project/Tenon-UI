<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import UploadFiles from "@/components/input/uploadFiles.vue"
import format from "@/scripts/utils/format"
import message from "@/scripts/utils/message"
import dialogs from "@/scripts/utils/dialogs"
import { getApiMessage } from "@/scripts/utils/apiMessage"
import NodeOfflineOverlay from '@/components/nodeControl/nodeOfflineOverlay.vue'
import NodePanelState from '@/components/nodeControl/NodePanelState.vue'
import CodeEditor from '@/components/editor/CodeEditor.vue'
import { detectLanguageFromPath } from '@/shared/editor/languages'
import type { NodeControlPort } from '@/modules/nodes/node-control/api/NodeControlClient'
import { executeNodeFileActionApi, type NodeFileActionName } from '@/shared/api/node_manager'
import endpoints from '@/shared/api/endpoints'

const { t } = useI18n()

const props = defineProps<{
  client?: NodeControlPort
  node_uuid: string
  online: boolean
  initialPath?: string | string[]
}>()

const FILE_MANAGER_PATH_PREFIX = "tenon:node-file-manager:last-path:"
const pathInput = ref<string>("")
const currentPath = ref<string>("")
const parentPath = ref<string>("")
const entries = ref<any[]>([])
const loading = ref<boolean>(false)
const showHidden = ref<boolean>(true)
const selected = ref<any>(null)
const pending = ref<Record<string, any>>({})
const mkdirDialog = ref<boolean>(false)
const mkdirName = ref<string>("")
const renameDialog = ref<boolean>(false)
const renamePath = ref<string>("")
const chmodDialog = ref<boolean>(false)
const chmodMode = ref<string>("")
const editorDialog = ref<boolean>(false)
const editorPath = ref<string>("")
/** 编辑器语言：按被编辑文件的扩展名推断，脚本与配置自动获得语法高亮。 */
const editorLanguage = computed(() => detectLanguageFromPath(editorPath.value))
const editorContent = ref<string>("")
const editorLoading = ref<boolean>(false)
const editorSaveRequestId = ref<string>("")
const showUploadPanel = ref<boolean>(false)

const headers = [
  { title: t('node.control.fileManager.fields.name'), key: "name" },
  { title: t('node.control.fileManager.fields.type'), key: "type", width: 100 },
  { title: t('node.control.fileManager.fields.size'), key: "size", width: 120 },
  { title: t('node.control.fileManager.fields.mode'), key: "mode", width: 100 },
  { title: t('node.control.fileManager.fields.mtime'), key: "mtime", width: 180 },
  { title: t('node.control.fileManager.fields.actions'), key: "actions", sortable: false, width: 280 },
]

const uploadBaseUrl = computed(() => endpoints.nodes.files(props.node_uuid))
const displayPath = computed(() => currentPath.value || pathInput.value || "/")
const folderCount = computed(() => entries.value.filter(e => e.type === "dir").length)
const fileCount = computed(() => entries.value.filter(e => e.type === "file").length)

function handleResult(action: string, data: any) {
  switch (action) {
    case "list":
      currentPath.value = data.path; pathInput.value = data.path; parentPath.value = data.parent; entries.value = data.entries || []; saveLastPath(data.path); break
    case "read":
      if (data.binary) { message.showWarning(null, t('node.control.fileManager.messages.binaryFile')); return }
      editorPath.value = data.path; editorContent.value = data.content || ""; editorDialog.value = true; break
    default:
      message.showSuccess(null, t('node.control.fileManager.messages.completed')); loadDir(currentPath.value)
  }
}

function send(action: string, data: any = {}): string {
  if (!props.online) {
    message.showWarning(null, t('node.control.fileManager.messages.offline'))
    return ""
  }
  const requestId = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`
  const operation = action.replace(/^node_file:/, '') as NodeFileActionName
  pending.value[requestId] = { action: operation }
  loading.value = true
  void executeNodeFileActionApi(props.node_uuid, operation, data)
    .then((res) => {
      delete pending.value[requestId]
      loading.value = Object.keys(pending.value).length > 0
      const payload = (res?.data && typeof res.data === 'object' ? res.data : {}) as Record<string, any>
      if (requestId === editorSaveRequestId.value) {
        editorLoading.value = false
        editorSaveRequestId.value = ""
        if (payload.ok !== false) editorDialog.value = false
      }
      if (payload.ok === false) {
        message.showError(null, getApiMessage(payload, 'node.control.fileManager.messages.operationFailed'))
        return
      }
      handleResult(operation, payload.data && typeof payload.data === 'object' ? payload.data : payload)
    })
    .catch((err: unknown) => {
      delete pending.value[requestId]
      loading.value = Object.keys(pending.value).length > 0
      if (requestId === editorSaveRequestId.value) {
        editorLoading.value = false
        editorSaveRequestId.value = ""
      }
      const errData = (err as { response?: { data?: Record<string, unknown> } })?.response?.data
      message.showError(null, getApiMessage(errData || { message: err instanceof Error ? err.message : '' }, 'node.control.fileManager.messages.operationFailed'))
    })
  return requestId
}

function loadDir(path = pathInput.value) { send("node_file:list", { path, show_hidden: showHidden.value }) }

function loadLastPath(): string {
  if (!props.node_uuid) return ""
  try {
    return localStorage.getItem(`${FILE_MANAGER_PATH_PREFIX}${props.node_uuid}`) || ""
  } catch {
    return ""
  }
}

function normalizeInitialPath(): string {
  const value = props.initialPath
  return typeof value === "string" ? value.trim() : Array.isArray(value) && typeof value[0] === "string" ? value[0].trim() : ""
}

function saveLastPath(path: string) {
  if (!props.node_uuid || !path) return
  try {
    localStorage.setItem(`${FILE_MANAGER_PATH_PREFIX}${props.node_uuid}`, path)
  } catch {}
}

function openEntry(item: any) {
  if (item.type === "dir") { loadDir(item.path); return }
  if (item.type === "file") send("node_file:read", { path: item.path })
}

function goParent() { if (parentPath.value) loadDir(parentPath.value) }

function createDir() {
  if (!mkdirName.value) return
  const base = currentPath.value || pathInput.value
  const sep = base.endsWith("/") ? "" : "/"
  send("node_file:mkdir", { path: `${base}${sep}${mkdirName.value}` })
  mkdirDialog.value = false; mkdirName.value = ""
}

function saveEditor() {
  editorLoading.value = true
  editorSaveRequestId.value = send("node_file:write", { path: editorPath.value, content: editorContent.value, encoding: "utf-8" }) || ""
}

function openRename(item: any) { selected.value = item; renamePath.value = item.path; renameDialog.value = true }

function renameEntry() {
  if (!selected.value || !renamePath.value) return
  send("node_file:rename", { path: selected.value.path, target_path: renamePath.value })
  renameDialog.value = false
}

function openChmod(item: any) {
  selected.value = item; chmodMode.value = (item.mode || "0644").replace(/^0o/, ""); chmodDialog.value = true
}

function chmodEntry() {
  if (!selected.value || !chmodMode.value) return
  send("node_file:chmod", { path: selected.value.path, mode: chmodMode.value })
  chmodDialog.value = false
}

async function deleteEntry(item: any) {
  const confirmed = await dialogs.confirm(t('node.control.fileManager.messages.deleteConfirmTitle', { name: item.name }), item.type === "dir" ? t('node.control.fileManager.messages.deleteDirConfirmText') : t('node.control.fileManager.messages.deleteFileConfirmText'), "warning")
  if (!confirmed) return
  send("node_file:delete", { path: item.path, recursive: item.type === "dir" })
}

function handleUploadSuccess(fileInfo: any) {
  send("node_file:upload", { target_dir: currentPath.value || pathInput.value || "", file_name: fileInfo.file_name, hash: fileInfo.hash, download_url: fileInfo.download_url })
}

function getTypeColor(type: string): string { return type === "dir" ? "primary" : type === "file" ? "success" : "grey" }

function getTypeText(type: string): string {
  return type === "dir" ? t('node.control.fileManager.types.dir') : type === "file" ? t('node.control.fileManager.types.file') : t('node.control.fileManager.types.other')
}

function formatMtime(value: number): string {
  if (!value) return "-"
  return format.formatTimestampToStr(value * 1000)
}

onMounted(() => {
  const initialPath = normalizeInitialPath()
  const lastPath = initialPath || loadLastPath()
  if (lastPath) pathInput.value = lastPath
  if (props.online) loadDir(lastPath)
})
onUnmounted(() => {
  pending.value = {}
})
watch(() => props.online, (val) => { if (val) loadDir(currentPath.value || loadLastPath()) })
watch(showHidden, () => { if (props.online) loadDir(currentPath.value) })
watch(() => props.initialPath, () => {
  const next = normalizeInitialPath()
  if (!next || next === currentPath.value) return
  pathInput.value = next
  if (props.online) loadDir(next)
})
</script>

<template>
  <v-sheet class="file-manager" min-height="500" width="100%">
    <!--
      离线时只呈现离线态：头部目录/文件计数、路径、工具条按钮全部依赖
      节点实时数据，离线渲染它们等于给出假信息（0 个文件），
      而且「显示隐藏文件」「上传」这类按钮在离线时也无法工作。
    -->
    <node-offline-overlay v-if="!online" :flag="true" />

    <template v-else>
    <header class="file-manager__header">
      <div class="file-manager__path-card">
        <div class="file-manager__path-icon">
          <v-icon icon="mdi-folder-open-outline"/>
        </div>
        <div class="file-manager__path-copy">
          <span>{{ $t('node.control.fileManager.fields.path') }}</span>
          <strong>{{ displayPath }}</strong>
        </div>
      </div>
      <div class="file-manager__summary">
        <v-chip size="small" variant="tonal" prepend-icon="mdi-folder-outline">
          {{ $t('node.control.fileManager.summary.dirs', {count: folderCount}) }}
        </v-chip>
        <v-chip size="small" variant="tonal" prepend-icon="mdi-file-outline">
          {{ $t('node.control.fileManager.summary.files', {count: fileCount}) }}
        </v-chip>
      </div>
    </header>

    <div class="file-manager__panel">
      <div class="file-toolbar">
        <v-text-field
          v-model="pathInput"
          :label="$t('node.control.fileManager.fields.path')"
          prepend-inner-icon="mdi-folder-search-outline"
          hide-details
          density="compact"
          variant="outlined"
          @keyup.enter="loadDir(pathInput)"
        />
        <div class="file-toolbar__buttons">
          <v-tooltip :text="$t('node.control.fileManager.actions.parent')">
            <template #activator="{ props }">
              <v-btn v-bind="props" icon="mdi-arrow-up" variant="text" :disabled="!online || !parentPath" @click="goParent"/>
            </template>
          </v-tooltip>
          <v-tooltip :text="$t('node.control.fileManager.actions.refresh')">
            <template #activator="{ props }">
              <v-btn v-bind="props" icon="mdi-refresh" variant="text" :disabled="!online" @click="loadDir(pathInput)"/>
            </template>
          </v-tooltip>
          <v-tooltip :text="$t('node.control.fileManager.actions.newDir')">
            <template #activator="{ props }">
              <v-btn v-bind="props" icon="mdi-folder-plus" color="primary" variant="text" :disabled="!online" @click="mkdirDialog = true"/>
            </template>
          </v-tooltip>
          <v-tooltip :text="$t('node.control.fileManager.actions.showHidden')">
            <template #activator="{ props }">
              <v-btn
                v-bind="props"
                :icon="showHidden ? 'mdi-eye-outline' : 'mdi-eye-off-outline'"
                :color="showHidden ? 'primary' : undefined"
                :variant="showHidden ? 'tonal' : 'text'"
                @click="showHidden = !showHidden"
              />
            </template>
          </v-tooltip>
          <v-tooltip :text="$t('common.actions.upload')">
            <template #activator="{ props }">
              <v-btn
                v-bind="props"
                :icon="showUploadPanel ? 'mdi-upload-off-outline' : 'mdi-upload-outline'"
                :color="showUploadPanel ? 'primary' : undefined"
                :variant="showUploadPanel ? 'tonal' : 'text'"
                @click="showUploadPanel = !showUploadPanel"
              />
            </template>
          </v-tooltip>
        </div>
      </div>

      <div v-if="showUploadPanel" class="upload-row">
        <upload-files
          class="upload-input"
          :base_url="uploadBaseUrl"
          upload_mode="s3"
          :label="$t('node.control.fileManager.fields.uploadFile')"
          :multiple="true"
          :success_callback="handleUploadSuccess"
        />
      </div>
      <div class="file-table-shell">
        <!--
          离线时 entries 必然为空，若仍按「空目录」呈现就是在骗人：
          用户会以为目录真的没有文件，进而尝试新建或上传（都会失败）。
          这里先判定离线，再判定空目录。
        -->
        <node-panel-state
          v-if="!online"
          kind="offline"
        />
        <node-panel-state
          v-else-if="!loading && entries.length === 0"
          kind="empty"
          :title="$t('node.control.fileManager.empty.title')"
          :description="$t('node.control.fileManager.empty.text')"
        />
        <v-data-table
          v-else
          :headers="headers"
          :items="entries"
          :loading="loading"
          item-value="path"
          hover
          density="comfortable"
          class="file-table"
        >
          <template v-slot:no-data>
            <node-panel-state kind="empty" compact :title="$t('node.control.fileManager.empty.title')" :description="$t('node.control.fileManager.empty.text')" />
          </template>
          <template v-slot:item.name="{ item }">
            <button class="entry-name" :title="item.name" @click="openEntry(item)">
              <span class="entry-name__icon">
                <v-icon :icon="item.type === 'dir' ? 'mdi-folder' : 'mdi-file-outline'" size="small"/>
              </span>
              <span class="entry-name__text">{{ item.name }}</span>
            </button>
          </template>
          <template v-slot:item.type="{ item }">
            <v-chip :color="getTypeColor(item.type)" size="small" variant="tonal">{{ getTypeText(item.type) }}</v-chip>
          </template>
          <template v-slot:item.size="{ item }">
            <span v-if="item.type === 'file'">{{ format.formatBytes(item.size || 0) }}</span>
            <span v-else>-</span>
          </template>
          <template v-slot:item.mtime="{ item }">
            {{ formatMtime(item.mtime) }}
          </template>
          <template v-slot:item.actions="{ item }">
            <div class="file-actions">
              <v-btn icon="mdi-pencil" size="small" variant="text" :disabled="item.type !== 'file'" @click="openEntry(item)"/>
              <v-btn icon="mdi-form-textbox-password" size="small" variant="text" @click="openChmod(item)"/>
              <v-btn icon="mdi-rename-box" size="small" variant="text" @click="openRename(item)"/>
              <v-btn icon="mdi-delete" size="small" variant="text" color="error" @click="deleteEntry(item)"/>
            </div>
          </template>
        </v-data-table>
      </div>
    </div>

    <v-dialog v-model="mkdirDialog" max-width="420">
      <v-card :title="$t('node.control.fileManager.dialogs.newDir')">
        <v-card-text>
          <v-text-field v-model="mkdirName" hide-details="auto" :label="$t('node.control.fileManager.fields.dirName')" autofocus @keyup.enter="createDir"/>
        </v-card-text>
        <v-card-actions>
          <v-spacer/>
          <v-btn variant="text" @click="mkdirDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="tonal" @click="createDir">{{ $t('node.control.fileManager.actions.create') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="renameDialog" max-width="680">
      <v-card :title="$t('node.control.fileManager.dialogs.rename')">
        <v-card-text>
          <v-text-field v-model="renamePath" hide-details="auto" :label="$t('node.control.fileManager.fields.targetPath')" autofocus @keyup.enter="renameEntry"/>
        </v-card-text>
        <v-card-actions>
          <v-spacer/>
          <v-btn variant="text" @click="renameDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="tonal" @click="renameEntry">{{ $t('node.control.fileManager.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="chmodDialog" max-width="420">
      <v-card :title="$t('node.control.fileManager.dialogs.chmod')">
        <v-card-text>
          <v-text-field v-model="chmodMode" hide-details="auto" :label="$t('node.control.fileManager.fields.permission')" placeholder="644" autofocus @keyup.enter="chmodEntry"/>
        </v-card-text>
        <v-card-actions>
          <v-spacer/>
          <v-btn variant="text" @click="chmodDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="tonal" @click="chmodEntry">{{ $t('node.control.fileManager.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="editorDialog" max-width="960">
      <v-card>
        <v-card-title class="text-subtitle-1">{{ editorPath }}</v-card-title>
        <v-card-text>
          <CodeEditor
            v-model="editorContent"
            :language="editorLanguage"
            :height="480"
            hide-label
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer/>
          <v-btn variant="text" @click="editorDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="tonal" :loading="editorLoading" @click="saveEditor">{{ $t('node.control.fileManager.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    </template>
  </v-sheet>
</template>

<style scoped>
.file-manager {
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: 0;
  background: transparent;
}

.file-manager__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 0 16px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
}

.file-manager__path-card {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 10px;
}

.file-manager__path-icon {
  display: grid;
  flex: 0 0 36px;
  width: 36px;
  height: 36px;
  place-items: center;
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.1);
  color: rgb(var(--v-theme-primary));
}

.file-manager__path-copy {
  min-width: 0;
}

.file-manager__path-copy span {
  display: block;
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 12px;
  font-weight: 650;
}

.file-manager__path-copy strong {
  display: block;
  max-width: min(860px, 62vw);
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 14px;
  font-weight: 750;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.file-manager__summary {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
}

.file-manager__panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px 0 0;
}

.file-toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  align-items: center;
}

.file-toolbar__buttons {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.24);
}

.upload-row {
  padding: 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.16);
}

.upload-input {
  display: block;
  width: 100%;
}

.file-table-shell {
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.14);
}

.entry-name {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  min-width: 0;
  max-width: min(520px, 100%);
  text-align: left;
}

.entry-name__icon {
  display: grid;
  flex: 0 0 28px;
  width: 28px;
  height: 28px;
  place-items: center;
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.08);
  color: rgb(var(--v-theme-primary));
}

.entry-name__text {
  min-width: 0;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.file-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}

.file-table {
  overflow: hidden;
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
}

.file-table :deep(th) {
  background: rgba(var(--v-theme-surface-variant), 0.24) !important;
  font-size: 12px;
  font-weight: 750 !important;
  white-space: nowrap;
}

.file-table :deep(td) {
  border-bottom-color: rgba(var(--v-border-color), 0.08) !important;
  font-size: 13px;
}

.file-empty {
  display: flex;
  min-height: 220px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: rgba(var(--v-theme-on-surface), 0.58);
}

.file-empty--standalone {
  min-height: 260px;
  border: 1px dashed rgba(var(--v-border-color), 0.18);
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
}

.file-empty .v-icon {
  font-size: 42px;
  color: rgba(var(--v-theme-primary), 0.6);
}

.file-empty strong {
  color: rgba(var(--v-theme-on-surface), 0.86);
  font-size: 15px;
}

.file-empty span {
  font-size: 13px;
}

@media screen and (max-width: 1100px) {
  .file-manager__path-copy strong {
    max-width: 100%;
  }

  .file-toolbar {
    grid-template-columns: 1fr;
  }

  .file-toolbar__buttons {
    justify-content: flex-start;
    overflow-x: auto;
  }

  .file-table :deep(th:nth-child(3)),
  .file-table :deep(td:nth-child(3)),
  .file-table :deep(th:nth-child(4)),
  .file-table :deep(td:nth-child(4)),
  .file-table :deep(th:nth-child(5)),
  .file-table :deep(td:nth-child(5)) {
    display: none;
  }
}

@media screen and (max-width: 560px) {
  .file-manager__header {
    align-items: flex-start;
    flex-direction: column;
  }

  .file-table :deep(th:nth-child(2)),
  .file-table :deep(td:nth-child(2)) {
    display: none;
  }
}
</style>
