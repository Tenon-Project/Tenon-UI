import { describe, expect, it } from 'vitest'
import { buildListContainersCardModel } from './listContainersCard.ts'

describe('ListContainersToolCard model', () => {
  it('normalizes docker:container:list results into container rows', () => {
    const model = buildListContainersCardModel({
      title: '列出容器',
      name: 'list_containers',
      status: 'completed',
      duration: '0.9s',
      args: {
        node_uuid: 'prod-node-12',
        all: true,
      },
      resultRecord: {
        result: {
          request_id: 'docker-list-1',
          ok: true,
          total: 18,
          data: [
            {
              id: '7f4f3d8c2a11',
              name: 'nginx-web',
              image: 'nginx:1.27',
              status: 'running',
              ports: {
                '80/tcp': [{ HostIp: '0.0.0.0', HostPort: '80' }],
              },
            },
            {
              id: '1c6d37aa9082',
              name: 'old-backup-job',
              image: 'alpine:3.20',
              status: 'exited',
              ports: {},
            },
          ],
        },
      },
    })

    expect(model.shell.name).toBe('list_containers')
    expect(model.shell.status).toBe('completed')
    expect(model.shell.statusTone).toBe('success')
    expect(model.requestRows[0].value).toBe('prod-node-12')
    expect(model.requestRows[1].value).toBe('是')
    expect(model.containers).toHaveLength(2)
    expect(model.containers[0].name).toBe('nginx-web')
    expect(model.containers[0].status).toBe('运行中')
    expect(model.containers[0].ports).toBe('80->80/tcp')
    expect(model.containers[1].status).toBe('已停止')
    expect(model.total).toBe(18)
    expect(model.footerText).toBe('共 18 个容器')
    expect(model.actionLabel).toBe('查看全部容器')
  })

  it('shows running state without protocol pending fallback', () => {
    const model = buildListContainersCardModel({
      name: 'list_containers',
      status: 'running',
      args: {
        node_uuid: 'prod-node-12',
        all: false,
      },
      metadata: {
        progress: 73,
      },
    })

    expect(model.mode).toBe('running')
    expect(model.shell.statusLabel).toBe('调用中')
    expect(model.shell.riskLevel).toBe('')
    expect(model.progress).toBe(73)
    expect(model.requestRows[1].value).toBe('否')
    expect(model.runningText).toContain('Docker 容器列表')
  })

  it('normalizes docker result errors', () => {
    const model = buildListContainersCardModel({
      name: 'list_containers',
      status: 'completed',
      args: {
        node_uuid: 'prod-node-13',
      },
      resultRecord: {
        result: {
          request_id: 'docker-list-failed',
          ok: false,
          error: 'Docker daemon 暂不可用',
        },
      },
    })

    expect(model.mode).toBe('failed')
    expect(model.shell.status).toBe('failed')
    expect(model.errorTitle).toBe('容器列表读取失败')
    expect(model.reason).toBe('Docker daemon 暂不可用')
  })
})
