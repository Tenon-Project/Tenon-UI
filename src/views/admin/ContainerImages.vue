<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import containerImagesApi from "@/shared/api/container_images"
import CodeEditor from '@/components/editor/CodeEditor.vue'
import { detectLanguageFromPath } from '@/shared/editor/languages'
import { createContainerImageTaskStreamClient } from "@/shared/realtime/containerImageTaskStream"
import fileUtils from "@/scripts/utils/fileUtils"
import format from "@/scripts/utils/format"
import { formatBinaryBytes } from '@/shared/format/binaryBytes'
import { displayBrowserDateTime } from "@/shared/time/datetime"
import message from "@/scripts/utils/message"
import { getApiErrorMessage, showRequestError } from "@/scripts/utils/apiError"
import { debounce } from "@/scripts/utils/debounce"
import { createDirectoryTar } from "@/shared/container-images/tar"
import {
  buildPullCredentialCommands,
  buildStsCredentialText,
  localizedDescription as formatLocalizedDescription,
  sourceColor,
  statusColor,
  taskErrorText as formatTaskErrorText,
  taskProgressText as formatTaskProgressText,
  taskStatusColor,
} from "@/shared/container-images/formatters"
import type {
  ApiResponse,
  BuildContext,
  BuildContextFile,
  BuildContextVersion,
  BuildContextVersionUploadPrepare,
  BuildTargetGroup,
  BuildTargetNode,
  BuildTaskPayload,
  ContainerImage,
  ContainerImageId,
  ContainerImageTask,
  PageResult,
  PullSession,
  PushSession,
  RegistryAccount,
  StsCredentialPayload,
} from "@/shared/container-images/types"
import { registryAccountList } from "@/shared/container-images/types"
import ContainerImageCreateDialog, {
  type ContainerImageCreateForm,
} from "@/components/containerImages/ContainerImageCreateDialog.vue"

const displayDateTime = (value: string | null | undefined) => displayBrowserDateTime(value, value || '-')
import ContainerImagePullDialog, {
  type ContainerImagePullForm,
  type ContainerImagePullTask,
} from "@/components/containerImages/ContainerImagePullDialog.vue"
import ContainerImagePushDialog from "@/components/containerImages/ContainerImagePushDialog.vue"
import RegistryAccountDialog, {
  type RegistryAccountForm,
} from "@/components/containerImages/RegistryAccountDialog.vue"

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

type ImageForm = ContainerImageCreateForm

type PullForm = ContainerImagePullForm


function responseData<T>(response: ApiResponse<T>): T | undefined {
  return response.data
}

interface ImageEditForm {
  name: string
  repository: string
  tag: string
  architecture: string
  digest: string
  description: string
  source_type: string
  source_reference: string
  status: string
}

interface BuildForm {
  context_url: string
  build_context_id: ContainerImageId | ''
  build_context_version_id: ContainerImageId | ''
  dockerfile: string
  target_repository: string
  target_tag: string
  architecture: string
  runner: string
  node_uuid: string
  group_id: number | null
}

interface BuildContextForm {
  name: string
  description: string
  default_branch: string
  default_dockerfile: string
}

interface BuildContextUploadForm {
  version: string
  branch: string
  dockerfile: string
  commit_message: string
}

interface BuildContextEditorForm {
  version: string
  branch: string
  dockerfile: string
  dockerfile_content: string
  commit_message: string
}

interface ArtifactForm {
  artifact_type: string
  file: File | File[] | null
  media_type: string
}

type SelectOption = { title?: string; titleKey?: string; value: string }

const ARCH_OPTIONS: SelectOption[] = [
  { title: 'X86_64', value: 'x86_64' },
  { title: 'LoongArch64', value: 'loongarch64' },
  { titleKey: 'containerImages.architecture.multi', value: 'multi' },
  { titleKey: 'containerImages.architecture.other', value: 'other' },
]

const STATUS_TEXT: Record<string, string> = {
  draft: 'containerImages.status.draft',
  ready: 'containerImages.status.ready',
  disabled: 'containerImages.status.disabled',
}

const SOURCE_TEXT: Record<string, string> = {
  manual: 'containerImages.source.manual',
  public_pull: 'containerImages.source.publicPull',
  docker_push: 'containerImages.source.dockerPush',
  docker_build: 'containerImages.source.dockerBuild',
}

const IMPORT_STATUS_TEXT: Record<string, string> = {
  pending: 'containerImages.importStatus.pending',
  running: 'containerImages.importStatus.running',
  success: 'containerImages.importStatus.success',
  failed: 'containerImages.importStatus.failed',
}
const BUILD_STATUS_TEXT: Record<string, string> = {
  pending: 'containerImages.buildStatus.pending',
  running: 'containerImages.buildStatus.running',
  success: 'containerImages.buildStatus.success',
  failed: 'containerImages.buildStatus.failed',
  canceled: 'containerImages.buildStatus.canceled',
}
const statusText = STATUS_TEXT
const sourceText = SOURCE_TEXT
const importStatusText = IMPORT_STATUS_TEXT
const buildStatusText = BUILD_STATUS_TEXT

const ARTIFACT_TYPES: SelectOption[] = [
  { titleKey: 'containerImages.artifacts.archive', value: 'archive' },
  { titleKey: 'containerImages.artifacts.manifest', value: 'manifest' },
  { titleKey: 'containerImages.artifacts.config', value: 'config' },
  { titleKey: 'containerImages.artifacts.layer', value: 'layer' },
  { titleKey: 'containerImages.artifacts.other', value: 'other' },
]

const loading = ref<boolean>(false)
const uploading = ref<boolean>(false)
const importLoading = ref<boolean>(false)
const importTasksLoading = ref<boolean>(false)
const retryingTaskId = ref<ContainerImageId | ''>('')
const scanningImageId = ref<string | number>('')
const buildLoading = ref<boolean>(false)
const buildContextLoading = ref<boolean>(false)
const buildContextCreating = ref<boolean>(false)
const buildContextUploadLoading = ref<boolean>(false)
const buildContextEditorLoading = ref<boolean>(false)
const retryingBuildTaskId = ref<ContainerImageId | ''>('')
const cancelingBuildTaskId = ref<ContainerImageId | ''>('')
const buildNodeLoading = ref<boolean>(false)
const buildGroupLoading = ref<boolean>(false)
const pushSessionLoading = ref<boolean>(false)
const createLoading = ref<boolean>(false)
const pullCredentialLoadingId = ref<string | number>('')
const stsCredentialLoadingId = ref<string | number>('')
const immutableLoadingId = ref<string | number>('')
const currentPage = ref<number>(1)
const maxPage = ref<number>(1)
const search = ref<string>('')
const statusFilter = ref<string>('')
const architectureFilter = ref<string>('')
const sourceFilter = ref<string>('')
const images = ref<ContainerImage[]>([])
const importTasks = ref<ContainerImagePullTask[]>([])
const createDialog = ref<boolean>(false)
const createErrorMessage = ref<string>('')
const detailDialog = ref<boolean>(false)
const pullDialog = ref<boolean>(false)
const pushDialog = ref<boolean>(false)
const buildDialog = ref<boolean>(false)
const selectedImage = ref<ContainerImage | null>(null)
const selectedImageDetail = ref<ContainerImage | null>(null)
const detailLoading = ref(false)
const detailPlatform = ref('')
const detailError = ref('')
let detailGeneration = 0
const detailImage = computed(() => selectedImageDetail.value || selectedImage.value)
const detailLayers = computed(() => selectedImageDetail.value?.layer_info)
const detailPlatformItems = computed(() => (detailLayers.value?.platforms || []).map(platform => ({
  title: [platform.os, platform.architecture, platform.variant].filter(Boolean).join('/'),
  value: platform.digest,
})))
const pushSession = ref<PushSession | null>(null)
const revokingPushSessionId = ref<string | number>('')
const pushTarget = ref<{ repository?: string, tag?: string }>({})
let pushGeneration = 0
let pushPollTimer: ReturnType<typeof setTimeout> | null = null
const imageEditLoading = ref<boolean>(false)
const imageEditForm = ref<ImageEditForm>({
  name: '',
  repository: '',
  tag: 'latest',
  architecture: 'x86_64',
  digest: '',
  description: '',
  source_type: 'manual',
  source_reference: '',
  status: 'draft',
})
const taskDetailDialog = ref<boolean>(false)
const taskDetailLoading = ref<boolean>(false)
const taskDetailType = ref<'import' | 'build'>('import')
const taskDetail = ref<ContainerImageTask | null>(null)
const imageForm = ref<ImageForm>({
  name: '', repository: '', tag: 'latest', architecture: 'x86_64', digest: '', description: '',
})
const pullForm = ref<PullForm>({
  source_reference: '', target_repository: '', target_tag: '', architecture: 'multi', registry_account_id: null,
})
const buildForm = ref<BuildForm>({
  context_url: '', build_context_id: '', build_context_version_id: '', dockerfile: 'Dockerfile', target_repository: '', target_tag: 'latest',
  architecture: 'multi', runner: '', node_uuid: '', group_id: null,
})
const pullErrors = ref({
  source_reference: [] as string[],
})
const pullErrorMessage = ref<string>('')
const pushErrorMessage = ref<string>('')
const buildErrors = ref({
  build_context_version_id: [] as string[],
  target_repository: [] as string[],
})
const artifactForm = ref<ArtifactForm>({
  artifact_type: 'archive', file: null, media_type: 'application/vnd.oci.image.layer.v1.tar+gzip',
})
const artifactErrors = ref({
  file: [] as string[],
})
const uploadProgress = ref<number>(0)
const buildTasks = ref<ContainerImageTask[]>([])
const buildNodeItems = ref<Array<{ title: string, subtitle?: string, value: string }>>([])
const buildGroupItems = ref<Array<{ title: string, subtitle?: string, value: number }>>([])
const buildContexts = ref<BuildContext[]>([])
const buildContextVersions = ref<BuildContextVersion[]>([])
const selectedBuildContext = ref<BuildContext | null>(null)
const selectedBuildContextVersion = ref<BuildContextVersion | null>(null)
const buildContextTab = ref<string>('build')
const buildContextForm = ref<BuildContextForm>({
  name: '', description: '', default_branch: 'main', default_dockerfile: 'Dockerfile',
})
const selectedBuildContextForm = ref<BuildContextForm>({
  name: '', description: '', default_branch: 'main', default_dockerfile: 'Dockerfile',
})
const buildContextUpdating = ref<boolean>(false)
const buildContextUploadForm = ref<BuildContextUploadForm>({
  version: '', branch: 'main', dockerfile: 'Dockerfile', commit_message: '',
})
const buildContextEditorForm = ref<BuildContextEditorForm>({
  version: '', branch: 'main', dockerfile: 'Dockerfile',
  dockerfile_content: 'FROM ubuntu:22.04\n\nWORKDIR /workspace\n',
  commit_message: '',
})
const buildContextFiles = ref<BuildContextFile[]>([])
const selectedBuildContextFile = ref<string>('')
const buildContextFileContent = ref<string>('')
const buildContextFileVersion = ref<string>('')
const buildContextFileCommitMessage = ref<string>('')
const buildContextFileLoading = ref<boolean>(false)
const buildContextFileCommitLoading = ref<boolean>(false)
const buildContextFileDeleteLoading = ref<boolean>(false)
/** 构建上下文文件内容编辑器的语言，按当前文件名推断。 */
const buildContextFileLanguage = computed(() => detectLanguageFromPath(selectedBuildContextFile.value))
const directoryInput = ref<HTMLInputElement | null>(null)
let containerImageTaskStreamClient: ReturnType<typeof createContainerImageTaskStreamClient> | null = null
let taskRefreshTimer: ReturnType<typeof setTimeout> | null = null
const buildContextRefreshTimers = new Set<ReturnType<typeof setTimeout>>()

const mainTab = ref<string>('images')
const registryAccounts = ref<RegistryAccount[]>([])
const registryAccountsLoading = ref<boolean>(false)
const registryAccountDialog = ref<boolean>(false)
const editingRegistryAccount = ref<RegistryAccount | null>(null)
const deletingRegistryAccountId = ref<number | null>(null)
const verifyingRegistryAccountId = ref<number | null>(null)

const translatedArchOptions = computed(() =>
  ARCH_OPTIONS.map((item) => ({ ...item, title: item.titleKey ? t(item.titleKey) : item.title || item.value }))
)
const translatedArtifactTypes = computed(() =>
  ARTIFACT_TYPES.map((item) => ({ ...item, title: item.titleKey ? t(item.titleKey) : item.title || item.value }))
)
const statusFilterItems = computed(() => [
  { title: t('containerImages.filters.allStatuses'), value: '' },
  { title: t('containerImages.status.draft'), value: 'draft' },
  { title: t('containerImages.status.ready'), value: 'ready' },
  { title: t('containerImages.status.disabled'), value: 'disabled' },
])
const sourceFilterItems = computed(() => [
  { title: t('containerImages.filters.allSources'), value: '' },
  { title: t('containerImages.source.manual'), value: 'manual' },
  { title: t('containerImages.source.publicPull'), value: 'public_pull' },
  { title: t('containerImages.source.dockerPush'), value: 'docker_push' },
  { title: t('containerImages.source.dockerBuild'), value: 'docker_build' },
])
const architectureFilterItems = computed(() => [
  { title: t('containerImages.filters.allArchitectures'), value: '' },
  ...translatedArchOptions.value,
])
const pullArchitectureItems = computed(() => [
  { title: t('containerImages.architecture.auto'), value: 'multi' },
  ...translatedArchOptions.value.filter(item => item.value !== 'multi'),
])
const buildRunnerItems = computed(() => [
  { title: t('containerImages.runners.system'), value: '' },
  { title: t('containerImages.runners.panel'), value: 'panel' },
  { title: t('containerImages.runners.node'), value: 'node' },
  { title: t('containerImages.runners.cluster'), value: 'cluster' },
])

function loadImages(page = currentPage.value) {
  loading.value = true
  containerImagesApi.listImages({
    page, pageSize: 20, search: search.value, status: statusFilter.value,
    architecture: architectureFilter.value, source_type: sourceFilter.value,
  }).then((res: ApiResponse<PageResult<ContainerImage>>) => {
    const data = responseData(res) || {}
    images.value = Array.isArray(data.list) ? data.list : []
    currentPage.value = Number(data.currentPage ?? 1)
    maxPage.value = Number(data.maxPage ?? 1)
  }).finally(() => { loading.value = false })
}

function loadImportTasks() {
  importTasksLoading.value = true
  containerImagesApi.listImportTasks({ page: 1, pageSize: 5 }).then((res: ApiResponse<PageResult<ContainerImagePullTask>>) => {
    const data = responseData(res) || {}
    importTasks.value = Array.isArray(data.list) ? data.list : []
  }).catch((err: unknown) => {
    pullErrorMessage.value = getApiErrorMessage(err, t('common.feedback.operationFailed'))
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }).finally(() => { importTasksLoading.value = false })
}

function loadBuildTasks() {
  containerImagesApi.listBuildTasks({ page: 1, pageSize: 5, summary: true }).then((res: ApiResponse<PageResult<ContainerImageTask>>) => {
    const data = responseData(res) || {}
    buildTasks.value = Array.isArray(data.list) ? data.list : []
  })
}

function refreshTaskListsFromStream() {
  if (taskRefreshTimer) {
    clearTimeout(taskRefreshTimer)
  }
  taskRefreshTimer = setTimeout(() => {
    taskRefreshTimer = null
    loadImportTasks()
    loadBuildTasks()
    loadImages(1)
  }, 250)
}

function scheduleBuildContextRefresh(callback: () => void) {
  const timer = setTimeout(() => {
    buildContextRefreshTimers.delete(timer)
    callback()
  }, 2000)
  buildContextRefreshTimers.add(timer)
}

function buildContextTitle(context: BuildContext | null | undefined) {
  if (!context) return ''
  const commit = context.head_commit ? ` · ${String(context.head_commit).slice(0, 12)}` : ''
  return `${context.name}${commit}`
}

function buildVersionTitle(version: BuildContextVersion | null | undefined) {
  if (!version) return ''
  const commit = version.commit_sha ? ` · ${String(version.commit_sha).slice(0, 12)}` : ''
  return `${version.version}${commit}`
}

function syncSelectedBuildContextForm(context: BuildContext | null | undefined) {
  selectedBuildContextForm.value = {
    name: context?.name || '',
    description: context?.description || '',
    default_branch: context?.default_branch || 'main',
    default_dockerfile: context?.default_dockerfile || 'Dockerfile',
  }
}

const buildContextItems = computed(() => buildContexts.value.map((context) => ({
  title: buildContextTitle(context),
  subtitle: context.description || `${context.default_branch || 'main'} / ${context.default_dockerfile || 'Dockerfile'}`,
  value: context.id,
})))

const buildContextVersionItems = computed(() => buildContextVersions.value.map((version) => ({
  title: buildVersionTitle(version),
  subtitle: `${version.branch || 'main'} / ${version.dockerfile || 'Dockerfile'} / ${version.status}`,
  value: version.id,
})))

function loadBuildContexts(search = '') {
  buildContextLoading.value = true
  return containerImagesApi.listBuildContexts({ search, page: 1, pageSize: 50, summary: true })
    .then((res: ApiResponse<PageResult<BuildContext>>) => {
      buildContexts.value = Array.isArray(res.data?.list) ? res.data.list : []
      if (!buildForm.value.build_context_id && buildContexts.value.length) {
        selectBuildContext(buildContexts.value[0].id)
      }
    })
    .finally(() => { buildContextLoading.value = false })
}

function loadBuildContextVersions(contextId: ContainerImageId | '' = buildForm.value.build_context_id, status = 'ready') {
  if (!contextId) {
    buildContextVersions.value = []
    selectedBuildContextVersion.value = null
    return Promise.resolve()
  }
  return containerImagesApi.listBuildContextVersions(contextId, { page: 1, pageSize: 50, status, summary: true })
    .then((res: ApiResponse<PageResult<BuildContextVersion>>) => {
      buildContextVersions.value = Array.isArray(res.data?.list) ? res.data.list : []
      if (!buildContextVersions.value.some((item) => item.id === buildForm.value.build_context_version_id)) {
        const first = buildContextVersions.value[0]
        buildForm.value.build_context_version_id = first?.id || ''
        selectedBuildContextVersion.value = first || null
        if (first) buildForm.value.dockerfile = first.dockerfile || selectedBuildContext.value?.default_dockerfile || 'Dockerfile'
        if (first) loadBuildContextVersionDetail(first.id)
      }
    })
}

function selectBuildContext(contextId: ContainerImageId | '') {
  if (contextId && selectedBuildContext.value?.id === contextId) return
  buildForm.value.build_context_id = contextId || ''
  selectedBuildContext.value = buildContexts.value.find((item) => item.id === contextId) || null
  buildContextVersions.value = []
  buildForm.value.build_context_version_id = ''
  selectedBuildContextVersion.value = null
  syncSelectedBuildContextForm(selectedBuildContext.value)
  if (selectedBuildContext.value) {
    buildForm.value.dockerfile = selectedBuildContext.value.default_dockerfile || 'Dockerfile'
    buildContextUploadForm.value.branch = selectedBuildContext.value.default_branch || 'main'
    buildContextUploadForm.value.dockerfile = selectedBuildContext.value.default_dockerfile || 'Dockerfile'
    buildContextEditorForm.value.branch = selectedBuildContext.value.default_branch || 'main'
    buildContextEditorForm.value.dockerfile = selectedBuildContext.value.default_dockerfile || 'Dockerfile'
    loadBuildContextVersions(contextId)
    loadBuildContextFiles()
  }
}

function selectBuildContextVersion(versionId: ContainerImageId | '') {
  if (versionId && selectedBuildContextVersion.value?.id === versionId) return
  buildForm.value.build_context_version_id = versionId || ''
  selectedBuildContextVersion.value = buildContextVersions.value.find((item) => item.id === versionId) || null
  if (selectedBuildContextVersion.value) {
    buildForm.value.dockerfile = selectedBuildContextVersion.value.dockerfile || selectedBuildContext.value?.default_dockerfile || 'Dockerfile'
    buildErrors.value.build_context_version_id = []
    loadBuildContextVersionDetail(versionId)
  }
}

function loadBuildContextVersionDetail(versionId: ContainerImageId | '' = buildForm.value.build_context_version_id) {
  const context = selectedBuildContext.value
  if (!context?.id || !versionId) return Promise.resolve()
  return containerImagesApi.getBuildContextVersion(context.id, versionId, { include_url: true })
    .then((res: ApiResponse<BuildContextVersion>) => {
      if (res.data) {
        selectedBuildContextVersion.value = res.data
        buildForm.value.dockerfile = res.data.dockerfile || context.default_dockerfile || 'Dockerfile'
      }
    })
}

function createBuildContext() {
  if (!buildContextForm.value.name) return
  buildContextCreating.value = true
  containerImagesApi.createBuildContext(buildContextForm.value).then((res: ApiResponse<BuildContext>) => {
    message.showSuccess(null, t('containerImages.messages.buildContextCreated'))
    const context = res.data
    buildContextForm.value = { name: '', description: '', default_branch: 'main', default_dockerfile: 'Dockerfile' }
    buildContextTab.value = 'contexts'
    if (context) loadBuildContexts().then(() => selectBuildContext(context.id))
  }).finally(() => { buildContextCreating.value = false })
}

function updateSelectedBuildContext() {
  if (!selectedBuildContext.value?.id) return
  buildContextUpdating.value = true
  containerImagesApi.updateBuildContext(selectedBuildContext.value.id, selectedBuildContextForm.value).then((res: ApiResponse<BuildContext>) => {
    selectedBuildContext.value = res.data || selectedBuildContext.value
    syncSelectedBuildContextForm(selectedBuildContext.value)
    message.showSuccess(null, t('containerImages.messages.buildContextUpdated'))
    loadBuildContexts()
  }).catch((err: unknown) => {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }).finally(() => { buildContextUpdating.value = false })
}

function deleteSelectedBuildContext() {
  if (!selectedBuildContext.value) return
  if (!window.confirm(t('containerImages.messages.deleteBuildContextConfirm', { name: selectedBuildContext.value.name }))) return
  containerImagesApi.deleteBuildContext(selectedBuildContext.value.id).then(() => {
    message.showSuccess(null, t('containerImages.messages.buildContextDeleted'))
    selectedBuildContext.value = null
    selectedBuildContextVersion.value = null
    buildForm.value.build_context_id = ''
    buildForm.value.build_context_version_id = ''
    buildContextVersions.value = []
    buildContextFiles.value = []
    loadBuildContexts()
  })
}

function loadBuildContextFiles() {
  if (!selectedBuildContext.value) {
    buildContextFiles.value = []
    return Promise.resolve()
  }
  buildContextFileLoading.value = true
  return containerImagesApi.listBuildContextFiles(selectedBuildContext.value.id, {
    ref: selectedBuildContext.value.default_branch || 'main',
  }).then((res: ApiResponse<{ files?: BuildContextFile[] }>) => {
    buildContextFiles.value = res.data?.files || []
  }).finally(() => { buildContextFileLoading.value = false })
}

function loadBuildNodes(search = '') {
  buildNodeLoading.value = true
  containerImagesApi.listBuildTargetNodes({ search, page: 1, pageSize: 20 })
    .then((res: ApiResponse<BuildTargetNode[]>) => {
      const list = Array.isArray(res.data) ? res.data : []
      buildNodeItems.value = list.map((node) => ({
        title: node.label || node.name || node.value || node.uuid || '',
        subtitle: node.description || node.name || node.value || node.uuid,
        value: String(node.value || node.uuid || ''),
      }))
    })
    .finally(() => { buildNodeLoading.value = false })
}

function loadBuildGroups(search = '') {
  buildGroupLoading.value = true
  containerImagesApi.listBuildTargetGroups({ search, page: 1, pageSize: 20 })
    .then((res: ApiResponse<BuildTargetGroup[]>) => {
      const list = Array.isArray(res.data) ? res.data : []
      buildGroupItems.value = list.map<{ title: string, subtitle?: string, value: number }>((group) => {
        const id = Number(group.value || group.id)
        return {
          title: group.label || group.name || `#${id}`,
          subtitle: group.description || group.name || `#${id}`,
          value: id,
        }
      }).filter((item) => Number.isFinite(item.value))
    })
    .finally(() => { buildGroupLoading.value = false })
}

const debouncedLoadBuildNodes = debounce((value: string) => { loadBuildNodes(value || '') }, 300)
const debouncedLoadBuildGroups = debounce((value: string) => { loadBuildGroups(value || '') }, 300)
const debouncedLoadBuildContexts = debounce((value: string) => { loadBuildContexts(value || '') }, 300)

function openDirectoryPicker() {
  directoryInput.value?.click()
}

async function uploadBuildContextDirectory(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files || [])
  input.value = ''
  if (!selectedBuildContext.value || !files.length) return
  const contextId = selectedBuildContext.value.id
  buildContextUploadLoading.value = true
  try {
    const tarBlob = await createDirectoryTar(files, t('containerImages.messages.pathTooLong'))
    const prepare = await containerImagesApi.prepareBuildContextDirectoryUpload(contextId, {
      version: buildContextUploadForm.value.version,
      branch: buildContextUploadForm.value.branch || selectedBuildContext.value.default_branch,
      dockerfile: buildContextUploadForm.value.dockerfile || selectedBuildContext.value.default_dockerfile,
      commit_message: buildContextUploadForm.value.commit_message,
    }) as ApiResponse<BuildContextVersionUploadPrepare>
    if (!prepare.data) throw new Error(t('common.feedback.operationFailed'))
    await putBlobToS3(tarBlob, prepare.data.upload_url)
    await containerImagesApi.commitBuildContextDirectoryUpload(contextId, {
      version_id: prepare.data.version.id,
    })
    message.showSuccess(null, t('containerImages.messages.buildContextUploadSubmitted'))
    buildContextUploadForm.value.version = ''
    buildContextUploadForm.value.commit_message = ''
    loadBuildContextVersions(contextId, '')
    scheduleBuildContextRefresh(() => { loadBuildContexts(); loadBuildContextVersions(contextId, '') })
  } catch (e) {
    console.error(e)
    message.showError(null, t('containerImages.messages.buildContextUploadFailed'))
  } finally {
    buildContextUploadLoading.value = false
  }
}

function commitBuildContextEditor() {
  if (!selectedBuildContext.value) return
  const contextId = selectedBuildContext.value.id
  buildContextEditorLoading.value = true
  containerImagesApi.commitBuildContextFiles(contextId, {
    version: buildContextEditorForm.value.version,
    branch: buildContextEditorForm.value.branch || selectedBuildContext.value.default_branch,
    dockerfile: buildContextEditorForm.value.dockerfile || selectedBuildContext.value.default_dockerfile,
    dockerfile_content: buildContextEditorForm.value.dockerfile_content,
    commit_message: buildContextEditorForm.value.commit_message,
  }).then(() => {
    message.showSuccess(null, t('containerImages.messages.buildContextEditorSubmitted'))
    buildContextEditorForm.value.version = ''
    buildContextEditorForm.value.commit_message = ''
    loadBuildContextVersions(contextId, '')
    scheduleBuildContextRefresh(() => { loadBuildContexts(); loadBuildContextVersions(contextId, '') })
  }).finally(() => { buildContextEditorLoading.value = false })
}

function readBuildContextFile(path: string) {
  if (!selectedBuildContext.value || !path) return
  selectedBuildContextFile.value = path
  buildContextFileLoading.value = true
  containerImagesApi.readBuildContextFile(selectedBuildContext.value.id, {
    ref: selectedBuildContext.value.default_branch || 'main',
    path,
  }).then((res: ApiResponse<{ content?: string }>) => {
    buildContextFileContent.value = res.data?.content || ''
  }).finally(() => { buildContextFileLoading.value = false })
}

function commitBuildContextFile() {
  if (!selectedBuildContext.value || !selectedBuildContextFile.value) return
  const contextId = selectedBuildContext.value.id
  buildContextFileCommitLoading.value = true
  containerImagesApi.commitBuildContextFiles(contextId, {
    version: buildContextFileVersion.value,
    branch: selectedBuildContext.value.default_branch || 'main',
    dockerfile: buildContextEditorForm.value.dockerfile || selectedBuildContext.value.default_dockerfile || 'Dockerfile',
    files: [{ path: selectedBuildContextFile.value, content: buildContextFileContent.value }],
    commit_message: buildContextFileCommitMessage.value || `Edit ${selectedBuildContextFile.value}`,
  }).then(() => {
    message.showSuccess(null, t('containerImages.messages.buildContextEditorSubmitted'))
    buildContextFileVersion.value = ''
    buildContextFileCommitMessage.value = ''
    loadBuildContextVersions(contextId, '')
    scheduleBuildContextRefresh(() => { loadBuildContexts(); loadBuildContextFiles(); loadBuildContextVersions(contextId, '') })
  }).finally(() => { buildContextFileCommitLoading.value = false })
}

function deleteBuildContextFile() {
  if (!selectedBuildContext.value || !selectedBuildContextFile.value) return
  const contextId = selectedBuildContext.value.id
  buildContextFileDeleteLoading.value = true
  containerImagesApi.commitBuildContextFiles(contextId, {
    version: buildContextFileVersion.value,
    branch: selectedBuildContext.value.default_branch || 'main',
    dockerfile: buildContextEditorForm.value.dockerfile || selectedBuildContext.value.default_dockerfile || 'Dockerfile',
    deletions: [selectedBuildContextFile.value],
    commit_message: buildContextFileCommitMessage.value || `Delete ${selectedBuildContextFile.value}`,
  }).then(() => {
    message.showSuccess(null, t('containerImages.messages.buildContextEditorSubmitted'))
    buildContextFileContent.value = ''
    buildContextFileVersion.value = ''
    buildContextFileCommitMessage.value = ''
    loadBuildContextVersions(contextId, '')
    scheduleBuildContextRefresh(() => { loadBuildContexts(); loadBuildContextFiles(); loadBuildContextVersions(contextId, '') })
  }).finally(() => { buildContextFileDeleteLoading.value = false })
}

function revokePushSession(session: PushSession) {
  if (!session?.id) return
  revokingPushSessionId.value = session.id
  containerImagesApi.revokePushSession(session.id).then(() => {
    if (pushSession.value?.id === session.id) {
      stopPushPolling()
      pushSession.value = { ...pushSession.value, status: 'revoked', password: undefined }
    }
    message.showSuccess(null, t('containerImages.messages.pushSessionRevoked'))
  }).catch((err: unknown) => {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }).finally(() => { revokingPushSessionId.value = '' })
}

function syncImageEditForm(image: ContainerImage | null | undefined) {
  imageEditForm.value = {
    name: image?.name || '',
    repository: image?.repository || '',
    tag: image?.tag || 'latest',
    architecture: image?.architecture || 'x86_64',
    digest: image?.digest || '',
    description: localizedDescription(image),
    source_type: image?.source_type || 'manual',
    source_reference: image?.source_reference || '',
    status: image?.status || 'draft',
  }
}

function resetImageForm() {
  imageForm.value = { name: '', repository: '', tag: 'latest', architecture: 'x86_64', digest: '', description: '' }
  createErrorMessage.value = ''
}

function openCreateDialog() {
  resetImageForm()
  createDialog.value = true
}

function createImage() {
  if (createLoading.value) return
  createErrorMessage.value = ''
  createLoading.value = true
  containerImagesApi.createImage(imageForm.value).then(() => {
    message.showSuccess(null, t('containerImages.messages.imageCreated'))
    createDialog.value = false
    loadImages(1)
  }).catch((err: unknown) => {
    createErrorMessage.value = getApiErrorMessage(err, t('common.feedback.operationFailed'))
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }).finally(() => {
    createLoading.value = false
  })
}

function openPullDialog() {
  pullForm.value = { source_reference: '', target_repository: '', target_tag: '', architecture: 'multi', registry_account_id: null }
  pullErrors.value.source_reference = []
  pullErrorMessage.value = ''
  pullDialog.value = true
  loadImportTasks()
}

function createImportTask() {
  pullErrors.value.source_reference = []
  pullErrorMessage.value = ''
  if (!pullForm.value.source_reference) {
    pullErrors.value.source_reference = [t('containerImages.messages.publicImageRequired')]
    return
  }
  importLoading.value = true
  const payload: Record<string, unknown> = { ...pullForm.value }
  if (!payload.registry_account_id) delete payload.registry_account_id
  containerImagesApi.createImportTask(payload).then(() => {
    message.showSuccess(null, t('containerImages.messages.importTaskCreated'))
    pullForm.value.source_reference = ''
    loadImportTasks()
    loadImages(1)
  }).catch((err: unknown) => {
    pullErrorMessage.value = getApiErrorMessage(err, t('common.feedback.operationFailed'))
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }).finally(() => { importLoading.value = false })
}

function retryImportTask(task: ContainerImagePullTask) {
  if (!task?.id || task.status !== 'failed') return
  retryingTaskId.value = task.id
  pullErrorMessage.value = ''
  containerImagesApi.retryImportTask(task.id).then(() => {
    message.showSuccess(null, t('containerImages.messages.importTaskRetried'))
    loadImportTasks()
    loadImages(1)
  }).catch((err: unknown) => {
    pullErrorMessage.value = getApiErrorMessage(err, t('common.feedback.operationFailed'))
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }).finally(() => { retryingTaskId.value = '' })
}

function triggerImageScan(image: ContainerImage) {
  if (!image?.id) return
  scanningImageId.value = image.id
  containerImagesApi.triggerScan(image.id).then(() => {
    message.showSuccess(null, t('containerImages.messages.scanTriggered'))
    loadImages(1)
    if (detailDialog.value && selectedImageDetail.value?.id === image.id) refreshDetail()
  }).catch((err) => {
    showRequestError(message, null, err, t('containerImages.messages.scanTriggerFailed'))
  }).finally(() => { scanningImageId.value = '' })
}

function openScanResults(image: ContainerImage | null) {
  if (!image?.id) return
  openDetail(image)
}

function openBuildDialog() {
  buildForm.value = {
    context_url: '', build_context_id: '', build_context_version_id: '', dockerfile: 'Dockerfile', target_repository: '', target_tag: 'latest',
    architecture: 'multi', runner: '', node_uuid: '', group_id: null,
  }
  buildErrors.value.build_context_version_id = []
  buildErrors.value.target_repository = []
  buildDialog.value = true
  loadBuildTasks()
  loadBuildContexts()
  loadBuildNodes()
  loadBuildGroups()
}

function createBuildTask() {
  buildErrors.value.build_context_version_id = []
  buildErrors.value.target_repository = []
  if (!buildForm.value.build_context_version_id && !buildForm.value.context_url) {
    buildErrors.value.build_context_version_id = [t('containerImages.messages.buildContextVersionRequired')]
    return
  }
  if (!buildForm.value.target_repository) {
    buildErrors.value.target_repository = [t('containerImages.messages.targetRepositoryRequired')]
    return
  }
  buildLoading.value = true
  const payload: BuildTaskPayload = {
    dockerfile: buildForm.value.dockerfile,
    target_repository: buildForm.value.target_repository,
    target_tag: buildForm.value.target_tag,
    architecture: buildForm.value.architecture,
  }
  if (buildForm.value.runner) payload.runner = buildForm.value.runner
  if (buildForm.value.node_uuid) payload.node_uuid = buildForm.value.node_uuid
  if (buildForm.value.group_id) payload.group_id = buildForm.value.group_id
  if (buildForm.value.context_url) payload.context_url = buildForm.value.context_url
  if (buildForm.value.build_context_version_id) payload.build_context_version_id = buildForm.value.build_context_version_id
  containerImagesApi.createBuildTask(payload).then(() => {
    message.showSuccess(null, t('containerImages.messages.buildTaskCreated'))
    buildForm.value.context_url = ''
    loadBuildTasks()
    loadImages(1)
  }).finally(() => { buildLoading.value = false })
}

function retryBuildTask(task: ContainerImageTask) {
  if (!task?.id || task.status !== 'failed') return
  retryingBuildTaskId.value = task.id
  containerImagesApi.retryBuildTask(task.id).then(() => {
    message.showSuccess(null, t('containerImages.messages.buildTaskRetried'))
    loadBuildTasks()
    loadImages(1)
  }).finally(() => { retryingBuildTaskId.value = '' })
}

function cancelBuildTask(task: ContainerImageTask) {
  if (!task?.id || !['pending', 'running'].includes(task.status || '')) return
  cancelingBuildTaskId.value = task.id
  containerImagesApi.cancelBuildTask(task.id).then(() => {
    message.showSuccess(null, t('containerImages.messages.buildTaskCancelled'))
    loadBuildTasks()
  }).finally(() => { cancelingBuildTaskId.value = '' })
}

function openBuildDialogFromRoute() {
  openBuildDialog()
  const query = { ...route.query }
  delete query.action
  router.replace({ query }).catch(() => {})
}

function openPushDialog(image: ContainerImage | null = null) {
  pushTarget.value = image ? { repository: image.repository, tag: image.tag } : {}
  pushSession.value = null
  pushErrorMessage.value = ''
  pushDialog.value = true
  void createPushSession()
}

function stopPushPolling() {
  pushGeneration += 1
  if (pushPollTimer !== null) clearTimeout(pushPollTimer)
  pushPollTimer = null
}

function schedulePushPoll(generation: number, sessionId: ContainerImageId) {
  if (generation !== pushGeneration || !pushDialog.value) return
  pushPollTimer = setTimeout(async () => {
    try {
      const res: ApiResponse<PushSession> = await containerImagesApi.getPushSession(sessionId)
      if (generation !== pushGeneration || !pushDialog.value || !res.data) return
      const before = JSON.stringify(pushSession.value?.published_pushes || {})
      const password = res.data.status === 'active' ? pushSession.value?.password : undefined
      pushSession.value = { ...res.data, password }
      if (JSON.stringify(res.data.published_pushes || {}) !== before) loadImages(1)
    } catch (error: unknown) {
      if (generation === pushGeneration && pushDialog.value) {
        pushErrorMessage.value = getApiErrorMessage(error, t('common.feedback.operationFailed'))
      }
    } finally {
      if (generation === pushGeneration && pushDialog.value && pushSession.value?.status === 'active') {
        schedulePushPoll(generation, sessionId)
      }
    }
  }, 3000)
}

async function createPushSession() {
  stopPushPolling()
  const generation = pushGeneration
  pushErrorMessage.value = ''
  pushSession.value = null
  pushSessionLoading.value = true
  try {
    const res: ApiResponse<PushSession> = await containerImagesApi.createPushSession({ auto_scope: true, ...pushTarget.value })
    if (generation !== pushGeneration || !pushDialog.value) {
      if (res.data?.id) void containerImagesApi.revokePushSession(res.data.id).catch(() => {})
      return
    }
    pushSession.value = res.data || null
    if (res.data?.id) schedulePushPoll(generation, res.data.id)
  } catch (err: unknown) {
    if (generation === pushGeneration) pushErrorMessage.value = getApiErrorMessage(err, t('common.feedback.operationFailed'))
  } finally {
    if (generation === pushGeneration) pushSessionLoading.value = false
  }
}

function openDetail(image: ContainerImage) {
  selectedImage.value = image
  selectedImageDetail.value = null
  detailPlatform.value = ''
  detailError.value = ''
  detailDialog.value = true
  refreshDetail()
}

function refreshDetail() {
  if (!selectedImage.value) return
  const imageId = selectedImage.value.id
  const generation = ++detailGeneration
  detailLoading.value = true
  detailError.value = ''
  containerImagesApi.getImageDetail(imageId, { include_layers: true, ...(detailPlatform.value ? { platform_digest: detailPlatform.value } : {}) }).then((res: ApiResponse<ContainerImage>) => {
    if (generation !== detailGeneration || selectedImage.value?.id !== imageId) return
    selectedImageDetail.value = res.data || null
    detailPlatform.value = res.data?.layer_info?.selected_digest || ''
    syncImageEditForm(res.data)
  }).catch((err: unknown) => {
    if (generation === detailGeneration) detailError.value = getApiErrorMessage(err, t('common.feedback.operationFailed'))
  }).finally(() => {
    if (generation === detailGeneration) detailLoading.value = false
  })
}

function selectDetailPlatform(value: string) {
  if (value === detailPlatform.value) return
  detailPlatform.value = value
  refreshDetail()
}

function updateSelectedImage() {
  if (!selectedImageDetail.value?.id) return
  imageEditLoading.value = true
  const imageId = selectedImageDetail.value.id
  containerImagesApi.updateImage(imageId, { name: imageEditForm.value.name, description: imageEditForm.value.description }).then((res: ApiResponse<ContainerImage>) => {
    if (!res.data) return
    if (selectedImage.value?.id === imageId) {
      selectedImageDetail.value = { ...res.data, layer_info: selectedImageDetail.value?.layer_info }
      selectedImage.value = res.data
      syncImageEditForm(res.data)
    }
    message.showSuccess(null, t('containerImages.messages.imageUpdated'))
    loadImages()
  }).catch((err: unknown) => {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }).finally(() => { imageEditLoading.value = false })
}

function openImportTaskDetail(task: ContainerImagePullTask | ContainerImageTask) {
  if (!task?.id) return
  taskDetailType.value = 'import'
  taskDetail.value = null
  taskDetailDialog.value = true
  taskDetailLoading.value = true
  containerImagesApi.getImportTask(task.id).then((res: ApiResponse<ContainerImageTask>) => {
    taskDetail.value = res.data || null
  }).catch((err: unknown) => {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }).finally(() => { taskDetailLoading.value = false })
}

function openBuildTaskDetail(task: ContainerImageTask) {
  if (!task?.id) return
  taskDetailType.value = 'build'
  taskDetail.value = null
  taskDetailDialog.value = true
  taskDetailLoading.value = true
  containerImagesApi.getBuildTask(task.id).then((res: ApiResponse<ContainerImageTask>) => {
    taskDetail.value = res.data || null
  }).catch((err: unknown) => {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }).finally(() => { taskDetailLoading.value = false })
}

const importStatusColor = taskStatusColor

function taskProgressText(task: ContainerImageTask | ContainerImagePullTask) {
  return formatTaskProgressText(task as ContainerImageTask, t)
}

function taskErrorText(task: ContainerImageTask | ContainerImagePullTask | null | undefined, fallback = 'api.containerImage.importFailed') {
  return formatTaskErrorText(task as ContainerImageTask | null | undefined, fallback)
}

function runnerText(runner?: string) {
  const key = runner || 'system'
  return t(`containerImages.runners.${key}`)
}

function vulnerabilityCount(image: Pick<ContainerImage, 'vulnerability_count' | 'total_vulnerabilities'> | null | undefined) {
  return Number(image?.total_vulnerabilities ?? image?.vulnerability_count ?? 0)
}

function localizedDescription(image: ContainerImage | null | undefined) {
  return formatLocalizedDescription(image, t)
}

async function uploadArtifact() {
  artifactErrors.value.file = []
  if (!selectedImageDetail.value || !artifactForm.value.file) {
    artifactErrors.value.file = [t('containerImages.messages.selectArtifactFile')]
    return
  }
  uploading.value = true
  uploadProgress.value = 0
  const file = Array.isArray(artifactForm.value.file) ? artifactForm.value.file[0] : artifactForm.value.file
  if (!file) {
    artifactErrors.value.file = [t('containerImages.messages.selectArtifactFile')]
    uploading.value = false
    return
  }
  try {
    const digest = await fileUtils.calculateFileSha256(file, 4 * 1024 * 1024, (ratio: number) => {
      uploadProgress.value = Math.floor(ratio * 5)
    })
    const artifactRes = await containerImagesApi.createArtifact(selectedImageDetail.value.id, {
      artifact_type: artifactForm.value.artifact_type, file_name: file.name, digest,
      size: file.size, media_type: artifactForm.value.media_type || file.type || 'application/octet-stream',
    })
    const artifact = artifactRes.data
    if (!artifact.exists) {
      await putFileToS3(file, artifact.upload_url)
    } else {
      uploadProgress.value = 95
    }
    await containerImagesApi.completeArtifact(selectedImageDetail.value.id, artifact.id)
    uploadProgress.value = 100
    artifactForm.value.file = null
    artifactErrors.value.file = []
    message.showSuccess(null, t('containerImages.messages.artifactUploaded'))
    refreshDetail()
    loadImages()
  } catch (e) {
    console.error(e)
    message.showError(null, t('containerImages.messages.artifactUploadFailed'))
  } finally {
    uploading.value = false
  }
}

function putBlobToS3(blob: Blob, uploadUrl: string) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("PUT", uploadUrl, true)
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) return
      uploadProgress.value = Math.floor(5 + (event.loaded / event.total) * 90)
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) { resolve() }
      else { reject(new Error(t('containerImages.messages.s3UploadFailed', { status: xhr.status }))) }
    }
    xhr.onerror = () => reject(new Error(t('containerImages.messages.s3UploadRequestFailed')))
    xhr.send(blob)
  })
}

function putFileToS3(file: File, uploadUrl: string) {
  return putBlobToS3(file, uploadUrl)
}

function publishImage(image: ContainerImage) {
  containerImagesApi.publishImage(image.id).then(() => {
    message.showSuccess(null, t('containerImages.messages.imagePublished'))
    loadImages()
    if (selectedImageDetail.value?.id === image.id) refreshDetail()
  })
}

function disableImage(image: ContainerImage) {
  containerImagesApi.disableImage(image.id).then(() => {
    message.showSuccess(null, t('containerImages.messages.imageDisabled'))
    loadImages()
    if (selectedImageDetail.value?.id === image.id) refreshDetail()
  })
}

function issuePullCredentials(image: ContainerImage | null) {
  if (!image?.id || image.status !== 'ready') return
  pullCredentialLoadingId.value = image.id
  containerImagesApi.createPullSession({
    image_id: image.id,
    expires: 3600,
  }).then((res: ApiResponse<PullSession>) => {
    const commandText = buildPullCredentialCommands(res.data || {})
    if (commandText) {
      return copyText(commandText, 'containerImages.messages.pullCredentialsIssued')
    }
    message.showSuccess(null, t('containerImages.messages.pullCredentialsIssued'))
  }).catch((err: unknown) => {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }).finally(() => { pullCredentialLoadingId.value = '' })
}

function issueObjectStorageCredentials(image: ContainerImage | null) {
  if (!image?.id) return
  stsCredentialLoadingId.value = image.id
  containerImagesApi.issueS3Credentials({
    image_id: image.id,
    mode: 'download',
    expires: 3600,
  }).then((res: ApiResponse<StsCredentialPayload>) => {
    return copyText(buildStsCredentialText(res.data || {}), 'containerImages.messages.stsCredentialsIssued')
  }).catch((err: unknown) => {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }).finally(() => { stsCredentialLoadingId.value = '' })
}

function toggleImageImmutable(image: ContainerImage | null) {
  if (!image?.id) return
  const immutable = !Boolean(image.immutable)
  immutableLoadingId.value = image.id
  containerImagesApi.toggleImmutable(image.id, { immutable }).then((res: ApiResponse<ContainerImage>) => {
    message.showSuccess(null, t(immutable ? 'containerImages.messages.imageImmutableEnabled' : 'containerImages.messages.imageImmutableDisabled'))
    if (selectedImageDetail.value?.id === image.id && res.data) {
      selectedImageDetail.value = { ...res.data, layer_info: selectedImageDetail.value.layer_info }
    }
    loadImages()
  }).catch((err: unknown) => {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }).finally(() => { immutableLoadingId.value = '' })
}

function deleteImage(image: ContainerImage | null) {
  if (!image?.id) return
  if (!window.confirm(t('containerImages.messages.deleteConfirm', { image: `${image.repository}:${image.tag}` }))) return
  containerImagesApi.deleteImage(image.id).then(() => {
    message.showSuccess(null, t('containerImages.messages.imageDeleted'))
    detailDialog.value = false
    loadImages()
  })
}

function copyText(text: string, successKey = 'containerImages.messages.copied') {
  return Promise.resolve().then(() => navigator.clipboard.writeText(text)).then(() => {
    message.showSuccess(null, t(successKey))
  }).catch(() => message.showError(null, t('common.feedback.operationFailed')))
}

function loadRegistryAccounts() {
  registryAccountsLoading.value = true
  containerImagesApi.listRegistryAccounts({ page: 1, pageSize: 100 }).then((res: ApiResponse<RegistryAccount[] | PageResult<RegistryAccount>>) => {
    registryAccounts.value = registryAccountList(res.data) ?? []
  }).catch((err: unknown) => {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }).finally(() => { registryAccountsLoading.value = false })
}

function openRegistryAccountCreate() {
  editingRegistryAccount.value = null
  registryAccountDialog.value = true
}

function openRegistryAccountEdit(account: RegistryAccount) {
  editingRegistryAccount.value = account
  registryAccountDialog.value = true
}

function onRegistryAccountSaved() {
  loadRegistryAccounts()
}

async function verifyRegistryAccount(account: RegistryAccount) {
  if (!account?.id) return
  verifyingRegistryAccountId.value = account.id
  try {
    const res = await containerImagesApi.verifyRegistryAccount(account.id)
    const data = (res as { data?: { success?: boolean; message?: string } }).data
    if (data?.success) {
      message.showSuccess(null, t('containerImages.registryAccount.verifySuccess'))
    } else {
      message.showError(null, data?.message || t('containerImages.registryAccount.verifyFailed'))
    }
    loadRegistryAccounts()
  } catch (err: unknown) {
    showRequestError(message, null, err, t('containerImages.registryAccount.verifyFailed'))
  } finally {
    verifyingRegistryAccountId.value = null
  }
}

async function deleteRegistryAccount(account: RegistryAccount) {
  if (!account?.id) return
  if (account.is_default) {
    message.showError(null, t('containerImages.registryAccount.cannotDeleteDefault'))
    return
  }
  if (!window.confirm(t('containerImages.registryAccount.deleteConfirm'))) return
  deletingRegistryAccountId.value = account.id
  try {
    await containerImagesApi.deleteRegistryAccount(account.id)
    message.showSuccess(null, t('containerImages.registryAccount.deleteSuccess'))
    loadRegistryAccounts()
  } catch (err: unknown) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    deletingRegistryAccountId.value = null
  }
}

async function startContainerImageTaskStream() {
  if (containerImageTaskStreamClient) return
  containerImageTaskStreamClient = createContainerImageTaskStreamClient({
    onError: (error) => {
      console.warn("容器镜像任务 SSE 连接异常:", error)
    },
  })
  containerImageTaskStreamClient.onEvent(() => {
    refreshTaskListsFromStream()
  })
  await containerImageTaskStreamClient.connect()
}

function stopContainerImageTaskStream() {
  containerImageTaskStreamClient?.close()
  containerImageTaskStreamClient = null
  if (taskRefreshTimer) {
    clearTimeout(taskRefreshTimer)
    taskRefreshTimer = null
  }
}

onMounted(() => {
  loadImages()
  loadImportTasks()
  loadBuildTasks()
  loadRegistryAccounts()
  void startContainerImageTaskStream().catch((error) => {
    console.warn("容器镜像任务 SSE 启动失败:", error)
  })
  if (route.query.action === 'build') openBuildDialogFromRoute()
})

onUnmounted(() => {
  stopPushPolling()
  stopContainerImageTaskStream()
  buildContextRefreshTimers.forEach((timer) => clearTimeout(timer))
  buildContextRefreshTimers.clear()
})

const debouncedLoadImages = debounce(() => { loadImages(1) }, 300)

watch(search, () => { debouncedLoadImages() })
watch(statusFilter, () => { loadImages(1) })
watch(architectureFilter, () => { loadImages(1) })
watch(sourceFilter, () => { loadImages(1) })
watch(() => route.query.action, (action) => { if (action === 'build') openBuildDialogFromRoute() })
watch(pushDialog, (visible) => {
  if (!visible) {
    stopPushPolling()
    pushSession.value = null
    pushSessionLoading.value = false
  }
})
watch(() => buildForm.value.runner, (runner) => {
  if (runner !== 'node') buildForm.value.node_uuid = ''
  if (runner !== 'cluster') buildForm.value.group_id = null
  if (runner === 'node') loadBuildNodes()
  if (runner === 'cluster') loadBuildGroups()
})
watch(() => buildForm.value.build_context_id, (contextId) => {
  if (contextId) selectBuildContext(contextId)
})
watch(() => buildForm.value.build_context_version_id, (versionId) => {
  if (versionId) selectBuildContextVersion(versionId)
})
</script>

<template>
  <section class="sm-page sm-page--wide container-images-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-docker</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ t('containerImages.title') }}</h1>
        </div>
      </div>
      <div class="sm-page__actions container-images-actions">
        <v-btn variant="tonal" prepend-icon="mdi-hammer-wrench" @click="openBuildDialog">{{ t('containerImages.actions.dockerBuild') }}</v-btn>
        <v-btn variant="tonal" prepend-icon="mdi-upload-network" @click="openPushDialog()">{{ t('containerImages.source.dockerPush') }}</v-btn>
        <v-btn color="primary" prepend-icon="mdi-cloud-download" @click="openPullDialog">{{ t('containerImages.actions.publicPull') }}</v-btn>
      </div>
    </header>

    <v-tabs v-model="mainTab" color="primary" density="comfortable" class="mb-2">
      <v-tab value="images" prepend-icon="mdi-docker">{{ t('containerImages.tabs.images') }}</v-tab>
      <v-tab value="registry-accounts" prepend-icon="mdi-key-variant">{{ t('containerImages.registryAccount.title') }}</v-tab>
    </v-tabs>

    <v-window v-model="mainTab">
      <v-window-item value="images">
    <section class="sm-panel">
      <div class="sm-panel__body">
        <div class="sm-toolbar container-images-toolbar">
          <v-text-field
            v-model="search"
            density="comfortable"
            variant="outlined"
            :label="t('containerImages.filters.search')"
            prepend-inner-icon="mdi-magnify"
            clearable
            hide-details
            class="search"
          />
          <v-select
            v-model="architectureFilter"
            :items="architectureFilterItems"
            density="comfortable"
            variant="outlined"
            :label="t('containerImages.filters.architecture')"
            hide-details
            class="container-images-filter"
          />
          <v-select
            v-model="statusFilter"
            :items="statusFilterItems"
            density="comfortable"
            variant="outlined"
            :label="t('containerImages.filters.status')"
            hide-details
            class="container-images-filter"
          />
          <v-select
            v-model="sourceFilter"
            :items="sourceFilterItems"
            density="comfortable"
            variant="outlined"
            :label="t('containerImages.filters.source')"
            hide-details
            class="container-images-filter"
          />
          <v-tooltip :text="t('common.actions.refresh')">
            <template #activator="{ props }">
              <v-btn icon="mdi-refresh" variant="tonal" color="primary" v-bind="props" @click="loadImages()"/>
            </template>
          </v-tooltip>
        </div>

        <div class="sm-list-table--page-frame">
        <div class="container-images-table sm-page-table__body">
          <v-table class="sm-list-table">
            <thead>
            <tr>
              <th class="text-left">{{ t('containerImages.fields.image') }}</th>
              <th class="text-left">{{ t('containerImages.filters.architecture') }}</th>
              <th class="text-left">{{ t('common.fields.status') }}</th>
              <th class="text-left">{{ t('containerImages.filters.source') }}</th>
              <th class="text-left">{{ t('containerImages.fields.artifact') }}</th>
              <th class="text-left">{{ t('containerImages.fields.size') }}</th>
              <th class="text-left">{{ t('containerImages.fields.updatedAt') }}</th>
              <th class="text-left">{{ t('containerImages.fields.scan') }}</th>
              <th class="text-left">{{ t('common.fields.actions') }}</th>
            </tr>
            </thead>
            <tbody>
            <tr v-if="loading">
              <td colspan="9" class="text-center py-8">
                <v-progress-circular indeterminate color="primary"/>
              </td>
            </tr>
            <tr v-for="image in images" :key="image.id">
              <td>
                <div class="font-weight-medium">{{ image.repository }}:{{ image.tag }}</div>
                <div class="text-caption text-medium-emphasis digest-line" :title="image.digest || image.name">{{ image.digest || image.name }}</div>
                <v-chip
                  v-if="vulnerabilityCount(image) > 0"
                  size="x-small"
                  :color="vulnerabilityCount(image) > 10 ? 'error' : 'warning'"
                  variant="tonal"
                  class="mt-1"
                >
                  {{ t('containerImages.scan.vulnerabilities', { count: vulnerabilityCount(image) }) }}
                </v-chip>
                <v-chip
                  v-if="image.immutable"
                  size="x-small"
                  color="warning"
                  variant="tonal"
                  class="mt-1 ml-1"
                >
                  {{ t('containerImages.status.immutable') }}
                </v-chip>
              </td>
              <td>{{ image.architecture }}</td>
              <td>
                <v-chip :color="statusColor(image.status)" size="small" variant="tonal">
                  {{ statusText[image.status] ? t(statusText[image.status]) : image.status }}
                </v-chip>
              </td>
              <td>
                <v-chip :color="sourceColor(image.source_type)" size="small" variant="tonal">
                  {{ sourceText[image.source_type] ? t(sourceText[image.source_type]) : (image.source_type || t('containerImages.source.manual')) }}
                </v-chip>
              </td>
              <td>{{ image.uploaded_artifact_count }}/{{ image.artifact_count }}</td>
              <td>{{ format.formatBytes(image.total_size || 0) }}</td>
              <td>{{ displayDateTime(image.updated_at) }}</td>
              <td class="text-no-wrap">
                <v-tooltip :text="t('containerImages.actions.scan')">
                  <template #activator="{ props }">
                    <v-btn
                      icon="mdi-shield-search"
                      size="small"
                      variant="text"
                      color="info"
                      :loading="scanningImageId === image.id"
                      v-bind="props"
                      @click="triggerImageScan(image)"
                    />
                  </template>
                </v-tooltip>
                <v-tooltip v-if="vulnerabilityCount(image) > 0" :text="t('containerImages.actions.viewScanResults')">
                  <template #activator="{ props }">
                    <v-btn
                      icon="mdi-shield-alert"
                      size="small"
                      variant="text"
                      color="warning"
                      v-bind="props"
                      @click="openScanResults(image)"
                    />
                  </template>
                </v-tooltip>
              </td>
              <td>
                <div class="sm-row-actions sm-row-actions--start container-images-table__actions">
                  <v-btn
                    variant="tonal"
                    size="small"
                    color="primary"
                    data-test="container-image-detail-btn"
                    @click="openDetail(image)"
                  >
                    {{ t('common.actions.detail') }}
                  </v-btn>
                  <v-menu location="bottom end">
                    <template #activator="{ props: menuProps }">
                      <v-btn
                        v-bind="menuProps"
                        icon="mdi-dots-horizontal"
                        variant="text"
                        size="small"
                        :aria-label="t('common.actions.more')"
                        :title="t('common.actions.more')"
                        data-test="container-image-more-actions"
                      />
                    </template>
                    <v-list density="compact" min-width="180">
                      <v-list-item
                        prepend-icon="mdi-key-variant"
                        :disabled="image.status !== 'ready' || pullCredentialLoadingId === image.id"
                        data-test="container-image-action-pull-cred"
                        @click="issuePullCredentials(image)"
                      >
                        <v-list-item-title>{{ t('containerImages.actions.issuePullCredentials') }}</v-list-item-title>
                      </v-list-item>
                      <v-list-item
                        prepend-icon="mdi-upload-network"
                        data-test="container-image-action-push"
                        @click="openPushDialog(image)"
                      >
                        <v-list-item-title>{{ t('containerImages.source.dockerPush') }}</v-list-item-title>
                      </v-list-item>
                      <v-divider class="my-1"/>
                      <v-list-item
                        prepend-icon="mdi-publish"
                        :disabled="image.status === 'ready'"
                        data-test="container-image-action-publish"
                        @click="publishImage(image)"
                      >
                        <v-list-item-title>{{ t('containerImages.actions.publish') }}</v-list-item-title>
                      </v-list-item>
                      <v-list-item
                        prepend-icon="mdi-cancel"
                        :disabled="image.status === 'disabled'"
                        data-test="container-image-action-disable"
                        @click="disableImage(image)"
                      >
                        <v-list-item-title>{{ t('containerImages.actions.disable') }}</v-list-item-title>
                      </v-list-item>
                      <v-list-item
                        :prepend-icon="image.immutable ? 'mdi-lock-open-outline' : 'mdi-lock-outline'"
                        :disabled="immutableLoadingId === image.id"
                        data-test="container-image-action-immutable"
                        @click="toggleImageImmutable(image)"
                      >
                        <v-list-item-title>
                          {{ image.immutable ? t('containerImages.actions.unlockImmutable') : t('containerImages.actions.lockImmutable') }}
                        </v-list-item-title>
                      </v-list-item>
                    </v-list>
                  </v-menu>
                </div>
              </td>
            </tr>
            <tr v-if="!loading && images.length === 0">
              <td colspan="9" class="text-center py-8 text-grey">
                <StateIllustration :name="search?.trim() || statusFilter || architectureFilter || sourceFilter ? 'no-search-results' : 'no-containers'" :width="120" />
                {{ t('containerImages.empty.images') }}
              </td>
            </tr>
            </tbody>
          </v-table>
        </div>

        <v-pagination
          v-if="maxPage > 1"
          v-model="currentPage"
          class="mt-4"
          @update:modelValue="value => loadImages(value)"
          :length="maxPage"
          :total-visible="6"
          rounded="circle"
        />
        </div>
      </div>
    </section>
      </v-window-item>

      <v-window-item value="registry-accounts">
        <section class="sm-panel">
          <div class="sm-panel__body">
            <div class="sm-toolbar container-images-toolbar">
              <v-btn color="primary" prepend-icon="mdi-plus" @click="openRegistryAccountCreate">{{ t('containerImages.registryAccount.addAccount') }}</v-btn>
              <v-spacer />
              <v-tooltip :text="t('common.actions.refresh')">
                <template #activator="{ props }">
                  <v-btn icon="mdi-refresh" variant="tonal" color="primary" v-bind="props" :loading="registryAccountsLoading" @click="loadRegistryAccounts()"/>
                </template>
              </v-tooltip>
            </div>

            <div class="container-images-table">
              <v-table class="sm-list-table sm-list-table--page">
                <thead>
                <tr>
                  <th class="text-left">{{ t('containerImages.registryAccount.name') }}</th>
                  <th class="text-left">{{ t('containerImages.registryAccount.registryUrl') }}</th>
                  <th class="text-left">{{ t('containerImages.registryAccount.protocol') }}</th>
                  <th class="text-left">{{ t('containerImages.registryAccount.authEnabled') }}</th>
                  <th class="text-left">{{ t('containerImages.registryAccount.scope') }}</th>
                  <th class="text-left">{{ t('containerImages.registryAccount.status') }}</th>
                  <th class="text-left">{{ t('containerImages.registryAccount.lastVerifiedAt') }}</th>
                  <th class="text-left">{{ t('common.fields.actions') }}</th>
                </tr>
                </thead>
                <tbody>
                <tr v-if="registryAccountsLoading">
                  <td colspan="8" class="text-center py-8">
                    <v-progress-circular indeterminate color="primary"/>
                  </td>
                </tr>
                <tr v-for="account in registryAccounts" :key="account.id">
                  <td>
                    <div class="font-weight-medium">{{ account.name }}</div>
                    <v-chip v-if="account.is_default" size="x-small" color="primary" variant="tonal" class="mt-1">
                      {{ t('containerImages.registryAccount.isDefault') }}
                    </v-chip>
                  </td>
                  <td class="object-name">{{ account.registry_url }}<div v-if="account.proxy_url" class="text-caption text-medium-emphasis">{{ t('containerImages.registryAccount.proxyUrl') }}: {{ account.proxy_url }}</div></td>
                  <td>
                    <v-chip size="small" :color="account.protocol === 'https' ? 'success' : 'warning'" variant="tonal">
                      {{ account.protocol?.toUpperCase() }}
                    </v-chip>
                  </td>
                  <td>
                    <v-chip size="small" :color="account.auth_enabled ? 'info' : 'grey'" variant="tonal">
                      {{ account.auth_enabled ? '✓' : '—' }}
                    </v-chip>
                    <div v-if="account.auth_enabled" class="text-caption text-medium-emphasis">{{ account.username }}</div>
                  </td>
                  <td>
                    <v-chip size="small" :color="account.scope === 'global' ? 'primary' : 'secondary'" variant="tonal">
                      {{ account.scope === 'global' ? t('containerImages.registryAccount.scopeGlobal') : t('containerImages.registryAccount.scopeNode') }}
                    </v-chip>
                    <div v-if="account.scope === 'node' && account.node_name" class="text-caption text-medium-emphasis">{{ account.node_name }}</div>
                  </td>
                  <td>
                    <v-chip size="small" :color="account.status === 'active' ? 'success' : 'error'" variant="tonal">
                      {{ account.status === 'active' ? t('containerImages.registryAccount.statusActive') : t('containerImages.registryAccount.statusFailed') }}
                    </v-chip>
                    <div v-if="account.status_message" class="text-caption text-medium-emphasis">{{ account.status_message }}</div>
                  </td>
                  <td>{{ displayDateTime(account.last_verified_at) }}</td>
                  <td class="text-no-wrap">
                    <v-tooltip :text="t('containerImages.registryAccount.verify')">
                      <template #activator="{ props }">
                        <v-btn
                          icon="mdi-connection"
                          size="small"
                          variant="text"
                          color="info"
                          :loading="verifyingRegistryAccountId === account.id"
                          v-bind="props"
                          @click="verifyRegistryAccount(account)"
                        />
                      </template>
                    </v-tooltip>
                    <v-tooltip :text="t('common.actions.edit')">
                      <template #activator="{ props }">
                        <v-btn
                          icon="mdi-pencil"
                          size="small"
                          variant="text"
                          color="primary"
                          v-bind="props"
                          @click="openRegistryAccountEdit(account)"
                        />
                      </template>
                    </v-tooltip>
                    <v-tooltip v-if="!account.is_default" :text="t('common.actions.delete')">
                      <template #activator="{ props }">
                        <v-btn
                          icon="mdi-delete-outline"
                          size="small"
                          variant="text"
                          color="error"
                          :loading="deletingRegistryAccountId === account.id"
                          v-bind="props"
                          @click="deleteRegistryAccount(account)"
                        />
                      </template>
                    </v-tooltip>
                  </td>
                </tr>
                <tr v-if="!registryAccountsLoading && registryAccounts.length === 0">
                  <td colspan="8" class="text-center py-8 text-grey">{{ t('containerImages.registryAccount.noAccounts') }}</td>
                </tr>
                </tbody>
              </v-table>
            </div>
          </div>
        </section>
      </v-window-item>
    </v-window>

    <ContainerImageCreateDialog
      v-model="createDialog"
      v-model:form="imageForm"
      :architecture-items="translatedArchOptions"
      :submitting="createLoading"
      :error-message="createErrorMessage"
      @submit="createImage"
    />

    <ContainerImagePullDialog
      v-model="pullDialog"
      v-model:form="pullForm"
      :architecture-items="pullArchitectureItems"
      :tasks="importTasks"
      :submitting="importLoading"
      :tasks-loading="importTasksLoading"
      :retrying-task-id="retryingTaskId"
      :source-errors="pullErrors.source_reference"
      :error-message="pullErrorMessage"
      :task-progress-text="taskProgressText"
      :task-error-text="(task: ContainerImagePullTask) => taskErrorText(task)"
      @clear-source-errors="pullErrors.source_reference = []"
      @refresh="loadImportTasks"
      @detail="openImportTaskDetail"
      @retry="retryImportTask"
      @submit="createImportTask"
    />

    <v-dialog v-model="buildDialog" max-width="1040px">
      <v-card>
        <v-card-title class="d-flex align-center">
          <v-icon class="mr-2" color="primary">mdi-hammer-wrench</v-icon>
          {{ t('containerImages.dialogs.build') }}
          <v-spacer/>
          <v-btn icon="mdi-refresh" variant="text" @click="loadBuildTasks"/>
        </v-card-title>
        <v-card-text>
          <v-tabs v-model="buildContextTab" color="primary" density="comfortable" class="mb-4">
            <v-tab value="build" prepend-icon="mdi-hammer-wrench">{{ t('containerImages.tabs.build') }}</v-tab>
            <v-tab value="contexts" prepend-icon="mdi-source-branch">{{ t('containerImages.tabs.contexts') }}</v-tab>
          </v-tabs>

          <v-window v-model="buildContextTab">
            <v-window-item value="build">
          <v-row dense>
            <v-col cols="12" md="6">
              <v-autocomplete
                v-model="buildForm.build_context_id"
                :items="buildContextItems"
                :loading="buildContextLoading"
                :label="t('containerImages.fields.buildContext')"
                item-title="title"
                item-subtitle="subtitle"
                item-value="value"
                variant="outlined"
                clearable
                @update:search="debouncedLoadBuildContexts"
                @focus="loadBuildContexts()"
              />
            </v-col>
            <v-col cols="12" md="6">
              <v-autocomplete
                v-model="buildForm.build_context_version_id"
                :items="buildContextVersionItems"
                :label="t('containerImages.fields.buildContextVersion')"
                item-title="title"
                item-subtitle="subtitle"
                item-value="value"
                variant="outlined"
                :error-messages="buildErrors.build_context_version_id"
                clearable
                @focus="loadBuildContextVersions()"
                @update:model-value="buildErrors.build_context_version_id = []"
              />
            </v-col>
            <v-col cols="12" md="4">
              <v-text-field v-model="buildForm.dockerfile" :label="t('containerImages.fields.dockerfile')" placeholder="Dockerfile" variant="outlined"/>
            </v-col>
            <v-col cols="12" md="5">
              <v-text-field
                v-model="buildForm.target_repository"
                :label="t('containerImages.fields.buildTargetRepository')"
                placeholder="team/runtime"
                variant="outlined"
                hide-details="auto"
                required
                :error-messages="buildErrors.target_repository"
                @update:model-value="buildErrors.target_repository = []"
              />
            </v-col>
            <v-col cols="12" md="3">
              <v-text-field v-model="buildForm.target_tag" :label="t('containerImages.fields.buildTargetTag')" placeholder="latest" variant="outlined"/>
            </v-col>
            <v-col cols="12" md="4">
              <v-select v-model="buildForm.architecture" :items="translatedArchOptions" :label="t('containerImages.fields.targetArchitecture')" variant="outlined"/>
            </v-col>
            <v-col cols="12" md="4">
              <v-select v-model="buildForm.runner" :items="buildRunnerItems" :label="t('containerImages.fields.runner')" variant="outlined"/>
            </v-col>
            <v-col v-if="buildForm.runner === 'node'" cols="12" md="4">
              <v-autocomplete
                v-model="buildForm.node_uuid"
                :items="buildNodeItems"
                :loading="buildNodeLoading"
                :label="t('containerImages.fields.node')"
                item-title="title"
                item-subtitle="subtitle"
                item-value="value"
                variant="outlined"
                required
                clearable
                @update:search="debouncedLoadBuildNodes"
                @focus="loadBuildNodes()"
              />
            </v-col>
            <v-col v-if="buildForm.runner === 'cluster'" cols="12" md="4">
              <v-autocomplete
                v-model="buildForm.group_id"
                :items="buildGroupItems"
                :loading="buildGroupLoading"
                :label="t('containerImages.fields.cluster')"
                item-title="title"
                item-subtitle="subtitle"
                item-value="value"
                variant="outlined"
                required
                clearable
                @update:search="debouncedLoadBuildGroups"
                @focus="loadBuildGroups()"
              />
            </v-col>
            <v-col cols="12" md="4" class="d-flex align-center">
              <v-btn color="primary" prepend-icon="mdi-hammer-wrench" :loading="buildLoading" @click="createBuildTask">{{ t('containerImages.actions.startBuild') }}</v-btn>
            </v-col>
            <v-col cols="12">
              <v-expansion-panels variant="accordion" class="mb-2">
                <v-expansion-panel>
                  <v-expansion-panel-title>
                    <v-icon class="mr-2">mdi-link-variant</v-icon>
                    {{ t('containerImages.fields.externalContextUrl') }}
                  </v-expansion-panel-title>
                  <v-expansion-panel-text>
                    <v-row dense>
                      <v-col cols="12" md="8">
                        <v-text-field
                          v-model="buildForm.context_url"
                          :label="t('containerImages.fields.contextUrl')"
                          placeholder="https://example.com/context.tar.gz"
                          variant="outlined"
                        />
                      </v-col>
                    </v-row>
                  </v-expansion-panel-text>
                </v-expansion-panel>
              </v-expansion-panels>
            </v-col>
          </v-row>
            </v-window-item>

            <v-window-item value="contexts">
              <v-row dense>
                <v-col cols="12" md="3">
                  <v-text-field v-model="buildContextForm.name" :label="t('containerImages.fields.contextName')" variant="outlined"/>
                </v-col>
                <v-col cols="12" md="3">
                  <v-text-field v-model="buildContextForm.default_branch" :label="t('containerImages.fields.branch')" variant="outlined"/>
                </v-col>
                <v-col cols="12" md="3">
                  <v-text-field v-model="buildContextForm.default_dockerfile" :label="t('containerImages.fields.dockerfile')" variant="outlined"/>
                </v-col>
                <v-col cols="12" md="3" class="d-flex align-center">
                  <v-btn color="primary" prepend-icon="mdi-source-branch-plus" :loading="buildContextCreating" @click="createBuildContext">
                    {{ t('containerImages.actions.createContext') }}
                  </v-btn>
                </v-col>
                <v-col cols="12">
                  <v-text-field v-model="buildContextForm.description" :label="t('containerImages.fields.description')" variant="outlined"/>
                </v-col>
                <v-col cols="12" md="5">
                  <v-autocomplete
                    v-model="buildForm.build_context_id"
                    :items="buildContextItems"
                    :loading="buildContextLoading"
                    :label="t('containerImages.fields.manageContext')"
                    item-title="title"
                    item-subtitle="subtitle"
                    item-value="value"
                    variant="outlined"
                    clearable
                    @update:search="debouncedLoadBuildContexts"
                    @focus="loadBuildContexts()"
                  />
                </v-col>
                <v-col cols="12" md="7" v-if="selectedBuildContext">
                  <div class="context-summary">
                    <strong>{{ selectedBuildContext.name }}</strong>
                    <span>{{ selectedBuildContext.default_branch }} / {{ selectedBuildContext.default_dockerfile }}</span>
                    <span v-if="selectedBuildContext.head_commit">{{ selectedBuildContext.head_commit.slice(0, 12) }}</span>
                    <v-btn size="small" color="error" variant="text" prepend-icon="mdi-delete-outline" @click="deleteSelectedBuildContext">
                      {{ t('containerImages.actions.deleteContext') }}
                    </v-btn>
                  </div>
                </v-col>

                <v-col cols="12" v-if="selectedBuildContext">
                  <v-sheet class="context-tool" border rounded>
                    <div class="context-tool__title">
                      <v-icon color="primary">mdi-source-branch-sync</v-icon>
                      {{ t('containerImages.sections.contextMetadata') }}
                    </div>
                    <v-row dense>
                      <v-col cols="12" md="3">
                        <v-text-field v-model="selectedBuildContextForm.name" :label="t('containerImages.fields.contextName')" variant="outlined" density="comfortable"/>
                      </v-col>
                      <v-col cols="12" md="3">
                        <v-text-field v-model="selectedBuildContextForm.default_branch" :label="t('containerImages.fields.branch')" variant="outlined" density="comfortable"/>
                      </v-col>
                      <v-col cols="12" md="3">
                        <v-text-field v-model="selectedBuildContextForm.default_dockerfile" :label="t('containerImages.fields.dockerfile')" variant="outlined" density="comfortable"/>
                      </v-col>
                      <v-col cols="12" md="3" class="d-flex align-center">
                        <v-btn
                          color="primary"
                          prepend-icon="mdi-content-save"
                          :loading="buildContextUpdating"
                          data-test="container-image-save-context"
                          @click="updateSelectedBuildContext"
                        >
                          {{ t('common.actions.save') }}
                        </v-btn>
                      </v-col>
                      <v-col cols="12">
                        <v-text-field v-model="selectedBuildContextForm.description" :label="t('containerImages.fields.description')" variant="outlined" density="comfortable"/>
                      </v-col>
                    </v-row>
                  </v-sheet>
                </v-col>

                <v-col cols="12" md="6">
                  <v-sheet class="context-tool" border rounded>
                    <div class="context-tool__title">
                      <v-icon color="primary">mdi-folder-upload</v-icon>
                      {{ t('containerImages.actions.uploadDirectory') }}
                    </div>
                    <v-row dense>
                      <v-col cols="12" md="6">
                        <v-text-field v-model="buildContextUploadForm.version" :label="t('containerImages.fields.version')" variant="outlined" density="comfortable"/>
                      </v-col>
                      <v-col cols="12" md="6">
                        <v-text-field v-model="buildContextUploadForm.commit_message" :label="t('containerImages.fields.commitMessage')" variant="outlined" density="comfortable"/>
                      </v-col>
                      <v-col cols="12" md="6">
                        <v-text-field v-model="buildContextUploadForm.branch" :label="t('containerImages.fields.branch')" variant="outlined" density="comfortable"/>
                      </v-col>
                      <v-col cols="12" md="6">
                        <v-text-field v-model="buildContextUploadForm.dockerfile" :label="t('containerImages.fields.dockerfile')" variant="outlined" density="comfortable"/>
                      </v-col>
                    </v-row>
                    <input ref="directoryInput" type="file" webkitdirectory multiple hidden @change="uploadBuildContextDirectory"/>
                    <v-btn
                      color="primary"
                      prepend-icon="mdi-folder-open"
                      :disabled="!selectedBuildContext"
                      :loading="buildContextUploadLoading"
                      @click="openDirectoryPicker"
                    >
                      {{ t('containerImages.actions.selectLocalDirectory') }}
                    </v-btn>
                  </v-sheet>
                </v-col>

                <v-col cols="12" md="6">
                  <v-sheet class="context-tool" border rounded>
                    <div class="context-tool__title">
                      <v-icon color="primary">mdi-file-code-outline</v-icon>
                      {{ t('containerImages.actions.editDockerfile') }}
                    </div>
                    <v-row dense>
                      <v-col cols="12" md="6">
                        <v-text-field v-model="buildContextEditorForm.version" :label="t('containerImages.fields.version')" variant="outlined" density="comfortable"/>
                      </v-col>
                      <v-col cols="12" md="6">
                        <v-text-field v-model="buildContextEditorForm.commit_message" :label="t('containerImages.fields.commitMessage')" variant="outlined" density="comfortable"/>
                      </v-col>
                      <v-col cols="12" md="6">
                        <v-text-field v-model="buildContextEditorForm.branch" :label="t('containerImages.fields.branch')" variant="outlined" density="comfortable"/>
                      </v-col>
                      <v-col cols="12" md="6">
                        <v-text-field v-model="buildContextEditorForm.dockerfile" :label="t('containerImages.fields.dockerfile')" variant="outlined" density="comfortable"/>
                      </v-col>
                      <v-col cols="12">
                        <CodeEditor
                          v-model="buildContextEditorForm.dockerfile_content"
                          language="dockerfile"
                          :label="t('containerImages.fields.dockerfileContent')"
                          :height="220"
                        />
                      </v-col>
                    </v-row>
                    <v-btn
                      color="primary"
                      prepend-icon="mdi-source-commit"
                      :disabled="!selectedBuildContext"
                      :loading="buildContextEditorLoading"
                      @click="commitBuildContextEditor"
                    >
                      {{ t('containerImages.actions.commitEdit') }}
                    </v-btn>
                  </v-sheet>
                </v-col>

                <v-col cols="12">
                  <v-table class="sm-list-table" density="compact">
                    <thead>
                    <tr>
                      <th class="text-left">{{ t('containerImages.fields.version') }}</th>
                      <th class="text-left">{{ t('containerImages.fields.commit') }}</th>
                      <th class="text-left">{{ t('common.fields.status') }}</th>
                      <th class="text-left">{{ t('containerImages.fields.dockerfile') }}</th>
                      <th class="text-left">{{ t('common.fields.time') }}</th>
                    </tr>
                    </thead>
                    <tbody>
                    <tr v-for="version in buildContextVersions" :key="version.id">
                      <td>{{ version.version }}</td>
                      <td class="object-name">
                        {{ version.commit_sha ? version.commit_sha.slice(0, 12) : '-' }}
                        <div class="text-caption text-grey">{{ version.commit_message }}</div>
                      </td>
                      <td>
                        <v-chip :color="version.status === 'ready' ? 'success' : version.status === 'failed' ? 'error' : 'warning'" size="small" variant="tonal">
                          {{ version.status }}
                        </v-chip>
                      </td>
                      <td>{{ version.dockerfile }}</td>
                      <td>{{ displayDateTime(version.created_at) }}</td>
                    </tr>
                    <tr v-if="!buildContextVersions.length">
                      <td colspan="5" class="text-center py-6 text-grey">{{ t('containerImages.empty.buildContextVersions') }}</td>
                    </tr>
                    </tbody>
                  </v-table>
                </v-col>

                <v-col cols="12">
                  <v-sheet class="context-tool" border rounded>
                    <div class="context-tool__title">
                      <v-icon color="primary">mdi-file-tree</v-icon>
                      {{ t('containerImages.actions.manageFiles') }}
                      <v-spacer/>
                      <v-btn size="small" variant="text" icon="mdi-refresh" :loading="buildContextFileLoading" @click="loadBuildContextFiles"/>
                    </div>
                    <v-row dense>
                      <v-col cols="12" md="4">
                        <v-list density="compact" class="context-file-list">
                          <v-list-item
                            v-for="file in buildContextFiles"
                            :key="file.path"
                            :active="selectedBuildContextFile === file.path"
                            @click="readBuildContextFile(file.path)"
                          >
                            <v-list-item-title class="object-name">{{ file.path }}</v-list-item-title>
                            <v-list-item-subtitle>{{ file.size }} bytes</v-list-item-subtitle>
                          </v-list-item>
                          <v-list-item v-if="!buildContextFiles.length">
                            <v-list-item-title class="text-grey">{{ t('containerImages.empty.buildContextFiles') }}</v-list-item-title>
                          </v-list-item>
                        </v-list>
                      </v-col>
                      <v-col cols="12" md="8">
                        <v-row dense>
                          <v-col cols="12" md="6">
                            <v-text-field v-model="selectedBuildContextFile" :label="t('containerImages.fields.fileName')" variant="outlined" density="comfortable"/>
                          </v-col>
                          <v-col cols="12" md="3">
                            <v-text-field v-model="buildContextFileVersion" :label="t('containerImages.fields.version')" variant="outlined" density="comfortable"/>
                          </v-col>
                          <v-col cols="12" md="3">
                            <v-text-field v-model="buildContextFileCommitMessage" :label="t('containerImages.fields.commitMessage')" variant="outlined" density="comfortable"/>
                          </v-col>
                          <v-col cols="12">
                            <CodeEditor
                              v-model="buildContextFileContent"
                              :language="buildContextFileLanguage"
                              :label="t('containerImages.fields.fileContent')"
                              :height="260"
                            />
                          </v-col>
                        </v-row>
                        <v-btn
                          color="primary"
                          prepend-icon="mdi-source-commit"
                          :disabled="!selectedBuildContext || !selectedBuildContextFile"
                          :loading="buildContextFileCommitLoading"
                          @click="commitBuildContextFile"
                        >
                          {{ t('containerImages.actions.commitFile') }}
                        </v-btn>
                        <v-btn
                          class="ml-2"
                          color="error"
                          variant="tonal"
                          prepend-icon="mdi-delete-outline"
                          :disabled="!selectedBuildContext || !selectedBuildContextFile"
                          :loading="buildContextFileDeleteLoading"
                          @click="deleteBuildContextFile"
                        >
                          {{ t('containerImages.actions.deleteFileVersion') }}
                        </v-btn>
                      </v-col>
                    </v-row>
                  </v-sheet>
                </v-col>
              </v-row>
            </v-window-item>
          </v-window>

          <v-table class="mt-4 sm-list-table" density="compact">
            <thead>
            <tr>
              <th class="text-left">{{ t('containerImages.filters.source') }}</th>
              <th class="text-left">{{ t('containerImages.fields.target') }}</th>
              <th class="text-left">{{ t('containerImages.fields.runner') }}</th>
              <th class="text-left">{{ t('common.fields.status') }}</th>
              <th class="text-left">{{ t('containerImages.fields.progress') }}</th>
              <th class="text-left">{{ t('common.fields.time') }}</th>
              <th class="text-left">{{ t('common.fields.actions') }}</th>
            </tr>
            </thead>
            <tbody>
            <tr v-for="task in buildTasks" :key="task.id">
              <td class="object-name">
                <template v-if="task.build_context && task.build_context_version">
                  {{ task.build_context.name }} / {{ task.build_context_version.version }}
                  <div class="text-caption text-grey">{{ task.build_context_version.commit_sha ? task.build_context_version.commit_sha.slice(0, 12) : '-' }}</div>
                </template>
                <template v-else>
                  {{ task.context_url }}
                </template>
                <div class="text-caption text-grey">{{ task.dockerfile || 'Dockerfile' }}</div>
              </td>
              <td>
                {{ task.target_repository }}:{{ task.target_tag }}
                <div class="text-caption text-grey">{{ task.architecture }}</div>
              </td>
              <td>
                {{ runnerText(task.runner) }}
                <div v-if="task.node_uuid" class="text-caption text-grey object-name">{{ task.node_uuid }}</div>
                <div v-if="task.group_id" class="text-caption text-grey">#{{ task.group_id }}</div>
              </td>
              <td>
                <v-chip :color="importStatusColor(task.status)" size="small" variant="tonal">
                  {{ task.status && buildStatusText[task.status] ? t(buildStatusText[task.status]) : (task.status || '-') }}
                </v-chip>
              </td>
              <td class="object-name">
                {{ taskProgressText(task) }}
                <span v-if="task.progress?.total">({{ task.progress.current }}/{{ task.progress.total }})</span>
                <div v-if="taskErrorText(task, 'api.containerImage.buildFailed')" class="text-error text-caption">{{ taskErrorText(task, 'api.containerImage.buildFailed') }}</div>
              </td>
              <td>
                {{ displayDateTime(task.created_at) }}
                <div v-if="task.finished_at" class="text-caption text-grey">{{ displayDateTime(task.finished_at) }}</div>
              </td>
              <td class="text-no-wrap">
                <v-tooltip :text="t('common.actions.detail')">
                  <template #activator="{ props }">
                    <v-btn
                      icon="mdi-information-outline"
                      size="small"
                      variant="text"
                      color="info"
                      v-bind="props"
                      data-test="container-image-build-task-detail"
                      @click="openBuildTaskDetail(task)"
                    />
                  </template>
                </v-tooltip>
                <v-tooltip v-if="task.status === 'failed'" :text="t('common.actions.retry')">
                  <template #activator="{ props }">
                    <v-btn
                      icon="mdi-refresh"
                      size="small"
                      variant="text"
                      color="primary"
                      :loading="retryingBuildTaskId === task.id"
                      v-bind="props"
                      @click="retryBuildTask(task)"
                    />
                  </template>
                </v-tooltip>
                <v-tooltip v-if="['pending', 'running'].includes(task.status || '')" :text="t('common.actions.cancel')">
                  <template #activator="{ props }">
                    <v-btn
                      icon="mdi-stop-circle-outline"
                      size="small"
                      variant="text"
                      color="warning"
                      :loading="cancelingBuildTaskId === task.id"
                      v-bind="props"
                      @click="cancelBuildTask(task)"
                    />
                  </template>
                </v-tooltip>
              </td>
            </tr>
            <tr v-if="!buildTasks.length">
              <td colspan="7" class="text-center py-6 text-grey">
                <StateIllustration name="no-scheduled-jobs" :width="108" />
                {{ t('containerImages.empty.buildTasks') }}
              </td>
            </tr>
            </tbody>
          </v-table>
        </v-card-text>
        <v-card-actions>
          <v-spacer/>
          <v-btn variant="text" @click="buildDialog = false">{{ t('common.actions.close') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <ContainerImagePushDialog
      v-model="pushDialog"
      :push-session="pushSession"
      :session-loading="pushSessionLoading"
      :revoking-session-id="revokingPushSessionId"
      :error-message="pushErrorMessage"
      @issue-session="createPushSession"
      @copy-command="copyText"
      @revoke-session="revokePushSession"
    />

    <v-dialog v-model="taskDetailDialog" max-width="760px">
      <v-card data-test="container-image-task-detail-dialog">
        <v-card-title class="d-flex align-center">
          <v-icon class="mr-2" color="info">mdi-information-outline</v-icon>
          {{ t('containerImages.sections.taskDetail') }}
          <v-spacer/>
          <v-btn icon="mdi-close" variant="text" @click="taskDetailDialog = false"/>
        </v-card-title>
        <v-card-text>
          <div v-if="taskDetailLoading" class="text-center py-8">
            <v-progress-circular indeterminate color="primary"/>
          </div>
          <v-table v-else-if="taskDetail" class="sm-list-table" density="compact">
            <tbody>
            <tr>
              <th class="text-left">{{ t('common.fields.type') }}</th>
              <td>{{ taskDetailType === 'build' ? t('containerImages.source.dockerBuild') : t('containerImages.source.publicPull') }}</td>
            </tr>
            <tr>
              <th class="text-left">ID</th>
              <td class="object-name">{{ taskDetail.id }}</td>
            </tr>
            <tr>
              <th class="text-left">{{ t('containerImages.filters.source') }}</th>
              <td class="object-name">
                <template v-if="taskDetailType === 'build'">
                  <span v-if="taskDetail.build_context && taskDetail.build_context_version">
                    {{ taskDetail.build_context.name }} / {{ taskDetail.build_context_version.version }}
                  </span>
                  <span v-else>{{ taskDetail.context_url || '-' }}</span>
                </template>
                <template v-else>{{ taskDetail.source_reference || '-' }}</template>
              </td>
            </tr>
            <tr>
              <th class="text-left">{{ t('containerImages.fields.target') }}</th>
              <td class="object-name">
                {{ taskDetail.target_repository || '-' }}:{{ taskDetail.target_tag || '-' }}
                <span v-if="taskDetail.architecture">({{ taskDetail.architecture }})</span>
              </td>
            </tr>
            <tr>
              <th class="text-left">{{ t('common.fields.status') }}</th>
              <td>{{ taskDetail.status || '-' }}</td>
            </tr>
            <tr>
              <th class="text-left">{{ t('containerImages.fields.progress') }}</th>
              <td class="object-name">{{ taskProgressText(taskDetail) }}</td>
            </tr>
            <tr v-if="taskErrorText(taskDetail, taskDetailType === 'build' ? 'api.containerImage.buildFailed' : 'api.containerImage.importFailed')">
              <th class="text-left">{{ t('common.fields.error') }}</th>
              <td class="object-name text-error">
                {{ taskErrorText(taskDetail, taskDetailType === 'build' ? 'api.containerImage.buildFailed' : 'api.containerImage.importFailed') }}
              </td>
            </tr>
            <tr>
              <th class="text-left">{{ t('common.fields.time') }}</th>
              <td>
                {{ displayDateTime(taskDetail.created_at) }}
                <div v-if="taskDetail.finished_at" class="text-caption text-grey">{{ displayDateTime(taskDetail.finished_at) }}</div>
              </td>
            </tr>
            <tr v-if="taskDetail.runner || taskDetail.node_uuid || taskDetail.group_id">
              <th class="text-left">{{ t('containerImages.fields.runner') }}</th>
              <td>
                {{ runnerText(taskDetail.runner) }}
                <div v-if="taskDetail.node_uuid" class="object-name text-caption text-grey">{{ taskDetail.node_uuid }}</div>
                <div v-if="taskDetail.group_id" class="text-caption text-grey">#{{ taskDetail.group_id }}</div>
              </td>
            </tr>
            </tbody>
          </v-table>
          <v-alert v-else type="info" variant="tonal" density="comfortable">
            {{ t('containerImages.empty.taskDetail') }}
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer/>
          <v-btn variant="text" @click="taskDetailDialog = false">{{ t('common.actions.close') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="detailDialog" max-width="1080px" scrollable aria-labelledby="image-detail-title">
      <v-card class="image-detail-dialog" data-test="container-image-detail-dialog">
        <header class="image-detail-header">
          <v-icon color="primary" size="24">mdi-package-variant-closed</v-icon>
          <div class="image-detail-title">
            <h2 id="image-detail-title">{{ detailImage?.repository }}:{{ detailImage?.tag }}</h2>
            <div v-if="detailImage?.digest" class="image-detail-digest">
              <code :title="detailImage.digest">{{ detailImage.digest.slice(0, 19) }}…</code>
              <v-btn icon="mdi-content-copy" variant="text" size="x-small" :aria-label="t('containerImages.actions.copyCommand')" @click="copyText(detailImage.digest)"/>
            </div>
          </div>
          <v-btn icon="mdi-refresh" variant="text" size="small" :loading="detailLoading" :aria-label="t('common.actions.refresh')" @click="refreshDetail()"/>
          <v-btn icon="mdi-close" variant="text" size="small" :aria-label="t('common.actions.close')" @click="detailDialog = false"/>
        </header>

        <v-card-text class="image-detail-body">
          <v-alert v-if="detailError" type="error" density="compact" variant="tonal">{{ detailError }}</v-alert>
          <div v-if="detailImage" class="image-detail-overview">
            <div><span>{{ t('containerImages.filters.architecture') }}</span><strong>{{ detailImage.architecture || '—' }}</strong></div>
            <div><span>{{ t('containerImages.detail.registrySize') }}</span><strong>{{ detailImage.digest ? formatBinaryBytes(detailImage.total_size || 0) : '—' }}</strong></div>
            <div><span>{{ t('common.fields.status') }}</span><v-chip :color="statusColor(detailImage.status)" size="small" variant="tonal">{{ statusText[detailImage.status] ? t(statusText[detailImage.status]) : detailImage.status }}</v-chip></div>
            <div><span>{{ t('containerImages.filters.source') }}</span><strong>{{ sourceText[detailImage.source_type] ? t(sourceText[detailImage.source_type]) : detailImage.source_type }}</strong></div>
            <div v-if="detailLayers?.created_at"><span>{{ t('containerImages.detail.imageCreated') }}</span><strong>{{ displayDateTime(detailLayers.created_at) }}</strong></div>
          </div>

          <div v-if="detailImage?.push_reference" class="image-detail-reference">
            <div><span>{{ t('containerImages.detail.registryReference') }}</span><code>{{ detailImage.push_reference }}</code></div>
            <v-btn variant="tonal" size="small" prepend-icon="mdi-content-copy" @click="copyText(detailImage.push_reference)">{{ t('containerImages.actions.copyCommand') }}</v-btn>
            <v-btn variant="tonal" color="primary" size="small" prepend-icon="mdi-key-variant" :disabled="detailImage.status !== 'ready' || !detailImage.digest" :loading="pullCredentialLoadingId === detailImage.id" @click="issuePullCredentials(detailImage)">{{ t('containerImages.actions.issuePullCredentials') }}</v-btn>
          </div>

          <div class="image-detail-columns">
            <section class="image-detail-panel image-detail-layer-panel" aria-labelledby="image-layer-title">
              <div class="image-detail-section-heading">
                <h3 id="image-layer-title">{{ t('containerImages.detail.layers') }} <span v-if="detailLayers?.status === 'ready'" class="image-detail-count">{{ detailLayers.layers.length }}</span></h3>
                <v-select v-if="detailPlatformItems.length > 1" :model-value="detailPlatform" :items="detailPlatformItems" variant="outlined" density="compact" hide-details :disabled="detailLoading" :aria-label="t('containerImages.filters.architecture')" class="image-detail-platform" @update:model-value="selectDetailPlatform"/>
              </div>
              <v-progress-linear v-if="detailLoading" indeterminate color="primary"/>
              <div v-else-if="detailLayers?.status === 'ready' && detailLayers.layers.length" class="image-detail-layer-table" tabindex="0" role="region" aria-labelledby="image-layer-title">
                <table>
                  <thead><tr><th scope="col">#</th><th scope="col">{{ t('containerImages.detail.instruction') }}</th><th scope="col" class="layer-size">{{ t('containerImages.detail.compressedSize') }}</th></tr></thead>
                  <tbody>
                    <tr v-for="layer in detailLayers.layers" :key="layer.index">
                      <td>{{ layer.index }}</td>
                      <td><span class="layer-command" :title="layer.command || layer.digest">{{ layer.command || layer.digest }}</span><code v-if="layer.command && layer.digest" class="layer-digest" :title="layer.digest">{{ layer.digest.slice(0, 19) }}…</code></td>
                      <td class="layer-size">{{ formatBinaryBytes(layer.size) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div v-else class="image-detail-empty">
                <v-icon size="30" color="medium-emphasis">mdi-layers-outline</v-icon>
                <span>{{ detailLayers?.status === 'ready' ? t('containerImages.detail.noLayers') : detailLayers?.status === 'error' ? t('containerImages.detail.layerError') : t('containerImages.detail.layersUnavailable') }}</span>
              </div>
            </section>

            <section class="image-detail-panel image-detail-scan-panel" aria-labelledby="image-scan-title">
              <div class="image-detail-section-heading">
                <h3 id="image-scan-title">{{ t('containerImages.scan.resultsTitle') }}</h3>
              </div>
              <template v-if="detailImage?.scan_status === 'completed'">
                <div class="image-detail-scan-total">
                  <v-icon :color="vulnerabilityCount(detailImage) ? 'warning' : 'success'" size="26">{{ vulnerabilityCount(detailImage) ? 'mdi-shield-alert-outline' : 'mdi-shield-check-outline' }}</v-icon>
                  <strong>{{ t('containerImages.scan.vulnerabilities', { count: vulnerabilityCount(detailImage) }) }}</strong>
                </div>
                <dl class="image-detail-scan-counts">
                  <div><dt>{{ t('containerImages.detail.severityCritical') }}</dt><dd class="text-error">{{ detailImage.critical_count ?? 0 }}</dd></div>
                  <div><dt>{{ t('containerImages.detail.severityHigh') }}</dt><dd class="text-warning">{{ detailImage.high_count ?? 0 }}</dd></div>
                  <div><dt>{{ t('containerImages.detail.severityMedium') }}</dt><dd>{{ detailImage.medium_count ?? 0 }}</dd></div>
                  <div><dt>{{ t('containerImages.detail.severityLow') }}</dt><dd>{{ detailImage.low_count ?? 0 }}</dd></div>
                </dl>
                <small v-if="detailImage.scan_timestamp">{{ displayDateTime(detailImage.scan_timestamp) }}</small>
              </template>
              <div v-else class="image-detail-empty">
                <v-progress-circular v-if="detailImage?.scan_status === 'running'" indeterminate size="28" color="primary"/>
                <v-icon v-else size="34" color="medium-emphasis">mdi-shield-search-outline</v-icon>
                <span>{{ t('containerImages.detail.scanStatus.' + (['running', 'failed', 'skipped'].includes(detailImage?.scan_status || '') ? detailImage?.scan_status : 'pending')) }}</span>
              </div>
              <v-btn v-if="detailImage" :disabled="detailImage.status !== 'ready' || !detailImage.digest || detailImage.scan_status === 'running'" :loading="scanningImageId === detailImage.id" size="small" color="primary" variant="tonal" prepend-icon="mdi-shield-search" @click="triggerImageScan(detailImage)">{{ t('containerImages.actions.scan') }}</v-btn>
            </section>
          </div>

          <p v-if="localizedDescription(detailImage)" class="image-detail-description">{{ localizedDescription(detailImage) }}</p>

          <details v-if="selectedImageDetail" class="image-detail-advanced" :key="selectedImageDetail.id">
            <summary>{{ t('containerImages.detail.advanced') }}</summary>
            <div class="image-detail-advanced-body">
              <div class="image-detail-edit">
                <v-text-field v-model="imageEditForm.name" :label="t('containerImages.fields.imageName')" variant="outlined" density="comfortable" hide-details="auto"/>
                <v-textarea v-model="imageEditForm.description" :label="t('containerImages.fields.description')" variant="outlined" density="comfortable" rows="2" hide-details="auto"/>
                <v-btn color="primary" variant="tonal" prepend-icon="mdi-content-save" :loading="imageEditLoading" data-test="container-image-save-metadata" @click="updateSelectedImage">{{ t('common.actions.save') }}</v-btn>
              </div>
              <div class="image-detail-advanced-actions">
                <v-btn color="error" variant="text" @click="deleteImage(selectedImageDetail)">{{ t('containerImages.actions.deleteImage') }}</v-btn>
                <v-btn variant="text" :loading="stsCredentialLoadingId === selectedImageDetail.id" @click="issueObjectStorageCredentials(selectedImageDetail)">{{ t('containerImages.actions.issueStsCredentials') }}</v-btn>
                <v-btn variant="text" :loading="immutableLoadingId === selectedImageDetail.id" @click="toggleImageImmutable(selectedImageDetail)">{{ selectedImageDetail.immutable ? t('containerImages.actions.unlockImmutable') : t('containerImages.actions.lockImmutable') }}</v-btn>
              </div>

              <template v-if="selectedImageDetail.source_type === 'manual' && selectedImageDetail.status === 'draft'">
                <v-divider/>
                <h4>{{ t('containerImages.detail.legacyArtifacts') }}</h4>
                <v-row dense>
                  <v-col cols="12" md="4"><v-select v-model="artifactForm.artifact_type" :items="translatedArtifactTypes" :label="t('containerImages.fields.artifactType')" variant="outlined" density="comfortable"/></v-col>
                  <v-col cols="12" md="8"><v-text-field v-model="artifactForm.media_type" label="Media Type" variant="outlined" density="comfortable"/></v-col>
                  <v-col cols="12" md="8"><v-file-input v-model="artifactForm.file" :label="t('containerImages.fields.artifactFile')" variant="outlined" density="comfortable" hide-details="auto" :disabled="uploading" show-size :error-messages="artifactErrors.file" @update:model-value="artifactErrors.file = []"/></v-col>
                  <v-col cols="12" md="4"><v-btn color="primary" prepend-icon="mdi-cloud-upload" :loading="uploading" :disabled="!artifactForm.file" @click="uploadArtifact">{{ t('common.actions.upload') }}</v-btn></v-col>
                  <v-col cols="12" v-if="uploading"><v-progress-linear v-model="uploadProgress" color="primary"/></v-col>
                </v-row>
              </template>
            </div>
          </details>
        </v-card-text>

        <v-card-actions class="image-detail-footer">
          <v-chip v-if="detailImage?.immutable" size="small" color="warning" variant="tonal">{{ t('containerImages.status.immutable') }}</v-chip>
          <v-spacer/>
          <v-btn variant="text" @click="detailDialog = false">{{ t('common.actions.close') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <RegistryAccountDialog
      v-model="registryAccountDialog"
      :edit-account="editingRegistryAccount"
      @saved="onRegistryAccountSaved"
    />

  </section>
</template>

<style scoped>
.image-detail-dialog { max-height: min(860px, calc(100dvh - 32px)); }
.image-detail-header { display: flex; align-items: center; gap: 12px; padding: 14px 20px; border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); }
.image-detail-title { flex: 1; min-width: 0; }
.image-detail-title h2 { margin: 0; font-size: 1rem; font-weight: 650; overflow-wrap: anywhere; }
.image-detail-digest { display: flex; align-items: center; gap: 5px; color: rgba(var(--v-theme-on-surface), .66); font-size: .75rem; }
.image-detail-body { display: grid; gap: 16px; min-width: 0; overscroll-behavior: contain; padding: 20px; }
.image-detail-overview { display: flex; align-items: start; flex-wrap: wrap; gap: 12px 28px; padding-bottom: 12px; border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); }
.image-detail-overview > div { display: grid; gap: 4px; min-width: 88px; }
.image-detail-overview span, .image-detail-reference span { color: rgba(var(--v-theme-on-surface), .66); font-size: .75rem; }
.image-detail-overview strong { font-size: .875rem; font-weight: 650; }
.image-detail-reference { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 12px; background: rgba(var(--v-theme-on-surface), .035); border-radius: 8px; }
.image-detail-reference > div { flex: 1 1 220px; min-width: 0; display: grid; gap: 4px; }
.image-detail-reference code { overflow-wrap: anywhere; font-size: .8rem; }
.image-detail-columns { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(235px, 1fr); gap: 18px; align-items: start; }
.image-detail-panel { min-width: 0; display: grid; gap: 12px; padding: 14px; border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); border-radius: 8px; }
.image-detail-section-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
.image-detail-section-heading h3 { margin: 0; font-size: .95rem; font-weight: 650; }
.image-detail-count { margin-inline-start: 5px; color: rgba(var(--v-theme-on-surface), .6); font-size: .8rem; }
.image-detail-platform { max-width: 190px; min-width: 135px; }
.image-detail-layer-table { max-block-size: 360px; max-inline-size: 100%; overflow: auto; overscroll-behavior: contain; }
.image-detail-layer-table table { width: 100%; border-collapse: separate; border-spacing: 0; min-width: 320px; font-size: .82rem; table-layout: fixed; }
.image-detail-layer-table th { position: sticky; inset-block-start: 0; z-index: 1; background: rgb(var(--v-theme-surface)); color: rgba(var(--v-theme-on-surface), .68); text-align: start; font-weight: 500; }
.image-detail-layer-table th, .image-detail-layer-table td { padding: 9px 6px; border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); vertical-align: top; }
.image-detail-layer-table th:first-child { width: 30px; }
.image-detail-layer-table th:last-child { width: 110px; }
.image-detail-layer-table .layer-size { text-align: end; white-space: nowrap; }
.layer-command, .layer-digest { display: block; max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.layer-command { font-family: ui-monospace, monospace; }
.layer-digest { font-size: .72rem; color: rgba(var(--v-theme-on-surface), .58); margin-top: 4px; }
.image-detail-empty { min-height: 100px; display: grid; justify-items: center; align-content: center; gap: 10px; color: rgba(var(--v-theme-on-surface), .62); font-size: .82rem; text-align: center; }
.image-detail-scan-total { display: flex; align-items: center; gap: 8px; }
.image-detail-scan-counts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 0; }
.image-detail-scan-counts > div { border-radius: 6px; background: rgba(var(--v-theme-on-surface), .035); padding: 8px; }
.image-detail-scan-counts dt { font-size: .75rem; color: rgba(var(--v-theme-on-surface), .64); }
.image-detail-scan-counts dd { margin: 2px 0 0; font-size: 1rem; font-weight: 650; }
.image-detail-description { color: rgba(var(--v-theme-on-surface), .66); font-size: .83rem; margin: 0; overflow-wrap: anywhere; }
.image-detail-advanced { border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); padding-top: 12px; }
.image-detail-advanced summary { cursor: pointer; font-size: .85rem; color: rgba(var(--v-theme-on-surface), .72); }
.image-detail-advanced-body { display: grid; gap: 12px; padding-top: 14px; }
.image-detail-edit { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) auto; gap: 12px; align-items: start; }
.image-detail-advanced-actions { display: flex; flex-wrap: wrap; gap: 4px; }
.image-detail-footer { padding: 8px 20px; border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); }
@media (max-width: 760px) {
  .image-detail-columns, .image-detail-edit { grid-template-columns: 1fr; }
  .image-detail-header, .image-detail-body { padding: 12px; }
  .image-detail-overview { gap: 12px 18px; }
  .image-detail-reference > div { flex-basis: 100%; }
  .image-detail-layer-table { max-block-size: 300px; }
}
.container-images-page {
  min-height: calc(100dvh - 64px - 48px);
}

.container-images-actions {
  flex-wrap: wrap;
}

.container-images-toolbar {
  flex-wrap: wrap;
}

.container-images-filter {
  min-width: 170px;
  flex: 0 1 190px;
}

/*
 * 表格需要 1080px 才能完整展示列，窄屏由这一层横向滚动承载；
 * 不能把滚动容器换成 max-width 裁剪，否则右侧列在平板上不可达。
 */
.container-images-table {
  width: 100%;
  min-width: 0;
}

.container-images-table :deep(.v-table) {
  width: 100%;
  min-width: 0;
}

.container-images-table :deep(.v-table__wrapper) {
  overflow-x: auto;
}

.container-images-table :deep(.v-table__wrapper > table) {
  width: 100%;
  min-width: 880px;
}

.container-images-table__actions {
  display: inline-flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}

.object-name {
  max-width: 240px;
  word-break: break-all;
}

.digest-line {
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.credential-box,
.command-sheet pre {
  max-height: 320px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-all;
  font-size: 12px;
}

.context-summary {
  min-height: 56px;
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  color: rgba(var(--v-theme-on-surface), 0.78);
}

.context-tool {
  padding: 16px;
  min-height: 100%;
}

.context-tool__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  margin-bottom: 12px;
}

.context-file-list {
  max-height: 360px;
  overflow: auto;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.dockerfile-editor :deep(textarea) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 13px;
  line-height: 1.55;
}

@media screen and (max-width: 960px) {
  .container-images-page {
    min-height: 0;
  }
}

@media screen and (max-width: 760px) {
  .container-images-actions,
  .container-images-actions > .v-btn {
    width: 100%;
  }

  .container-images-toolbar {
    align-items: stretch;
    flex-direction: column;
  }

  .container-images-filter {
    min-width: 0;
    width: 100%;
    flex-basis: auto;
  }
}
</style>
