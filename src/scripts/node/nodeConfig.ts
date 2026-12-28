import JSZip from 'jszip'
import {saveAs} from 'file-saver'

export interface NodeSafeConfig {
  system_operation: boolean
  execute_command: boolean
  connect_terminal: boolean
  download_file: boolean
  process_list: boolean
  process_kill: boolean
  load_plugins: boolean
  load_plugin_dependencies: boolean
  allow_plugin_sandbox_disable: boolean
  file_manager: boolean
  file_manager_read: boolean
  file_manager_write: boolean
  file_manager_delete: boolean
  file_manager_chmod: boolean
  file_manager_upload: boolean
  docker_manager: boolean
  docker_image_manage: boolean
  docker_container_manage: boolean
  docker_network_manage: boolean
  docker_volume_manage: boolean
  docker_config_manage: boolean
  docker_compose_manage: boolean
  file_manager_root: string
  allow_custom_file_manager_root: boolean
  allow_file_manager_host_path: boolean
  allow_unknown_ssh_host: boolean
  allow_custom_download_path: boolean
  allow_custom_exec_path: boolean
}
export type NodeSafeConfigKey = keyof NodeSafeConfig
export type BooleanNodeSafeConfigKey = {
  [K in keyof NodeSafeConfig]: NodeSafeConfig[K] extends boolean ? K : never
}[keyof NodeSafeConfig]
export interface DockerSafeConfigOption {
  key: BooleanNodeSafeConfigKey
  labelKey: string
  descriptionKey: string
  color: string
  requires?: BooleanNodeSafeConfigKey
}
interface NodeData {
  node_uuid?: string
  uuid?: string
  node_name?: string
  nodeName?: string
  name?: string
  node_token?: string
  nodeToken?: string
  token?: string
  config_toml?: string
}
interface NormalizedNodeData {
  node_uuid: string
  node_name: string
  node_token: string
  config_toml?: string
}
interface NodeConfigPackOptions {
  t?: TranslateFn | null
  fileName?: string
  panelCaPem?: string
}
type TranslateFn = (key: string) => string

export type SafeConfigPresetKey = 'minimal' | 'standard_ops' | 'docker_host' | 'custom'

export const DEFAULT_SAFE_CONFIG: NodeSafeConfig = {
  system_operation: false,
  execute_command: false,
  connect_terminal: false,
  download_file: false,
  process_list: true,
  process_kill: false,
  load_plugins: false,
  load_plugin_dependencies: false,
  allow_plugin_sandbox_disable: false,
  file_manager: true,
  file_manager_read: true,
  file_manager_write: false,
  file_manager_delete: false,
  file_manager_chmod: false,
  file_manager_upload: false,
  docker_manager: false,
  docker_image_manage: false,
  docker_container_manage: false,
  docker_network_manage: false,
  docker_volume_manage: false,
  docker_config_manage: false,
  docker_compose_manage: false,
  file_manager_root: 'data/file_manager',
  allow_custom_file_manager_root: false,
  allow_file_manager_host_path: false,
  allow_unknown_ssh_host: false,
  allow_custom_download_path: false,
  allow_custom_exec_path: false
}

export const SAFE_CONFIG_PRESETS: Record<Exclude<SafeConfigPresetKey, 'custom'>, NodeSafeConfig> = {
  minimal: { ...DEFAULT_SAFE_CONFIG },
  standard_ops: {
    ...DEFAULT_SAFE_CONFIG,
    execute_command: true,
    connect_terminal: true,
    download_file: true,
    process_kill: true,
    file_manager_write: true,
    file_manager_upload: true,
  },
  docker_host: {
    ...DEFAULT_SAFE_CONFIG,
    docker_manager: true,
    docker_image_manage: true,
    docker_container_manage: true,
    docker_network_manage: true,
    docker_volume_manage: true,
  },
}

export function applySafeConfigPreset(preset: Exclude<SafeConfigPresetKey, 'custom'>): NodeSafeConfig {
  return normalizeSafeConfig(SAFE_CONFIG_PRESETS[preset])
}

export function detectSafeConfigPreset(config: Partial<NodeSafeConfig>): SafeConfigPresetKey {
  const normalized = normalizeSafeConfig(config)
  for (const key of ['minimal', 'standard_ops', 'docker_host'] as const) {
    const preset = SAFE_CONFIG_PRESETS[key]
    const allMatch = (Object.keys(preset) as NodeSafeConfigKey[]).every(
      (field) => normalized[field] === preset[field],
    )
    if (allMatch) return key
  }
  return 'custom'
}

export interface SafeConfigGroup {
  key: string
  labelKey: string
  options: SafeConfigOption[]
}

export interface SafeConfigOption {
  key: BooleanNodeSafeConfigKey
  labelKey: string
  descriptionKey: string
  color: string
  requires?: BooleanNodeSafeConfigKey
  danger?: boolean
}

export interface StringSafeConfigOption {
  key: 'file_manager_root'
  labelKey: string
  descriptionKey: string
  type: 'string'
  requires?: BooleanNodeSafeConfigKey
}

export const SAFE_CONFIG_GROUPS: SafeConfigGroup[] = [
  {
    key: 'system',
    labelKey: 'node.safeConfig.groups.system',
    options: [
      { key: 'system_operation', labelKey: 'node.safeConfig.systemOperation.label', descriptionKey: 'node.safeConfig.systemOperation.description', color: 'error', danger: true },
    ]
  },
  {
    key: 'command',
    labelKey: 'node.safeConfig.groups.command',
    options: [
      { key: 'execute_command', labelKey: 'node.safeConfig.executeCommand.label', descriptionKey: 'node.safeConfig.executeCommand.description', color: 'error', danger: true },
      { key: 'connect_terminal', labelKey: 'node.safeConfig.connectTerminal.label', descriptionKey: 'node.safeConfig.connectTerminal.description', color: 'error', danger: true },
      { key: 'allow_custom_exec_path', labelKey: 'node.safeConfig.allowCustomExecPath.label', descriptionKey: 'node.safeConfig.allowCustomExecPath.description', color: 'warning' },
    ]
  },
  {
    key: 'fileManager',
    labelKey: 'node.safeConfig.groups.fileManager',
    options: [
      { key: 'file_manager', labelKey: 'node.safeConfig.fileManager.label', descriptionKey: 'node.safeConfig.fileManager.description', color: 'primary' },
      { key: 'file_manager_read', labelKey: 'node.safeConfig.fileManagerRead.label', descriptionKey: 'node.safeConfig.fileManagerRead.description', color: 'primary', requires: 'file_manager' },
      { key: 'file_manager_write', labelKey: 'node.safeConfig.fileManagerWrite.label', descriptionKey: 'node.safeConfig.fileManagerWrite.description', color: 'warning', requires: 'file_manager' },
      { key: 'file_manager_delete', labelKey: 'node.safeConfig.fileManagerDelete.label', descriptionKey: 'node.safeConfig.fileManagerDelete.description', color: 'error', requires: 'file_manager' },
      { key: 'file_manager_chmod', labelKey: 'node.safeConfig.fileManagerChmod.label', descriptionKey: 'node.safeConfig.fileManagerChmod.description', color: 'warning', requires: 'file_manager' },
      { key: 'file_manager_upload', labelKey: 'node.safeConfig.fileManagerUpload.label', descriptionKey: 'node.safeConfig.fileManagerUpload.description', color: 'warning', requires: 'file_manager' },
      { key: 'allow_custom_file_manager_root', labelKey: 'node.safeConfig.allowCustomFileManagerRoot.label', descriptionKey: 'node.safeConfig.allowCustomFileManagerRoot.description', color: 'warning', requires: 'file_manager' },
      { key: 'allow_file_manager_host_path', labelKey: 'node.safeConfig.allowFileManagerHostPath.label', descriptionKey: 'node.safeConfig.allowFileManagerHostPath.description', color: 'error', requires: 'file_manager', danger: true },
    ]
  },
  {
    key: 'plugin',
    labelKey: 'node.safeConfig.groups.plugin',
    options: [
      { key: 'load_plugins', labelKey: 'node.safeConfig.loadPlugins.label', descriptionKey: 'node.safeConfig.loadPlugins.description', color: 'primary' },
      { key: 'load_plugin_dependencies', labelKey: 'node.safeConfig.loadPluginDependencies.label', descriptionKey: 'node.safeConfig.loadPluginDependencies.description', color: 'warning', requires: 'load_plugins' },
      { key: 'allow_plugin_sandbox_disable', labelKey: 'node.safeConfig.allowPluginSandboxDisable.label', descriptionKey: 'node.safeConfig.allowPluginSandboxDisable.description', color: 'error', requires: 'load_plugins', danger: true },
    ]
  },
  {
    key: 'process',
    labelKey: 'node.safeConfig.groups.process',
    options: [
      { key: 'process_list', labelKey: 'node.safeConfig.processList.label', descriptionKey: 'node.safeConfig.processList.description', color: 'primary' },
      { key: 'process_kill', labelKey: 'node.safeConfig.processKill.label', descriptionKey: 'node.safeConfig.processKill.description', color: 'error', danger: true },
    ]
  },
  {
    key: 'transfer',
    labelKey: 'node.safeConfig.groups.transfer',
    options: [
      { key: 'download_file', labelKey: 'node.safeConfig.downloadFile.label', descriptionKey: 'node.safeConfig.downloadFile.description', color: 'primary' },
      { key: 'allow_custom_download_path', labelKey: 'node.safeConfig.allowCustomDownloadPath.label', descriptionKey: 'node.safeConfig.allowCustomDownloadPath.description', color: 'warning' },
      { key: 'allow_unknown_ssh_host', labelKey: 'node.safeConfig.allowUnknownSshHost.label', descriptionKey: 'node.safeConfig.allowUnknownSshHost.description', color: 'error', danger: true },
    ]
  },
]

export const FILE_MANAGER_ROOT_OPTION: StringSafeConfigOption = {
  key: 'file_manager_root',
  labelKey: 'node.safeConfig.fileManagerRoot.label',
  descriptionKey: 'node.safeConfig.fileManagerRoot.description',
  type: 'string',
  requires: 'allow_custom_file_manager_root',
}

export const DOCKER_SAFE_CONFIG_OPTIONS: DockerSafeConfigOption[] = [
  {
    key: 'docker_manager',
    labelKey: 'node.safeConfig.dockerManager.label',
    descriptionKey: 'node.safeConfig.dockerManager.description',
    color: 'primary'
  },
  {
    key: 'docker_image_manage',
    labelKey: 'node.safeConfig.dockerImageManage.label',
    descriptionKey: 'node.safeConfig.dockerImageManage.description',
    color: 'warning',
    requires: 'docker_manager'
  },
  {
    key: 'docker_container_manage',
    labelKey: 'node.safeConfig.dockerContainerManage.label',
    descriptionKey: 'node.safeConfig.dockerContainerManage.description',
    color: 'warning',
    requires: 'docker_manager'
  },
  {
    key: 'docker_network_manage',
    labelKey: 'node.safeConfig.dockerNetworkManage.label',
    descriptionKey: 'node.safeConfig.dockerNetworkManage.description',
    color: 'warning',
    requires: 'docker_manager'
  },
  {
    key: 'docker_volume_manage',
    labelKey: 'node.safeConfig.dockerVolumeManage.label',
    descriptionKey: 'node.safeConfig.dockerVolumeManage.description',
    color: 'warning',
    requires: 'docker_manager'
  },
  {
    key: 'docker_config_manage',
    labelKey: 'node.safeConfig.dockerConfigManage.label',
    descriptionKey: 'node.safeConfig.dockerConfigManage.description',
    color: 'error',
    requires: 'docker_manager'
  },
  {
    key: 'docker_compose_manage',
    labelKey: 'node.safeConfig.dockerComposeManage.label',
    descriptionKey: 'node.safeConfig.dockerComposeManage.description',
    color: 'error',
    requires: 'docker_manager'
  },
]

export function createDefaultSafeConfig(overrides: Partial<NodeSafeConfig> = {}): NodeSafeConfig {
  return {...DEFAULT_SAFE_CONFIG, ...(overrides || {})}
}

export function normalizeSafeConfig(safeConfig: Partial<NodeSafeConfig> = DEFAULT_SAFE_CONFIG): NodeSafeConfig {
  const safe = createDefaultSafeConfig(safeConfig)
  if (!safe.docker_manager) {
    safe.docker_image_manage = false
    safe.docker_container_manage = false
    safe.docker_network_manage = false
    safe.docker_volume_manage = false
    safe.docker_config_manage = false
    safe.docker_compose_manage = false
  }
  if (!safe.file_manager) {
    safe.file_manager_read = false
    safe.file_manager_write = false
    safe.file_manager_delete = false
    safe.file_manager_chmod = false
    safe.file_manager_upload = false
    safe.allow_custom_file_manager_root = false
    safe.allow_file_manager_host_path = false
  }
  if (!safe.load_plugins) {
    safe.load_plugin_dependencies = false
    safe.allow_plugin_sandbox_disable = false
  }
  return safe
}

function getFallbackOrigin() {
  if (typeof window === 'undefined') return 'http://127.0.0.1:8000'
  return window.location.origin
}

function normalizeServerUrl(serverHost: string) {
  const fallbackOrigin = getFallbackOrigin()
  const raw = String(serverHost || fallbackOrigin).trim()

  try {
    if (/^https?:\/\//i.test(raw)) return new URL(raw)
    if (/^\/\//.test(raw) && typeof window !== 'undefined') {
      return new URL(`${window.location.protocol}${raw}`)
    }
    if (raw && !raw.startsWith('/')) {
      const protocol = typeof window !== 'undefined' ? window.location.protocol : 'http:'
      return new URL(`${protocol}//${raw}`)
    }
  } catch (e) {
    console.warn('Failed to resolve node service URL; using current page origin as configuration source', e)
  }

  return new URL(fallbackOrigin)
}

function tomlString(value: unknown) {
  return JSON.stringify(String(value ?? ''))
}

function tomlValue(value: unknown) {
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '0'
  return tomlString(value)
}

function normalizeNodeData(nodeData: NodeData = {}): NormalizedNodeData {
  return {
    node_uuid: nodeData.node_uuid || nodeData.uuid || '',
    node_name: nodeData.node_name || nodeData.nodeName || nodeData.name || '',
    node_token: nodeData.node_token || nodeData.nodeToken || nodeData.token || '',
    config_toml: nodeData.config_toml,
  }
}

export function resolveNodeServerConnection(serverHost: string) {
  const parsedUrl = normalizeServerUrl(serverHost)
  const enableSSL = parsedUrl.protocol === 'https:'
  const serverPort = Number(parsedUrl.port || (enableSSL ? 443 : 80))

  return {
    server_host: parsedUrl.hostname,
    server_port: serverPort,
    enable_SSL: enableSSL,
    origin: `${parsedUrl.protocol}//${parsedUrl.host}`
  }
}

function translateConfigComment(t: TranslateFn | null, key: string) {
  const i18nKey = `node.configGuide.configComments.${key}`
  return typeof t === 'function' ? t(i18nKey) : i18nKey
}

export function buildNodeConfig(
  serverHost: string,
  nodeData: NodeData,
  safeConfig: Partial<NodeSafeConfig> = DEFAULT_SAFE_CONFIG,
  t: TranslateFn | null = null
) {
  const server = resolveNodeServerConnection(serverHost)
  const node = normalizeNodeData(nodeData)
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(node.node_uuid)) throw new Error("Invalid node UUID")
  const safe = normalizeSafeConfig(safeConfig)
  const comment = (key: string) => translateConfigComment(t, key)

  return `[server]
# ${comment('serverHost')}
server_host = ${tomlString(server.server_host)}
# ${comment('serverPort')}
server_port = ${tomlValue(server.server_port)}
# ${comment('enableSsl')}
enable_SSL = ${tomlValue(server.enable_SSL)}
node_uuid = ${tomlString(node.node_uuid)}
# ${comment('clientName')}
client_name = ${tomlString(node.node_name)}
# ${comment('clientToken')}
client_token = ${tomlString(node.node_token)}
# ${comment('reconnect')}
re_connect = true

[safe]
# ${comment('systemOperation')}
system_operation = ${tomlValue(safe.system_operation)}
# ${comment('executeCommand')}
execute_command = ${tomlValue(safe.execute_command)}
# ${comment('connectTerminal')}
connect_terminal = ${tomlValue(safe.connect_terminal)}
# ${comment('downloadFile')}
download_file = ${tomlValue(safe.download_file)}
# ${comment('processList')}
process_list = ${tomlValue(safe.process_list)}
# ${comment('processKill')}
process_kill = ${tomlValue(safe.process_kill)}
# ${comment('loadPlugins')}
load_plugins = ${tomlValue(safe.load_plugins)}
# ${comment('loadPluginDependencies')}
load_plugin_dependencies = ${tomlValue(safe.load_plugin_dependencies)}
# ${comment('allowPluginSandboxDisable')}
allow_plugin_sandbox_disable = ${tomlValue(safe.allow_plugin_sandbox_disable)}
# ${comment('fileManager')}
file_manager = ${tomlValue(safe.file_manager)}
# ${comment('fileManagerRead')}
file_manager_read = ${tomlValue(safe.file_manager_read)}
# ${comment('fileManagerWrite')}
file_manager_write = ${tomlValue(safe.file_manager_write)}
# ${comment('fileManagerDelete')}
file_manager_delete = ${tomlValue(safe.file_manager_delete)}
# ${comment('fileManagerChmod')}
file_manager_chmod = ${tomlValue(safe.file_manager_chmod)}
# ${comment('fileManagerUpload')}
file_manager_upload = ${tomlValue(safe.file_manager_upload)}
# ${comment('dockerManager')}
docker_manager = ${tomlValue(safe.docker_manager)}
# ${comment('dockerImageManage')}
docker_image_manage = ${tomlValue(safe.docker_image_manage)}
# ${comment('dockerContainerManage')}
docker_container_manage = ${tomlValue(safe.docker_container_manage)}
# ${comment('dockerNetworkManage')}
docker_network_manage = ${tomlValue(safe.docker_network_manage)}
# ${comment('dockerVolumeManage')}
docker_volume_manage = ${tomlValue(safe.docker_volume_manage)}
# ${comment('dockerConfigManage')}
docker_config_manage = ${tomlValue(safe.docker_config_manage)}
# ${comment('dockerComposeManage')}
docker_compose_manage = ${tomlValue(safe.docker_compose_manage)}
# ${comment('fileManagerRoot')}
file_manager_root = ${tomlString(safe.file_manager_root)}
# ${comment('allowCustomFileManagerRoot')}
allow_custom_file_manager_root = ${tomlValue(safe.allow_custom_file_manager_root)}
# ${comment('allowFileManagerHostPath')}
allow_file_manager_host_path = ${tomlValue(safe.allow_file_manager_host_path)}
# ${comment('allowUnknownSshHost')}
allow_unknown_ssh_host = ${tomlValue(safe.allow_unknown_ssh_host)}
# ${comment('allowCustomDownloadPath')}
allow_custom_download_path = ${tomlValue(safe.allow_custom_download_path)}
# ${comment('allowCustomExecPath')}
allow_custom_exec_path = ${tomlValue(safe.allow_custom_exec_path)}
`
}

export function downloadNodeConfigFile(
  serverHost: string,
  nodeData: NodeData,
  safeConfig: Partial<NodeSafeConfig> = DEFAULT_SAFE_CONFIG,
  t: TranslateFn | null = null
) {
  const blob = new Blob([buildNodeConfig(serverHost, nodeData, safeConfig, t)], {type: 'text/plain;charset=utf-8'})
  saveAs(blob, 'config.toml')
}

export function downloadNodeConfigPack(
  serverHost: string,
  nodeDataList: NodeData[] = [],
  safeConfig: Partial<NodeSafeConfig> = DEFAULT_SAFE_CONFIG,
  options: NodeConfigPackOptions = {}
) {
  const zip = new JSZip()
  const t = options.t || null

  nodeDataList.forEach((item) => {
    const node = normalizeNodeData(item)
    const folderName = node.node_name || 'node'
    const indexFolder = zip.folder(folderName)
    const content = node.config_toml || buildNodeConfig(serverHost, node, safeConfig, t)
    indexFolder?.file('config.toml', content)
    if (options.panelCaPem) {
      indexFolder?.file('panel-ca.pem', options.panelCaPem)
    }
  })

  return zip.generateAsync({type: 'blob'}).then((content) => {
    saveAs(content, options.fileName || 'node-config-files.zip')
  })
}

export default {
  buildNodeConfig,
  createDefaultSafeConfig,
  SAFE_CONFIG_GROUPS,
  SAFE_CONFIG_PRESETS,
  FILE_MANAGER_ROOT_OPTION,
  DOCKER_SAFE_CONFIG_OPTIONS,
  applySafeConfigPreset,
  detectSafeConfigPreset,
  normalizeSafeConfig,
  downloadNodeConfigFile,
  downloadNodeConfigPack,
  resolveNodeServerConnection
}
