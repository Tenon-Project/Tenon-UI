import { describe, expect, it } from 'vitest'
import { buildDockerProtocolPendingCardModel } from './dockerProtocolPendingCard.ts'

describe('DockerProtocolPendingToolCard model', () => {
  it('normalizes list_containers pending protocol details', () => {
    const model = buildDockerProtocolPendingCardModel({
      title: '列出容器',
      name: 'list_containers',
      status: 'completed',
      duration: '0.0s',
      args: {
        node_uuid: 'prod-node-12',
        all: true,
      },
      metadata: {
        display: {
          phase: 'MVP-2',
        },
      },
    })

    expect(model.shell.title).toBe('列出容器')
    expect(model.shell.name).toBe('list_containers')
    expect(model.shell.status).toBe('waiting_approval')
    expect(model.shell.statusLabel).toBe('协议待接入')
    expect(model.shell.riskLevel).toBe('')
    expect(model.node).toBe('prod-node-12')
    expect(model.includeStopped).toBe(true)
    expect(model.includeStoppedText).toBe('是')
    expect(model.protocolTitle).toBe('Node WebSocket Docker 结果待回传（协议尚未接入）')
    expect(model.phaseLabel).toBe('计划阶段 MVP-2')
  })

  it('falls back to result node names and disabled stopped-container flag', () => {
    const model = buildDockerProtocolPendingCardModel({
      name: 'list_containers',
      resultRecord: {
        node_name: 'edge-node-a',
      },
      args: {
        all: false,
      },
    })

    expect(model.node).toBe('edge-node-a')
    expect(model.includeStopped).toBe(false)
    expect(model.includeStoppedText).toBe('否')
  })
})
