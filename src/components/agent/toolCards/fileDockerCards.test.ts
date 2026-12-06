import { describe, expect, it } from 'vitest'
import { buildDiskUsageCardModel } from './diskUsageCard.ts'
import { buildDeleteApprovalCardModel } from './deleteApprovalCard.ts'
import { buildDockerOperationCardModel } from './dockerOperationCard.ts'
import { buildDockerProtocolPendingCardModel } from './dockerProtocolPendingCard.ts'
import { buildDownloadApprovalCardModel } from './downloadApprovalCard.ts'
import { buildListContainersCardModel } from './listContainersCard.ts'
import { buildNetworkStatsCardModel } from './networkStatsCard.ts'
import { buildNodeListCardModel } from './nodeListCard.ts'
import { buildUploadApprovalCardModel } from './uploadApprovalCard.ts'

describe('Agent Ops file and Docker card contracts', () => {
  it('renders uploaded workspace artifact dispatches by request id', () => {
    const model = buildUploadApprovalCardModel({
      status: 'completed',
      args: {
        node_uuid: 'node-a',
        artifact_id: 'artifact-1',
        remote_path: '/opt/app/release.tar.gz',
      },
      resultRecord: {
        request_id: 'file-upload-request-1',
        status: 'dispatched',
        size_bytes: 4096,
      },
    })

    expect(model.mode).toBe('created')
    expect(model.source).toBe('artifact-1')
    expect(model.remote).toBe('/opt/app/release.tar.gz')
    expect(model.rawTaskUuid).toBe('file-upload-request-1')
    expect(model.actionLabel).toBe('复制请求 ID')
    expect(model.resultText).toContain('workspace artifact')
  })

  it('uses project_name for Compose operation cards', () => {
    const model = buildDockerOperationCardModel({
      key: 'compose_up',
      status: 'completed',
      args: {
        node_uuid: 'node-a',
        project_name: 'prod-stack',
      },
      resultRecord: {
        request_id: 'docker-request-1',
        status: 'dispatched',
      },
    })

    expect(model.mode).toBe('dispatched')
    expect(model.requestRows.find((row) => row.key === 'target')?.label).toBe('项目')
    expect(model.requestRows.find((row) => row.key === 'target')?.value).toBe('prod-stack')
  })

  it('does not expose stale MVP pending labels', () => {
    const model = buildDockerProtocolPendingCardModel({
      key: 'list_containers',
      args: { node_uuid: 'node-a' },
      resultRecord: {},
    })

    expect(model.protocolTitle).toContain('结果待回传')
    expect(model.phaseLabel).toBe('等待节点结果')
    expect(model.phaseLabel).not.toContain('MVP')
  })

  it('uses only the current containers payload for list containers results', () => {
    const current = buildListContainersCardModel({
      key: 'list_containers',
      status: 'completed',
      args: { node_uuid: 'node-a' },
      resultRecord: {
        result: {
          containers: [{ id: 'c1', name: 'web', image: 'nginx', status: 'running' }],
        },
      },
    })
    const legacy = buildListContainersCardModel({
      key: 'list_containers',
      status: 'completed',
      args: { node_uuid: 'node-a' },
      resultRecord: {
        result: {
          items: [{ id: 'old', name: 'old', image: 'old', status: 'running' }],
          results: [{ id: 'older', name: 'older', image: 'older', status: 'running' }],
          data: [{ id: 'old-data', name: 'old-data', image: 'old', status: 'running' }],
        },
      },
    })

    expect(current.containers).toHaveLength(1)
    expect(current.containers[0].id).toBe('c1')
    expect(legacy.containers).toHaveLength(0)
  })

  it('uses only current node, disk, and network result fields', () => {
    const currentNodes = buildNodeListCardModel({
      key: 'list_nodes',
      status: 'completed',
      resultRecord: {
        nodes: [{ uuid: 'node-1', name: 'node-1', online: true }],
      },
    })
    const legacyNodes = buildNodeListCardModel({
      key: 'list_nodes',
      status: 'completed',
      resultRecord: {
        items: [{ uuid: 'legacy' }],
        results: [{ uuid: 'older' }],
        data: [{ uuid: 'old-data' }],
      },
    })
    const currentDisks = buildDiskUsageCardModel({
      key: 'get_disk_usage',
      status: 'completed',
      resultRecord: {
        disks: [{ mount: '/', used_percent: 41, used: '41G', total: '100G' }],
      },
    })
    const legacyDisks = buildDiskUsageCardModel({
      key: 'get_disk_usage',
      status: 'completed',
      resultRecord: {
        items: [{ mount: '/legacy', used_percent: 99 }],
        data: [{ mount: '/old-data', used_percent: 99 }],
        filesystems: [{ mount: '/fs', used_percent: 99 }],
      },
    })
    const currentNetwork = buildNetworkStatsCardModel({
      key: 'get_network_stats',
      status: 'completed',
      resultRecord: {
        interfaces: [{ name: 'eth0', rx: '1MB/s', tx: '2MB/s', loss: 0 }],
      },
    })
    const legacyNetwork = buildNetworkStatsCardModel({
      key: 'get_network_stats',
      status: 'completed',
      resultRecord: {
        items: [{ name: 'legacy0' }],
        data: [{ name: 'old0' }],
        stats: [{ name: 'stats0' }],
      },
    })

    expect(currentNodes.nodes).toHaveLength(1)
    expect(legacyNodes.nodes).toHaveLength(0)
    expect(currentDisks.disks).toHaveLength(1)
    expect(legacyDisks.disks).toHaveLength(0)
    expect(currentNetwork.interfaces).toHaveLength(1)
    expect(legacyNetwork.interfaces).toHaveLength(0)
  })

  it('ignores legacy data wrappers for delete, download, and Docker operation cards', () => {
    const currentDelete = buildDeleteApprovalCardModel({
      key: 'delete_file',
      args: { node_uuid: 'node-a', path: '/tmp/old.log' },
      resultRecord: {
        result: { request_id: 'delete-current', status: 'dispatched' },
      },
    })
    const legacyDelete = buildDeleteApprovalCardModel({
      key: 'delete_file',
      args: { node_uuid: 'node-a', path: '/tmp/old.log' },
      resultRecord: {
        data: { request_id: 'delete-legacy', success: true, status: 'deleted' },
      },
    })

    const currentDownload = buildDownloadApprovalCardModel({
      key: 'download_file',
      status: 'completed',
      args: { node_uuid: 'node-a', remote_path: '/tmp/current.log' },
      resultRecord: {
        result: { data: { path: '/tmp/current.log', content: 'current-content', size: 15 } },
      },
    })
    const legacyDownload = buildDownloadApprovalCardModel({
      key: 'download_file',
      status: 'completed',
      args: { node_uuid: 'node-a', remote_path: '/tmp/legacy.log' },
      resultRecord: {
        data: { path: '/tmp/legacy.log', content: 'legacy-content', size: 14 },
      },
    })

    const currentDocker = buildDockerOperationCardModel({
      key: 'restart_container',
      args: { node_uuid: 'node-a', container_id: 'web' },
      resultRecord: {
        result: { request_id: 'docker-current', status: 'dispatched' },
      },
    })
    const legacyDocker = buildDockerOperationCardModel({
      key: 'restart_container',
      args: { node_uuid: 'node-a', container_id: 'web' },
      resultRecord: {
        data: { request_id: 'docker-legacy', status: 'dispatched' },
      },
    })

    expect(currentDelete.mode).toBe('deleted')
    expect(currentDelete.requestId).toBe('delete-current')
    expect(legacyDelete.mode).toBe('approval')
    expect(legacyDelete.requestId).toBe('')

    expect(currentDownload.contentPreview).toContain('current-content')
    expect(legacyDownload.contentPreview).not.toContain('legacy-content')

    expect(currentDocker.mode).toBe('dispatched')
    expect(currentDocker.requestId).toBe('docker-current')
    expect(legacyDocker.mode).toBe('result')
    expect(legacyDocker.requestId).toBe('-')
  })
})
