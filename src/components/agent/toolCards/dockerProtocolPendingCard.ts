import type { ToolStatus, ToolTone } from './toolCardUtils.ts'
import { pickValue } from './toolCardUtils.ts'

type DockerProtocolPendingToolData = Record<string, any>

interface DockerProtocolPendingShellModel {
  title: string
  name: string
  icon: string
  status: ToolStatus
  statusLabel: string
  tone: ToolTone
  riskLevel?: string
  duration: string
}

interface DockerProtocolPendingCardModel {
  shell: DockerProtocolPendingShellModel
  node: string
  includeStopped: boolean
  includeStoppedText: string
  includeStoppedLabel: string
  protocolTitle: string
  phaseLabel: string
}

function phaseLabel(tool: DockerProtocolPendingToolData) {
  const phase = String(pickValue(
    tool.metadata?.display || {},
    ['phase_label', 'phase'],
    pickValue(tool.metadata || {}, ['phase_label', 'phase'], '等待节点结果'),
  ))
  return phase === '等待节点结果' || phase.startsWith('计划阶段 ') ? phase : `计划阶段 ${phase}`
}

function includeStopped(args: Record<string, any>) {
  return Boolean(pickValue(args, ['all', 'include_stopped', 'show_stopped'], true))
}

/** 将 list_containers 的 Docker 协议待接入回包规范化为独立 Docker 协议卡片模型。 */
export function buildDockerProtocolPendingCardModel(tool: DockerProtocolPendingToolData): DockerProtocolPendingCardModel {
  const args = tool.args || {}
  const result = tool.resultRecord || {}
  const stopped = includeStopped(args)

  return {
    shell: {
      title: String(tool.title || '列出容器'),
      name: String(tool.name || 'list_containers'),
      icon: String(tool.icon || 'mdi-cube-outline'),
      status: 'waiting_approval',
      statusLabel: '协议待接入',
      tone: 'read',
      riskLevel: '',
      duration: String(tool.duration || ''),
    },
    node: String(pickValue(result, ['node_name', 'hostname', 'node'], pickValue(args, ['node_uuid', 'node'], '-'))),
    includeStopped: stopped,
    includeStoppedText: stopped ? '是' : '否',
    includeStoppedLabel: '包含已停止容器',
    protocolTitle: 'Node WebSocket Docker 结果待回传（协议尚未接入）',
    phaseLabel: phaseLabel(tool),
  }
}
