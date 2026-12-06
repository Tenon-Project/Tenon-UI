/**
 * WorkspaceFileToolCard 的展示模型。
 *
 * 承载会话工作区的"交付类"工具结果：`workspace_create` / `workspace_edit` /
 * `workspace_replace` / `workspace_pack` / `workspace_share`。它们的共同点是
 * 都产出（或指向）一个可下载的会话产物——卡片展示文件路径、大小等关键字段，
 * 并把下载/复制链接交给 `useToolActions` 的 `workspace-download` 动作执行。
 *
 * 这里只做数据装配，不解析 i18n 文案（组件层用 key 渲染），不做任何请求。
 */
import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { formatDuration, isRecord } from './toolCardUtils.ts'

type WorkspaceToolData = Record<string, any>

/** 交付动作类型；空串表示无法识别（退化展示）。 */
export type WorkspaceFileAction = 'created' | 'modified' | 'replaced' | 'packed' | 'shared' | ''

export interface WorkspaceFileShellModel {
  title: string
  name: string
  icon: string
  status: ToolStatus
  statusLabel: string
  tone: ToolTone
  riskLevel: string
  duration: string
  statusTone: 'success' | ''
  accentTone: 'success' | ''
  iconTone: 'success' | ''
}

export interface WorkspaceFileFieldModel {
  key: string
  labelKey: string
  value: string
  monospace?: boolean
}

export interface WorkspaceFileCardModel {
  shell: WorkspaceFileShellModel
  toolKey: string
  /** 动作类型，决定动作标签与图标。 */
  action: WorkspaceFileAction
  actionLabelKey: string
  /** 字段行（路径、大小、成员数、替换处数等）。 */
  fields: WorkspaceFileFieldModel[]
  /** 结果里自带的预签名下载链接（15 分钟有效）。 */
  downloadUrl: string
  /** 产物 ID；动作层可用它换新链接。 */
  artifactId: string
  fileName: string
  /** 链接有效期（秒），用于到期提示。 */
  expiresSeconds: number
  running: boolean
  failed: boolean
  error: string
}

/** 工具名 → 动作标签 i18n 键。 */
const ACTION_LABEL_KEYS: Record<string, string> = {
  workspace_create: 'agent.toolCard.workspace.actionCreated',
  workspace_edit: 'agent.toolCard.workspace.actionModified',
  workspace_replace: 'agent.toolCard.workspace.actionReplaced',
  workspace_pack: 'agent.toolCard.workspace.actionPacked',
  workspace_share: 'agent.toolCard.workspace.actionShared',
}

/** 工具名 → 卡片图标（Material Design Icons）。 */
const TOOL_ICONS: Record<string, string> = {
  workspace_create: 'mdi-file-plus-outline',
  workspace_edit: 'mdi-file-edit-outline',
  workspace_replace: 'mdi-file-replace-outline',
  workspace_pack: 'mdi-zip-box-outline',
  workspace_share: 'mdi-link-lock',
}

/** 工具名 → 结果里的动作类型（结果缺 action 字段时的兜底）。 */
const ACTION_FALLBACK: Record<string, WorkspaceFileAction> = {
  workspace_create: 'created',
  workspace_edit: 'modified',
  workspace_replace: 'replaced',
  workspace_pack: 'packed',
  workspace_share: 'shared',
}

/** 结果里的动作类型 → 兜底图标（识别不到工具名时用）。 */
const ACTION_ICON_FALLBACK: Record<WorkspaceFileAction, string> = {
  created: 'mdi-file-plus-outline',
  modified: 'mdi-file-edit-outline',
  replaced: 'mdi-file-replace-outline',
  packed: 'mdi-zip-box-outline',
  shared: 'mdi-link-lock',
  '': 'mdi-file-outline',
}

/** 字节数的展示格式；非正数返回空串（字段行直接隐藏）。 */
export function formatWorkspaceBytes(value: unknown): string {
  const size = Number(value)
  if (!Number.isFinite(size) || size <= 0) return ''
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`
  return `${(size / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

/** 工具结果可能包一层 data 信封；逐层展开。 */
function unwrapResult(record: Record<string, any>): Record<string, any> {
  let current = record
  for (let depth = 0; depth < 3 && isRecord(current?.data); depth += 1) {
    current = current.data
  }
  return current
}

/** 识别动作类型：优先结果里的 action，其次按工具名兜底。 */
function resolveAction(toolKey: string, result: Record<string, any>): WorkspaceFileAction {
  const raw = String(result.action || '')
  if (raw && raw in ACTION_ICON_FALLBACK) return raw as WorkspaceFileAction
  return ACTION_FALLBACK[toolKey] || ''
}

/**
 * 组装 WorkspaceFileToolCard 的展示模型。
 *
 * @param tool 渲染层传入的工具卡数据（`normalizeToolCall` 的产物）。
 * @returns 卡片模型；结果缺失时各字段为空串，组件按空态渲染。
 */
export function buildWorkspaceFileCardModel(tool: WorkspaceToolData): WorkspaceFileCardModel {
  const toolKey = String(tool?.key || tool?.tool_name || tool?.name || '')
  const result = unwrapResult(isRecord(tool?.resultRecord) ? tool.resultRecord : {})
  const status = String(tool?.status || 'idle') as ToolStatus
  const failed = status === 'failed'
  const running = status === 'running'
  const action = resolveAction(toolKey, result)
  const icon = TOOL_ICONS[toolKey] || ACTION_ICON_FALLBACK[action]

  const path = String(result.path || tool?.args?.path || '')
  const sizeLabel = formatWorkspaceBytes(result.size_bytes)
  const membersValue = Number(result.members)
  const replacementsValue = Number(result.replacements)
  const expiresValue = Number(result.download_url_expires_seconds ?? result.expires_seconds)

  const fields: WorkspaceFileFieldModel[] = []
  if (path) {
    fields.push({ key: 'path', labelKey: 'agent.toolCard.workspace.fieldPath', value: path, monospace: true })
  }
  if (sizeLabel) {
    fields.push({ key: 'size', labelKey: 'agent.toolCard.workspace.fieldSize', value: sizeLabel })
  }
  if (Number.isFinite(membersValue) && membersValue > 0) {
    fields.push({ key: 'members', labelKey: 'agent.toolCard.workspace.fieldMembers', value: String(membersValue) })
  }
  if (Number.isFinite(replacementsValue) && replacementsValue > 0) {
    fields.push({ key: 'replacements', labelKey: 'agent.toolCard.workspace.fieldReplacements', value: String(replacementsValue) })
  }

  return {
    shell: {
      title: String(tool?.title || toolKey || 'workspace'),
      name: toolKey,
      icon: icon || 'mdi-file-outline',
      status,
      statusLabel: '',
      tone: failed ? 'failed' : toolKey === 'workspace_share' ? 'read' : 'write',
      riskLevel: String(tool?.riskLevel || ''),
      duration: formatDuration(tool?.duration, tool?.duration_ms),
      statusTone: failed ? '' : status === 'completed' ? 'success' : '',
      accentTone: !failed && status === 'completed' && (result.download_url || result.url) ? 'success' : '',
      iconTone: !failed && status === 'completed' ? 'success' : '',
    },
    toolKey,
    action,
    actionLabelKey: ACTION_LABEL_KEYS[toolKey] || 'agent.toolCard.workspace.actionGeneric',
    fields,
    downloadUrl: String(result.download_url || result.url || ''),
    artifactId: String(result.artifact_id || ''),
    fileName: String(result.file_name || path.split('/').pop() || ''),
    expiresSeconds: Number.isFinite(expiresValue) ? expiresValue : 0,
    running,
    failed,
    error: String(tool?.error || result.error || ''),
  }
}
