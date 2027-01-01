import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import { nextTick, ref } from 'vue'

const mocks = vi.hoisted(() => ({
  listImages: vi.fn(),
  listImportTasks: vi.fn(),
  listBuildTasks: vi.fn(),
  getRegistryInfo: vi.fn(),
  getImageDetail: vi.fn(),
  createPushSession: vi.fn(),
  getPushSession: vi.fn(),
  createPullSession: vi.fn(),
  issueS3Credentials: vi.fn(),
  toggleImmutable: vi.fn(),
  syncPushedImage: vi.fn(),
  createImportTask: vi.fn(),
  updateImage: vi.fn(),
  getImportTask: vi.fn(),
  getBuildTask: vi.fn(),
  listPushSessions: vi.fn(),
  revokePushSession: vi.fn(),
  listBuildContexts: vi.fn(),
  listBuildContextVersions: vi.fn(),
  getBuildContextVersion: vi.fn(),
  updateBuildContext: vi.fn(),
  listBuildContextFiles: vi.fn(),
  listBuildTargetNodes: vi.fn(),
  listBuildTargetGroups: vi.fn(),
  createBuildTask: vi.fn(),
  retryBuildTask: vi.fn(),
  cancelBuildTask: vi.fn(),
  deleteBuildContext: vi.fn(),
  triggerScan: vi.fn(),
  getScanResults: vi.fn(),
  listRegistryAccounts: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}))

vi.mock('@/shared/api/container_images', () => ({
  default: {
    listImages: (...args: any[]) => mocks.listImages(...args),
    listImportTasks: (...args: any[]) => mocks.listImportTasks(...args),
    listBuildTasks: (...args: any[]) => mocks.listBuildTasks(...args),
    getRegistryInfo: (...args: any[]) => mocks.getRegistryInfo(...args),
    getImageDetail: (...args: any[]) => mocks.getImageDetail(...args),
    createPushSession: (...args: any[]) => mocks.createPushSession(...args),
    getPushSession: (...args: any[]) => mocks.getPushSession(...args),
    createPullSession: (...args: any[]) => mocks.createPullSession(...args),
    issueS3Credentials: (...args: any[]) => mocks.issueS3Credentials(...args),
    toggleImmutable: (...args: any[]) => mocks.toggleImmutable(...args),
    syncPushedImage: (...args: any[]) => mocks.syncPushedImage(...args),
    createImportTask: (...args: any[]) => mocks.createImportTask(...args),
    updateImage: (...args: any[]) => mocks.updateImage(...args),
    getImportTask: (...args: any[]) => mocks.getImportTask(...args),
    getBuildTask: (...args: any[]) => mocks.getBuildTask(...args),
    listPushSessions: (...args: any[]) => mocks.listPushSessions(...args),
    revokePushSession: (...args: any[]) => mocks.revokePushSession(...args),
    listBuildContexts: (...args: any[]) => mocks.listBuildContexts(...args),
    listBuildContextVersions: (...args: any[]) => mocks.listBuildContextVersions(...args),
    getBuildContextVersion: (...args: any[]) => mocks.getBuildContextVersion(...args),
    updateBuildContext: (...args: any[]) => mocks.updateBuildContext(...args),
    listBuildContextFiles: (...args: any[]) => mocks.listBuildContextFiles(...args),
    listBuildTargetNodes: (...args: any[]) => mocks.listBuildTargetNodes(...args),
    listBuildTargetGroups: (...args: any[]) => mocks.listBuildTargetGroups(...args),
    createBuildTask: (...args: any[]) => mocks.createBuildTask(...args),
    retryBuildTask: (...args: any[]) => mocks.retryBuildTask(...args),
    cancelBuildTask: (...args: any[]) => mocks.cancelBuildTask(...args),
    deleteBuildContext: (...args: any[]) => mocks.deleteBuildContext(...args),
    triggerScan: (...args: any[]) => mocks.triggerScan(...args),
    getScanResults: (...args: any[]) => mocks.getScanResults(...args),
    listRegistryAccounts: (...args: any[]) => mocks.listRegistryAccounts(...args),
  },
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: mocks.showSuccess,
    showError: mocks.showError,
    showWarning: vi.fn(),
  },
}))

vi.mock('@/scripts/utils/apiMessage', () => ({
  getApiMessage: () => 'api error',
}))

vi.mock('@/i18n', () => ({
  i18n: {
    global: {
      t: (key: string) => key,
      te: (_key: string) => false,
    },
  },
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ replace: vi.fn() }),
}))

vi.mock('@/shared/realtime/containerImageTaskStream', () => ({
  createContainerImageTaskStreamClient: () => ({
    onEvent: vi.fn(),
    connect: vi.fn(),
    close: vi.fn(),
  }),
}))

import ContainerImages from './ContainerImages.vue'

const readyImage = {
  id: 'image-1',
  repository: 'library/nginx',
  tag: 'latest',
  architecture: 'x86_64',
  status: 'ready',
  source_type: 'docker_push',
  artifact_count: 1,
  uploaded_artifact_count: 1,
  total_size: 1024,
  updated_at: '2026-07-03 08:00:00',
  immutable: false,
  push_reference: 'registry.local:5000/library/nginx:latest',
  artifacts: [],
  digest: 'sha256:' + 'a'.repeat(64),
  scan_status: 'completed',
  total_vulnerabilities: 3,
  high_count: 2,
  medium_count: 1,
  layer_info: {
    status: 'ready',
    selected_digest: 'sha256:' + 'a'.repeat(64),
    platforms: [],
    created_at: '2026-12-01T00:00:00Z',
    layers: [{ index: 0, digest: 'sha256:' + 'b'.repeat(64), size: 2415, command: 'COPY hello /', empty: false }],
  },
}

const buildContext = {
  id: 'context-1',
  name: 'sample-runtime',
  description: 'Sample image context',
  default_branch: 'main',
  default_dockerfile: 'Dockerfile',
  head_commit: 'abcdef1234567890',
}

const buildContextVersion = {
  id: 'version-1',
  version: 'v1',
  branch: 'main',
  dockerfile: 'Dockerfile',
  status: 'ready',
  commit_sha: 'abcdef1234567890',
}

const buildTask = {
  id: 'build-1',
  build_context: buildContext,
  build_context_version: buildContextVersion,
  target_repository: 'sample/runtime',
  target_tag: 'latest',
  architecture: 'x86_64',
  runner: 'panel',
  status: 'running',
  progress: { stage: 'building' },
  created_at: '2026-07-03 09:00:00',
}

const importTask = {
  id: 'import-1',
  source_reference: 'nginx:latest',
  target_repository: 'library/nginx',
  target_tag: 'latest',
  status: 'running',
  progress: { stage: 'pulling' },
  created_at: '2026-07-03 09:00:00',
}

const stubs = {
  'v-alert': { template: '<div class="v-alert"><slot /></div>' },
  'v-card': { template: '<div><slot /></div>' },
  'v-card-title': { template: '<div><slot /></div>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-btn': { emits: ['click'], template: '<button @click="$emit(\'click\')"><slot /></button>' },
  'v-icon': { template: '<span><slot /></span>' },
  'v-dialog': {
    props: ['modelValue', 'value'],
    template: '<div><slot v-if="modelValue || value" /></div>',
  },
  'v-row': { template: '<div><slot /></div>' },
  'v-col': { template: '<div><slot /></div>' },
  'v-text-field': { template: '<input />' },
  'v-textarea': { template: '<textarea />' },
  'v-select': { template: '<select />' },
  'v-table': { template: '<table><slot /></table>' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-progress-circular': { template: '<div />' },
  'v-tooltip': { template: '<span><slot name="activator" :props="{}" /></span>' },
  'v-sheet': { template: '<div><slot /></div>' },
  'v-tabs': { template: '<div><slot /></div>' },
  'v-tab': { template: '<div><slot /></div>' },
  'v-window': { template: '<div><slot /></div>' },
  'v-window-item': { template: '<div><slot /></div>' },
  'v-file-input': { template: '<input type="file" />' },
  'v-pagination': { template: '<div />' },
  'v-menu': {
    setup() {
      const open = ref(false)
      return {
        open,
        toggle: () => {
          open.value = !open.value
        },
      }
    },
    template: '<div><slot name="activator" :props="{ onClick: toggle }" /><div v-if="open"><slot /></div></div>',
  },
  'v-list': { template: '<div><slot /></div>' },
  'v-list-item': {
    props: ['disabled'],
    emits: ['click'],
    template: '<div role="menuitem" :aria-disabled="disabled ? \'true\' : undefined" @click="!disabled && $emit(\'click\')"><slot /></div>',
  },
  'v-list-item-title': { template: '<div><slot /></div>' },
  'v-divider': { template: '<hr />' },
  'v-spacer': { template: '<div />' },
}

async function flushAsync() {
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
}

describe('ContainerImages', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset?.())
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    })
    mocks.listImages.mockResolvedValue({ data: { list: [], maxPage: 1, currentPage: 1 } })
    mocks.listImportTasks.mockResolvedValue({ data: { list: [], maxPage: 1, currentPage: 1 } })
    mocks.listBuildTasks.mockResolvedValue({ data: { list: [], maxPage: 1, currentPage: 1 } })
    mocks.getRegistryInfo.mockResolvedValue({
      data: {
        registry_url: 'http://registry.local',
        registry_host: 'registry.local:5000',
        auth_configured: false,
        commands: [],
      },
    })
    mocks.getImageDetail.mockResolvedValue({ data: { ...readyImage } })
    mocks.createPushSession.mockResolvedValue({ data: { id: 'session-1', username: 'u', status: 'active', expires_at: 'now', repository: '', auto_scope: true } })
    mocks.getPushSession.mockResolvedValue({ data: { id: 'session-1', username: 'u', status: 'active', expires_at: 'now', repository: '', auto_scope: true } })
    mocks.createPullSession.mockResolvedValue({
      data: {
        username: 'pull-user',
        password: 'pull-password',
        registry_host: 'registry.local:5000',
        image: 'registry.local:5000/library/nginx:latest',
      },
    })
    mocks.issueS3Credentials.mockResolvedValue({
      data: {
        endpoint: 'http://s3.local:9000',
        bucket: 'file-distribution',
        prefix: 'container-images/image-1/',
        mode: 'download',
        expires: 3600,
        credentials: {
          access_key: 'ak',
          secret_key: 'sk',
          session_token: 'token',
        },
      },
    })
    mocks.toggleImmutable.mockResolvedValue({ data: { ...readyImage, immutable: true } })
    mocks.syncPushedImage.mockResolvedValue({ data: {} })
    mocks.createImportTask.mockResolvedValue({ data: {} })
    mocks.updateImage.mockResolvedValue({ data: { ...readyImage, description: 'updated' } })
    mocks.getImportTask.mockResolvedValue({ data: { ...importTask } })
    mocks.getBuildTask.mockResolvedValue({ data: { ...buildTask } })
    mocks.listPushSessions.mockResolvedValue({
      data: {
        list: [{
          id: 'session-1',
          repository: 'library/nginx',
          tag: 'latest',
          architecture: 'x86_64',
          status: 'active',
          username: 'push-user',
          expires_at: '2026-07-03 10:00:00',
        }],
      },
    })
    mocks.revokePushSession.mockResolvedValue({ data: {} })
    mocks.listBuildContexts.mockResolvedValue({ data: { list: [buildContext], maxPage: 1, currentPage: 1 } })
    mocks.listBuildContextVersions.mockResolvedValue({ data: { list: [buildContextVersion], maxPage: 1, currentPage: 1 } })
    mocks.getBuildContextVersion.mockResolvedValue({ data: { ...buildContextVersion, download_url: 'https://example.test/context.tar' } })
    mocks.updateBuildContext.mockResolvedValue({ data: { ...buildContext, description: 'updated context' } })
    mocks.listBuildContextFiles.mockResolvedValue({ data: { files: [{ path: 'Dockerfile', size: 128 }] } })
    mocks.listBuildTargetNodes.mockResolvedValue({ data: [] })
    mocks.listBuildTargetGroups.mockResolvedValue({ data: [] })
    mocks.createBuildTask.mockResolvedValue({ data: {} })
    mocks.retryBuildTask.mockResolvedValue({ data: {} })
    mocks.cancelBuildTask.mockResolvedValue({ data: {} })
    mocks.deleteBuildContext.mockResolvedValue({ data: {} })
    mocks.triggerScan.mockResolvedValue({ data: {} })
    mocks.getScanResults.mockResolvedValue({ data: { vulnerabilities: [] } })
    mocks.listRegistryAccounts.mockResolvedValue({ data: { list: [], maxPage: 1, currentPage: 1 } })
  })

  it('automatically issues a temporary scoped credential when opening the push dialog', async () => {
    const wrapper = shallowMount(ContainerImages, {
      global: {
        stubs,
      },
    })

    await flushAsync()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    await wrapper.findAll('button').find((node) => node.text().includes('containerImages.source.dockerPush'))?.trigger('click')
    await nextTick()

    const pushDialog = wrapper.findComponent({ name: 'ContainerImagePushDialog' })
    expect(pushDialog.exists()).toBe(true)
    expect(pushDialog.props('modelValue')).toBe(true)
    expect(mocks.createPushSession).toHaveBeenCalledWith({ auto_scope: true })
    expect(pushDialog.props('pushSession')).toEqual(expect.objectContaining({ id: 'session-1', auto_scope: true }))
    expect(mocks.listPushSessions).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('issues pull credentials from the image list and copies docker commands', async () => {
    mocks.listImages.mockResolvedValue({ data: { list: [readyImage], maxPage: 1, currentPage: 1 } })
    const wrapper = shallowMount(ContainerImages, {
      global: {
        stubs,
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    await wrapper.get('[data-test="container-image-more-actions"]').trigger('click')
    await nextTick()
    await wrapper.get('[data-test="container-image-action-pull-cred"]').trigger('click')
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.createPullSession).toHaveBeenCalledWith({
      image_id: 'image-1',
      expires: 3600,
    })
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      "printf '%s\\n' 'pull-password' | docker login 'registry.local:5000' -u 'pull-user' --password-stdin\n"
      + 'docker pull registry.local:5000/library/nginx:latest',
    )
    expect(mocks.showSuccess).toHaveBeenCalledWith(null, 'containerImages.messages.pullCredentialsIssued')
  })

  it('toggles immutable tags from the image list', async () => {
    mocks.listImages.mockResolvedValue({ data: { list: [readyImage], maxPage: 1, currentPage: 1 } })
    const wrapper = shallowMount(ContainerImages, {
      global: {
        stubs,
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    await wrapper.get('[data-test="container-image-more-actions"]').trigger('click')
    await nextTick()
    await wrapper.get('[data-test="container-image-action-immutable"]').trigger('click')
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.toggleImmutable).toHaveBeenCalledWith('image-1', { immutable: true })
    expect(mocks.showSuccess).toHaveBeenCalledWith(null, 'containerImages.messages.imageImmutableEnabled')
  })

  it('issues object storage credentials from image detail', async () => {
    mocks.listImages.mockResolvedValue({ data: { list: [readyImage], maxPage: 1, currentPage: 1 } })
    const wrapper = shallowMount(ContainerImages, {
      global: {
        stubs,
      },
    })

    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    await wrapper.findAll('button')
      .find((node) => node.text().includes('common.actions.detail'))
      ?.trigger('click')
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()

    await wrapper.findAll('button')
      .find((node) => node.text().includes('containerImages.actions.issueStsCredentials'))
      ?.trigger('click')
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(mocks.getImageDetail).toHaveBeenCalledWith('image-1', { include_layers: true })
    expect(mocks.issueS3Credentials).toHaveBeenCalledWith({
      image_id: 'image-1',
      mode: 'download',
      expires: 3600,
    })
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('AWS_ACCESS_KEY_ID=ak'))
    expect(mocks.showSuccess).toHaveBeenCalledWith(null, 'containerImages.messages.stsCredentialsIssued')
  })

  it('revokes the currently issued push session without querying historical sessions', async () => {
    const wrapper = shallowMount(ContainerImages, {
      global: {
        stubs,
      },
    })

    await flushAsync()

    await wrapper.findAll('button')
      .find((node) => node.text().includes('containerImages.source.dockerPush'))
      ?.trigger('click')
    await flushAsync()

    const pushDialog = wrapper.findComponent({ name: 'ContainerImagePushDialog' })
    expect(mocks.listPushSessions).not.toHaveBeenCalled()
    expect(pushDialog.props('pushSession')).toEqual(expect.objectContaining({ id: 'session-1', status: 'active' }))

    pushDialog.vm.$emit('revoke-session', { id: 'session-1' })
    await flushAsync()

    expect(mocks.revokePushSession).toHaveBeenCalledWith('session-1')
    expect(mocks.showSuccess).toHaveBeenCalledWith(null, 'containerImages.messages.pushSessionRevoked')
    wrapper.unmount()
  })

  it('updates image metadata from the detail dialog', async () => {
    mocks.listImages.mockResolvedValue({ data: { list: [readyImage], maxPage: 1, currentPage: 1 } })
    const wrapper = shallowMount(ContainerImages, {
      global: {
        stubs,
      },
    })

    await flushAsync()

    await wrapper.findAll('button')
      .find((node) => node.text().includes('common.actions.detail'))
      ?.trigger('click')
    await flushAsync()

    await wrapper.find('[data-test="container-image-save-metadata"]').trigger('click')
    await flushAsync()

    expect(mocks.updateImage).toHaveBeenCalledWith('image-1', { name: '', description: '' })
    expect(mocks.showSuccess).toHaveBeenCalledWith(null, 'containerImages.messages.imageUpdated')
  })

  it('shows verified layer instructions and vulnerability summary without raw storage fields', async () => {
    mocks.listImages.mockResolvedValue({ data: { list: [readyImage], maxPage: 1, currentPage: 1 } })
    const wrapper = shallowMount(ContainerImages, { global: { stubs } })
    await flushAsync()
    await wrapper.findAll('button').find(node => node.text().includes('common.actions.detail'))?.trigger('click')
    await flushAsync()
    const detail = wrapper.get('[data-test="container-image-detail-dialog"]')
    expect(detail.text()).toContain('COPY hello /')
    expect(detail.text()).toContain('containerImages.detail.severityHigh')
    expect(detail.text()).not.toContain('containerImages.fields.objectPath')
    expect(detail.text()).not.toContain('containerImages.fields.artifactFile')
    expect(detail.get('details').attributes('open')).toBeUndefined()
    wrapper.unmount()
  })

  it('opens import task detail from the pull dialog', async () => {
    const wrapper = shallowMount(ContainerImages, {
      global: {
        stubs,
      },
    })

    await flushAsync()

    expect(wrapper.findAll('button').filter(node => node.text().includes('containerImages.actions.publicPull'))).toHaveLength(1)
    expect(wrapper.findAll('button').some(node => node.text().includes('containerImages.actions.add'))).toBe(false)
    await wrapper.findAll('button')
      .find((node) => node.text().includes('containerImages.actions.publicPull'))
      ?.trigger('click')
    await flushAsync()

    const pullDialog = wrapper.findComponent({ name: 'ContainerImagePullDialog' })
    pullDialog.vm.$emit('detail', { id: 'import-1' })
    await flushAsync()

    expect(mocks.getImportTask).toHaveBeenCalledWith('import-1')
    expect(wrapper.find('[data-test="container-image-task-detail-dialog"]').exists()).toBe(true)
  })

  it('opens build task detail from the build task list', async () => {
    mocks.listBuildTasks.mockResolvedValue({ data: { list: [buildTask], maxPage: 1, currentPage: 1 } })
    const wrapper = shallowMount(ContainerImages, {
      global: {
        stubs,
      },
    })

    await flushAsync()

    await wrapper.findAll('button')
      .find((node) => node.text().includes('containerImages.actions.dockerBuild'))
      ?.trigger('click')
    await flushAsync()

    await wrapper.find('[data-test="container-image-build-task-detail"]').trigger('click')
    await flushAsync()

    expect(mocks.getBuildTask).toHaveBeenCalledWith('build-1')
    expect(wrapper.find('[data-test="container-image-task-detail-dialog"]').exists()).toBe(true)
  })

  it('renders task completion timestamps in the browser time zone', async () => {
    const rawFinishedAt = '2026-07-03T10:00:00Z'
    mocks.listBuildTasks.mockResolvedValue({
      data: { list: [{ ...buildTask, finished_at: rawFinishedAt }], maxPage: 1, currentPage: 1 },
    })
    const wrapper = shallowMount(ContainerImages, {
      global: { stubs },
    })

    await flushAsync()
    await wrapper.findAll('button')
      .find((node) => node.text().includes('containerImages.actions.dockerBuild'))
      ?.trigger('click')
    await flushAsync()

    expect(wrapper.text()).toContain('2026')
    expect(wrapper.text()).not.toContain(rawFinishedAt)
  })

  it('loads build context version detail and updates selected context', async () => {
    const wrapper = shallowMount(ContainerImages, {
      global: {
        stubs,
      },
    })

    await flushAsync()

    await wrapper.findAll('button')
      .find((node) => node.text().includes('containerImages.actions.dockerBuild'))
      ?.trigger('click')
    await flushAsync()

    expect(mocks.listBuildContexts).toHaveBeenCalledWith(expect.objectContaining({ summary: true }))
    expect(mocks.listBuildContextVersions).toHaveBeenCalledWith('context-1', expect.objectContaining({ summary: true }))
    expect(mocks.getBuildContextVersion).toHaveBeenCalledWith('context-1', 'version-1', { include_url: true })

    await wrapper.find('[data-test="container-image-save-context"]').trigger('click')
    await flushAsync()

    expect(mocks.updateBuildContext).toHaveBeenCalledWith('context-1', expect.objectContaining({
      name: 'sample-runtime',
      default_branch: 'main',
      default_dockerfile: 'Dockerfile',
    }))
    expect(mocks.showSuccess).toHaveBeenCalledWith(null, 'containerImages.messages.buildContextUpdated')
  })
})
