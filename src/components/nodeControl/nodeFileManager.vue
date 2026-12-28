<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onUnmounted, watch } from 'vue'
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
const editingPath = ref<boolean>(false)
const pathFieldRef = ref<{ focus?: () => void } | null>(null)
const searchQuery = ref<string>("")
const downloadingPath = ref<string>("")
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

const headers = computed(() => [
  { title: t('node.control.fileManager.fields.name'), key: "name", minWidth: 220 },
  { title: t('node.control.fileManager.fields.type'), key: "type", width: 88, minWidth: 76 },
  { title: t('node.control.fileManager.fields.size'), key: "size", width: 104, minWidth: 92, align: 'end' as const },
  { title: t('node.control.fileManager.fields.mode'), key: "mode", width: 92, minWidth: 84 },
  { title: t('node.control.fileManager.fields.mtime'), key: "mtime", width: 168, minWidth: 156 },
  { title: t('node.control.fileManager.fields.actions'), key: "actions", sortable: false, width: 112, minWidth: 96, align: 'end' as const },
])

interface BreadcrumbSegment {
  label: string
  path: string
}

const uploadBaseUrl = computed(() => endpoints.nodes.files(props.node_uuid))
const displayPath = computed(() => currentPath.value || pathInput.value || "/")
const breadcrumbs = computed<BreadcrumbSegment[]>(() => {
  const raw = displayPath.value.trim() || "/"
  const normalized = raw.replace(/\\/g, "/")
  const driveMatch = /^([A-Za-z]:)(\/.*)?$/.exec(normalized)
  if (driveMatch) {
    const drive = driveMatch[1]
    const rest = (driveMatch[2] || "/").split("/").filter(Boolean)
    const segments: BreadcrumbSegment[] = [{ label: `${drive}/`, path: `${drive}/` }]
    let acc = drive
    for (const part of rest) {
      acc = `${acc}/${part}`
      segments.push({ label: part, path: acc })
    }
    return segments
  }
  const parts = normalized.split("/").filter(Boolean)
  const segments: BreadcrumbSegment[] = [{ label: "/", path: "/" }]
  let acc = ""
  for (const part of parts) {
    acc = `${acc}/${part}`
    segments.push({ label: part, path: acc })
  }
  return segments
})
const filteredEntries = computed(() => {
  const kw = searchQuery.value.trim().toLowerCase()
  if (!kw) return entries.value
  return entries.value.filter((entry) => String(entry.name || "").toLowerCase().includes(kw))
})
const folderCount = computed(() => entries.value.filter(e => e.type === "dir").length)
const fileCount = computed(() => entries.value.filter(e => e.type === "file").length)

function startEditingPath() {
  pathInput.value = displayPath.value
  editingPath.value = true
  void nextTick(() => {
    pathFieldRef.value?.focus?.()
  })
}

function submitPathEdit() {
  const target = pathInput.value.trim() || "/"
  editingPath.value = false
  loadDir(target)
}

function cancelPathEdit() {
  if (!editingPath.value) return
  pathInput.value = currentPath.value || pathInput.value || "/"
  editingPath.value = false
}

function handleResult(action: string, data: any) {
  switch (action) {
    case "list":
      if (data.path !== currentPath.value) searchQuery.value = ""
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

async function downloadEntry(item: any) {
  if (!props.online) {
    message.showWarning(null, t('node.control.fileManager.messages.offline'))
    return
  }
  if (item.type !== "file" || downloadingPath.value === item.path) return
  downloadingPath.value = item.path
  try {
    const res = await executeNodeFileActionApi(props.node_uuid, 'read', { path: item.path })
    const payload = (res?.data && typeof res.data === 'object' ? res.data : {}) as Record<string, any>
    if (payload.ok === false) {
      message.showError(null, getApiMessage(payload, 'node.control.fileManager.messages.operationFailed'))
      return
    }
    const data = (payload.data && typeof payload.data === 'object' ? payload.data : payload) as Record<string, any>
    let blob: Blob
    if (data.binary) {
      if (data.encoding === 'base64' && typeof data.content === 'string' && data.content.length > 0) {
        const binaryString = atob(data.content)
        const bytes = new Uint8Array(binaryString.length)
        for (let i = 0; i < binaryString.length; i += 1) {
          bytes[i] = binaryString.charCodeAt(i)
        }
        blob = new Blob([bytes], { type: 'application/octet-stream' })
      } else {
        message.showWarning(null, t('node.control.fileManager.messages.binaryDownloadUnsupported'))
        return
      }
    } else {
      blob = new Blob([String(data.content ?? '')], { type: 'text/plain;charset=utf-8' })
    }
    const fileName = String(data.name || item.name || 'download')
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  } catch (err: unknown) {
    const errData = (err as { response?: { data?: Record<string, unknown> } })?.response?.data
    message.showError(null, getApiMessage(errData || { message: err instanceof Error ? err.message : '' }, 'node.control.fileManager.messages.operationFailed'))
  } finally {
    if (downloadingPath.value === item.path) downloadingPath.value = ""
  }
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
    <div class="file-manager__panel">
      <div class="file-toolbar">
        <div class="file-toolbar__path">
          <v-text-field
            v-if="editingPath"
            ref="pathFieldRef"
            v-model="pathInput"
            :aria-label="$t('node.control.fileManager.fields.path')"
            prepend-inner-icon="mdi-folder-search-outline"
            hide-details
            density="compact"
            variant="outlined"
            data-test="file-manager-path-input"
            @keyup.enter="submitPathEdit"
            @keydown.esc.stop.prevent="cancelPathEdit"
            @blur="cancelPathEdit"
          />
          <div
            v-else
            class="file-breadcrumb-bar"
            role="navigation"
            :aria-label="$t('node.control.fileManager.fields.path')"
            data-test="file-manager-breadcrumb"
            @click="startEditingPath"
          >
            <div class="file-breadcrumb-bar__icon">
              <v-icon icon="mdi-folder-open-outline" size="18" />
            </div>
            <div class="file-breadcrumb-bar__segments">
              <template v-for="(seg, idx) in breadcrumbs" :key="seg.path">
                <v-icon v-if="idx > 0" icon="mdi-chevron-right" size="14" class="file-breadcrumb-bar__sep" />
                <button
                  type="button"
                  class="file-breadcrumb-bar__segment"
                  :class="{ 'file-breadcrumb-bar__segment--current': idx === breadcrumbs.length - 1 }"
                  :title="seg.path"
                  @click.stop="loadDir(seg.path)"
                >
                  {{ seg.label }}
                </button>
              </template>
            </div>
            <v-tooltip :text="$t('node.control.fileManager.actions.editPath')">
              <template #activator="{ props: tipProps }">
                <v-btn
                  v-bind="tipProps"
                  icon="mdi-pencil-outline"
                  size="x-small"
                  variant="text"
                  :aria-label="$t('node.control.fileManager.actions.editPath')"
                  :title="$t('node.control.fileManager.actions.editPath')"
                  @click.stop="startEditingPath"
                />
              </template>
            </v-tooltip>
          </div>
        </div>
        <div class="file-toolbar__controls">
          <v-text-field
            v-model="searchQuery"
            :placeholder="$t('node.control.fileManager.searchPlaceholder')"
            :aria-label="$t('node.control.fileManager.searchPlaceholder')"
            prepend-inner-icon="mdi-magnify"
            hide-details
            clearable
            density="compact"
            variant="outlined"
            class="file-toolbar__search"
            data-test="file-manager-search"
          />
          <div class="file-manager__summary">
            <v-chip size="small" variant="tonal" prepend-icon="mdi-folder-outline">
              {{ $t('node.control.fileManager.summary.dirs', {count: folderCount}) }}
            </v-chip>
            <v-chip size="small" variant="tonal" prepend-icon="mdi-file-outline">
              {{ $t('node.control.fileManager.summary.files', {count: fileCount}) }}
            </v-chip>
          </div>
          <div class="file-toolbar__buttons">
            <v-tooltip :text="$t('node.control.fileManager.actions.parent')">
              <template #activator="{ props: tipProps }">
                <v-btn v-bind="tipProps" icon="mdi-arrow-up" variant="text" :aria-label="$t('node.control.fileManager.actions.parent')" :title="$t('node.control.fileManager.actions.parent')" :disabled="!parentPath" @click="goParent"/>
              </template>
            </v-tooltip>
            <v-tooltip :text="$t('node.control.fileManager.actions.refresh')">
              <template #activator="{ props: tipProps }">
                <v-btn v-bind="tipProps" icon="mdi-refresh" variant="text" :aria-label="$t('node.control.fileManager.actions.refresh')" :title="$t('node.control.fileManager.actions.refresh')" @click="loadDir(currentPath || pathInput)"/>
              </template>
            </v-tooltip>
            <v-tooltip :text="$t('node.control.fileManager.actions.newDir')">
              <template #activator="{ props: tipProps }">
                <v-btn v-bind="tipProps" icon="mdi-folder-plus" color="primary" variant="text" :aria-label="$t('node.control.fileManager.actions.newDir')" :title="$t('node.control.fileManager.actions.newDir')" @click="mkdirDialog = true"/>
              </template>
            </v-tooltip>
            <v-tooltip :text="$t('node.control.fileManager.actions.showHidden')">
              <template #activator="{ props: tipProps }">
                <v-btn
                  v-bind="tipProps"
                  :icon="showHidden ? 'mdi-eye-outline' : 'mdi-eye-off-outline'"
                  :color="showHidden ? 'primary' : undefined"
                  :variant="showHidden ? 'tonal' : 'text'"
                  :aria-label="$t('node.control.fileManager.actions.showHidden')"
                  :title="$t('node.control.fileManager.actions.showHidden')"
                  @click="showHidden = !showHidden"
                />
              </template>
            </v-tooltip>
            <v-tooltip :text="$t('common.actions.upload')">
              <template #activator="{ props: tipProps }">
                <v-btn
                  v-bind="tipProps"
                  :icon="showUploadPanel ? 'mdi-upload-off-outline' : 'mdi-upload-outline'"
                  :color="showUploadPanel ? 'primary' : undefined"
                  :variant="showUploadPanel ? 'tonal' : 'text'"
                  :aria-label="$t('common.actions.upload')"
                  :title="$t('common.actions.upload')"
                  @click="showUploadPanel = !showUploadPanel"
                />
              </template>
            </v-tooltip>
          </div>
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
        <node-panel-state
          v-if="!loading && entries.length === 0"
          kind="empty"
          :illustration="searchQuery.trim() ? 'no-search-results' : 'no-files'"
          :title="$t('node.control.fileManager.empty.title')"
          :description="$t('node.control.fileManager.empty.text')"
        />
        <v-data-table
          v-else
          :headers="headers"
          :items="filteredEntries"
          :loading="loading"
          item-value="path"
          hover
          density="comfortable"
          class="file-table"
        >
          <template v-slot:no-data>
            <node-panel-state
              kind="empty"
              :illustration="searchQuery.trim() ? 'no-search-results' : 'no-files'"
              compact
              :title="searchQuery.trim() ? $t('node.control.fileManager.empty.noMatchTitle') : $t('node.control.fileManager.empty.title')"
              :description="searchQuery.trim() ? $t('node.control.fileManager.empty.noMatchText') : $t('node.control.fileManager.empty.text')"
            />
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
            <span v-if="item.type === 'file'" class="file-meta-numeric">{{ format.formatBytes(item.size || 0) }}</span>
            <span v-else class="file-meta-numeric">-</span>
          </template>
          <template v-slot:item.mode="{ item }">
            <span class="file-meta-numeric">{{ item.mode || '-' }}</span>
          </template>
          <template v-slot:item.mtime="{ item }">
            <span class="file-meta-numeric">{{ formatMtime(item.mtime) }}</span>
          </template>
          <template v-slot:item.actions="{ item }">
            <div class="file-actions">
              <v-tooltip :text="$t('common.actions.edit')">
                <template #activator="{ props: tipProps }">
                  <v-btn
                    v-bind="tipProps"
                    icon="mdi-pencil"
                    size="x-small"
                    variant="text"
                    :aria-label="$t('common.actions.edit')"
                    :title="$t('common.actions.edit')"
                    :disabled="item.type !== 'file'"
                    @click="openEntry(item)"
                  />
                </template>
              </v-tooltip>
              <v-tooltip :text="$t('common.actions.download')">
                <template #activator="{ props: tipProps }">
                  <v-btn
                    v-bind="tipProps"
                    icon="mdi-download"
                    size="x-small"
                    variant="text"
                    :aria-label="$t('common.actions.download')"
                    :title="$t('common.actions.download')"
                    :loading="downloadingPath === item.path"
                    :disabled="item.type !== 'file'"
                    @click="downloadEntry(item)"
                  />
                </template>
              </v-tooltip>
              <v-menu location="bottom end">
                <template #activator="{ props: menuProps }">
                  <v-btn
                    v-bind="menuProps"
                    icon="mdi-dots-horizontal"
                    size="x-small"
                    variant="text"
                    :aria-label="$t('common.actions.more')"
                    :title="$t('common.actions.more')"
                  />
                </template>
                <v-list density="compact">
                  <v-list-item prepend-icon="mdi-form-textbox-password" @click="openChmod(item)">
                    <v-list-item-title>{{ $t('node.control.fileManager.dialogs.chmod') }}</v-list-item-title>
                  </v-list-item>
                  <v-list-item prepend-icon="mdi-rename-box" @click="openRename(item)">
                    <v-list-item-title>{{ $t('node.control.fileManager.dialogs.rename') }}</v-list-item-title>
                  </v-list-item>
                  <v-divider />
                  <v-list-item prepend-icon="mdi-delete" base-color="error" @click="deleteEntry(item)">
                    <v-list-item-title>{{ $t('common.actions.delete') }}</v-list-item-title>
                  </v-list-item>
                </v-list>
              </v-menu>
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

.file-manager__panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 0;
}

.file-toolbar {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.file-toolbar__path {
  min-width: 0;
}

.file-breadcrumb-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 4px 8px;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.16);
  cursor: text;
}

.file-breadcrumb-bar:hover {
  border-color: rgba(var(--v-theme-primary), 0.5);
}

.file-breadcrumb-bar__icon {
  display: grid;
  flex: 0 0 28px;
  width: 28px;
  height: 28px;
  place-items: center;
  border-radius: 6px;
  background: rgba(var(--v-theme-primary), 0.1);
  color: rgb(var(--v-theme-primary));
}

.file-breadcrumb-bar__segments {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  flex-wrap: nowrap;
  gap: 2px;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: thin;
}

.file-breadcrumb-bar__sep {
  flex: 0 0 auto;
  opacity: 0.5;
}

.file-breadcrumb-bar__segment {
  flex: 0 0 auto;
  padding: 2px 6px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 13px;
  line-height: 1.4;
  cursor: pointer;
}

.file-breadcrumb-bar__segment:hover {
  background: rgba(var(--v-theme-primary), 0.1);
  color: rgb(var(--v-theme-primary));
}

.file-breadcrumb-bar__segment--current {
  color: rgb(var(--v-theme-on-surface));
  font-weight: 700;
}

.file-toolbar__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.file-toolbar__search {
  flex: 1 1 200px;
  max-width: 280px;
}

.file-manager__summary {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: 6px;
  margin-inline-end: auto;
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
  width: 100%;
  overflow-x: auto;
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
  width: 100%;
  min-width: 0;
  max-width: 100%;
  text-align: left;
  white-space: nowrap;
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
  display: block;
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.file-meta-numeric {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.file-actions {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
  white-space: nowrap;
}

.file-table {
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
}

.file-table :deep(.v-table__wrapper) {
  overflow-x: auto;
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
  white-space: nowrap;
}

.file-table :deep(th:first-child),
.file-table :deep(td:first-child) {
  min-width: 220px;
  max-width: 440px;
}

@media screen and (max-width: 1024px) {
  .file-toolbar__search {
    max-width: none;
  }

  .file-toolbar__buttons {
    justify-content: flex-start;
    overflow-x: auto;
  }

  .file-table :deep(th:nth-child(4)),
  .file-table :deep(td:nth-child(4)),
  .file-table :deep(th:nth-child(5)),
  .file-table :deep(td:nth-child(5)) {
    display: none;
  }
}

@media screen and (max-width: 640px) {
  .file-table :deep(th:first-child),
  .file-table :deep(td:first-child) {
    min-width: 160px;
    max-width: 260px;
  }

  .file-table :deep(th:nth-child(2)),
  .file-table :deep(td:nth-child(2)) {
    display: none;
  }
}
</style>
