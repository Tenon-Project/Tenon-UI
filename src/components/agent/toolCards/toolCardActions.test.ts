/**
 * 工具卡动作契约。
 *
 * 覆盖三层：
 * - 动作载荷构造（`toolCardAction`）
 * - 每张卡的按钮都连到动作处理器，且发出的动作都能被工作区或路由模块处理
 * - 动作 → 产品路由的映射，以及缺少目标 id 时不跳转
 *
 * 卡片与工作区都已在宿主内，因此这里读源码做静态契约检查：
 * 这类断言能抓住「新增了一张卡但忘了接动作」「改了 action 名但没改处理端」。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { toolCardAction } from './toolCardActions'

const toolCardsDir = __dirname
// 本文件位于 src/components/agent/toolCards/，向上四级回到 web_develop 根。
const webDevelopRoot = resolve(__dirname, '../../../../')
const agentViewsDir = resolve(webDevelopRoot, 'src/views/agent')

function readSource(path: string) {
  return readFileSync(path, 'utf8')
}

function readAgentSource(relativePath: string) {
  return readSource(resolve(agentViewsDir, relativePath))
}

function listToolCardFiles(dir: string): string[] {
  return readdirSync(dir)
    .map((name) => resolve(dir, name))
    .filter((path) => statSync(path).isFile() && path.endsWith('ToolCard.vue'))
}

function parseWorkspaceHandledActionTypes(source: string) {
  const directHandlers = Array.from(source.matchAll(/action\.type\s*={2,3}\s*['"]([^'"]+)['"]/g)).map((match) => match[1])
  const routeCases = Array.from(source.matchAll(/case\s+['"]([^'"]+)['"]/g)).map((match) => match[1])
  return new Set([...directHandlers, ...routeCases])
}

function parseToolCardActionTypes(files: string[]) {
  const actionTypes = new Set<string>()
  const actionToken = /['"]((?:approve|reject|cancel|copy|retry|stop-task|inspect-task|remove-task|query-node-result|open-[a-z0-9-]+))['"]/g
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(actionToken)) {
      actionTypes.add(match[1])
    }
  }
  return [...actionTypes].sort()
}

function readToolCardButtonActions(file: string) {
  const source = readFileSync(file, 'utf8')
  return Array.from(source.matchAll(/emitAction\(([^)]*)\)/g)).flatMap((match) => {
    const args = match[1]
    const literal = args.match(/['"]((?:approve|reject|cancel|copy|retry|stop-task|inspect-task|remove-task|query-node-result|open-[a-z0-9-]+))['"]/)
    const conditional = Array.from(args.matchAll(/\?\s*['"]([^'"]+)['"]\s*:\s*['"]([^'"]+)['"]/g)).flatMap((item) => [item[1], item[2]])
    return [...(literal ? [literal[1]] : []), ...conditional]
  })
}

describe('agent tool card actions', () => {
  it('builds a normalized action payload for tool cards', () => {
    const tool = {
      callId: 'call-1',
      key: 'execute_command',
      args: { node_uuid: 'node-1' },
    }

    expect(toolCardAction(tool, 'open-node-result', '查看结果', { requestId: 'req-1' })).toEqual({
      type: 'open-node-result',
      label: '查看结果',
      tool,
      data: { requestId: 'req-1' },
    })
  })

  it('bubbles card actions from the renderer up to the workspace', () => {
    const renderer = readAgentSource('components/tools/ToolCallRenderer.vue')
    const toolCallCard = readAgentSource('workspace/ChatWorkspace/MessageTimeline/ToolCallCard.vue')
    const timeline = readAgentSource('workspace/ChatWorkspace/MessageTimeline/index.vue')
    const chatWorkspace = readAgentSource('workspace/ChatWorkspace/index.vue')
    const agentWorkspace = readAgentSource('workspace/AgentWorkspace.vue')

    expect(renderer).toContain('@action="handleAction"')
    expect(renderer).toContain("emit('action'")
    expect(toolCallCard).toContain('@action="handleToolAction"')
    expect(toolCallCard).toContain("emit('tool-action'")
    expect(timeline).toContain('@tool-action="$emit(\'tool-action\', $event)"')
    expect(chatWorkspace).toContain('@tool-action="$emit(\'tool-action\', $event)"')
    expect(agentWorkspace).toContain('@tool-action="handleToolAction"')
  })

  it('connects every tool card button to an action handler', () => {
    const files = [
      ...listToolCardFiles(toolCardsDir),
      ...listToolCardFiles(resolve(agentViewsDir, 'components/tools')),
    ]
    const missingClickHandlers = files.flatMap((file) => {
      const source = readFileSync(file, 'utf8')
      return Array.from(source.matchAll(/<button\b(?![^>]*@click)[^>]*>/g)).map((match) => `${file}:${match[0]}`)
    })

    expect(missingClickHandlers).toEqual([])
  })

  it('handles every action emitted by tool cards', () => {
    const files = [
      ...listToolCardFiles(toolCardsDir),
      ...listToolCardFiles(resolve(agentViewsDir, 'components/tools')),
    ]
    const emittedActions = parseToolCardActionTypes(files)
    // 直接动作在 useToolActions 里分派，open-* 由路由解析模块处理。
    const handledActions = new Set([
      ...parseWorkspaceHandledActionTypes(readAgentSource('composables/useToolActions.ts')),
      ...parseWorkspaceHandledActionTypes(readAgentSource('services/toolActionRouter.ts')),
    ])
    const missing = emittedActions.filter((action) => !handledActions.has(action))

    expect(missing).toEqual([])
  })

  it('maps card navigation actions to product routes', () => {
    const source = readAgentSource('services/toolActionRouter.ts')

    expect(source).toContain("case 'open-node-list'")
    expect(source).toContain("case 'open-node-status'")
    expect(source).toContain("case 'open-node-files'")
    expect(source).toContain("case 'open-node-docker'")
    expect(source).toContain("case 'open-node-alarms'")
    expect(source).toContain("case 'open-command-task'")
    expect(source).toContain("case 'open-command-log'")
    expect(source).toContain("case 'open-file-distribution'")
    expect(source).toContain("case 'open-node-result'")
    // 后台任务详情走面板内展开，不跳页。
    expect(source).not.toContain("case 'open-agent-task'")
  })

  it('blocks navigation actions that lack required target ids', () => {
    const router = readAgentSource('services/toolActionRouter.ts')
    const actions = readAgentSource('composables/useToolActions.ts')

    // 缺少目标 id 时返回 i18n key 而非直接跳转；调用方负责翻译并提示。
    expect(router).toContain('ToolActionRouteResolution')
    expect(router).toContain('errorKey')
    expect(router).toContain('agent.workspace.routeError.nodeUuidRequired')
    expect(router).toContain('agent.workspace.routeError.taskIdRequired')
    expect(actions).toContain('if (resolved.errorKey)')
  })

  it('routes navigation buttons to pages that consume their query parameters', () => {
    const router = readAgentSource('services/toolActionRouter.ts')
    const nodeControlRoute = readSource(resolve(webDevelopRoot, 'src/views/node/nodeControlRoute.ts'))
    const nodeControlView = readSource(resolve(webDevelopRoot, 'src/views/node/NodeControl.vue'))
    const groupsManifest = readSource(resolve(webDevelopRoot, 'src/modules/groups/manifest.ts'))

    expect(router).toContain("name: 'clusterExecution'")
    expect(router).toContain('uuid: taskId')
    expect(groupsManifest).toContain("name: 'clusterExecution'")
    expect(router).toContain("tab: 'Files'")
    expect(router).toContain("tab: 'Docker'")
    expect(router).toContain("tab: 'Rules'")
    expect(router).toContain("tab: 'SystemMaintenance'")
    expect(nodeControlRoute).toContain('route.query?.uuid')
    expect(nodeControlView).toContain('resolveNodeControlNodeUuid(route)')
  })

  it('passes concrete target data from navigation buttons instead of relying on empty jumps', () => {
    const networkStatsCard = readSource(resolve(toolCardsDir, 'NetworkStatsToolCard.vue'))
    const networkStatsModel = readSource(resolve(toolCardsDir, 'networkStatsCard.ts'))
    const networkErrorCard = readSource(resolve(toolCardsDir, 'NetworkErrorToolCard.vue'))
    const listFilesCard = readSource(resolve(toolCardsDir, 'ListFilesToolCard.vue'))
    const listFilesModel = readSource(resolve(toolCardsDir, 'listFilesCard.ts'))
    const listContainersCard = readSource(resolve(toolCardsDir, 'ListContainersToolCard.vue'))
    const listContainersModel = readSource(resolve(toolCardsDir, 'listContainersCard.ts'))
    const nodeAlarmsCard = readSource(resolve(toolCardsDir, 'NodeAlarmsToolCard.vue'))
    const nodeAlarmsModel = readSource(resolve(toolCardsDir, 'nodeAlarmsCard.ts'))

    expect(networkStatsModel).toContain('nodeUuid: targetNodeUuid')
    expect(networkStatsModel).toContain("pickValue(args, ['node_uuid', 'nodeUuid', 'uuid']")
    expect(listFilesModel).toContain('nodeUuid: targetNodeUuid')
    expect(listFilesModel).toContain('path: requestedPath')
    expect(listContainersModel).toContain('nodeUuid: targetNodeUuid')
    expect(nodeAlarmsModel).toContain('nodeUuid: targetNodeUuid')
    expect(networkStatsCard).toContain('{ nodeUuid: model.nodeUuid }')
    expect(networkErrorCard).toContain('{ nodeUuid: nodeUuid }')
    expect(listFilesCard).toContain('{ requestId: model.requestId, nodeUuid: model.nodeUuid, path: model.path }')
    expect(listContainersCard).toContain('{ requestId: model.requestId, nodeUuid: model.nodeUuid }')
    expect(nodeAlarmsCard).toContain('{ nodeUuid: model.nodeUuid }')
  })

  it('keeps the structured query buttons wired to backend actions', () => {
    const actions = readAgentSource('composables/useToolActions.ts')
    const queryCards = [
      resolve(toolCardsDir, 'DeleteApprovalToolCard.vue'),
      resolve(toolCardsDir, 'ListContainersToolCard.vue'),
      resolve(toolCardsDir, 'ListFilesToolCard.vue'),
      resolve(toolCardsDir, 'ReadFileToolCard.vue'),
    ]

    expect(actions).toContain("action: 'query-node-result'")
    expect(actions).not.toContain("'请调用 get_node_operation_result'")
    for (const card of queryCards) {
      expect(readToolCardButtonActions(card)).toContain('query-node-result')
    }
  })

  it('does not emit an empty command task navigation from the history footer', () => {
    const card = readSource(resolve(toolCardsDir, 'CommandHistoryToolCard.vue'))
    const model = readSource(resolve(toolCardsDir, 'commandHistoryCard.ts'))

    expect(card).toContain("emitAction('open-command-task', '查看任务', { taskId: task.rawTaskUuid })")
    expect(model).toContain('rawTaskUuid')
    expect(model).not.toContain('footerActionLabel')
  })

  it('keeps the card registry free of plugin-only contracts', () => {
    // 卡片已是宿主编译期资源：渲染器不得再向插件宿主端口要组件。
    const renderer = readAgentSource('components/tools/ToolCallRenderer.vue')
    const registry = readSource(resolve(webDevelopRoot, 'src/components/agent/toolCardsRegistry.ts'))

    expect(renderer).not.toContain('pluginFrontendHost')
    expect(renderer).not.toContain('listComponents')
    expect(renderer).toContain('resolveToolCardLoader')
    expect(registry).toContain('import.meta.glob')
    expect(registry).toContain('./toolCards/')
  })
})