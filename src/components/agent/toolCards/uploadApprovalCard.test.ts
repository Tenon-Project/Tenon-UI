import { describe, expect, it } from 'vitest'

import { buildUploadApprovalCardModel } from './uploadApprovalCard.ts'

describe('UploadApprovalToolCard model', () => {
  it('normalizes upload_file approval requests into the distribution approval card', () => {
    const model = buildUploadApprovalCardModel({
      title: '上传文件',
      name: 'upload_file',
      icon: 'mdi-cloud-upload-outline',
      status: 'running',
      statusLabel: '执行中',
      riskLevel: 'write',
      args: {
        group_name: '生产集群',
        local_path: 'release/app-v2.4.1.tar.gz',
        remote_path: '/opt/releases/app-v2.4.1.tar.gz',
        node_count: 24,
      },
      resultRecord: {
        size_bytes: 134217728,
      },
      metadata: {
        expires_in_seconds: 298,
      },
    })

    expect(model.shell).toMatchObject({
      title: '上传文件',
      name: 'upload_file',
      icon: 'mdi-cloud-upload-outline',
      status: 'waiting_approval',
      statusLabel: '等待审批',
      tone: 'write',
      riskLevel: 'write',
    })
    expect(model.target).toBe('生产集群')
    expect(model.source).toBe('release/app-v2.4.1.tar.gz')
    expect(model.remote).toBe('/opt/releases/app-v2.4.1.tar.gz')
    expect(model.size).toBe('128 MB')
    expect(model.warningText).toBe('文件将分发到 24 个节点。')
    expect(model.deadlineLabel).toBe('4:58 后自动拒绝')
    expect(model.rejectLabel).toBe('拒绝')
    expect(model.approveLabel).toBe('批准分发')
  })

  it('renders created distribution tasks as a result card', () => {
    const model = buildUploadApprovalCardModel({
      name: 'upload_file',
      status: 'completed',
      statusLabel: '已创建',
      args: {
        group_name: '生产集群',
        local_path: 'release/app-v2.4.1.tar.gz',
        remote_path: '/opt/releases/app-v2.4.1.tar.gz',
        node_count: 24,
      },
      resultRecord: {
        task_uuid: 'fd-20260620-prod-8f42c1d9',
        receive_directory: '/opt/releases',
        status: 'started',
        size_bytes: 134217728,
      },
    })

    expect(model.mode).toBe('created')
    expect(model.shell.title).toBe('分发任务已创建')
    expect(model.shell.tone).toBe('read')
    expect(model.shell.riskLevel).toBe('')
    expect(model.shell.statusTone).toBe('success')
    expect(model.taskUuid).toBe('fd-20260...c1d9')
    expect(model.taskStatusLabel).toBe('已下发')
    expect(model.receiveDirectory).toBe('/opt/releases')
    expect(model.resultText).toBe('已创建集群文件分发任务，将在事务提交后下发到 24 个节点。')
    expect(model.actionLabel).toBe('查看分发任务')
  })

  it('renders failed distribution creation with the returned reason', () => {
    const model = buildUploadApprovalCardModel({
      name: 'upload_file',
      status: 'failed',
      args: {
        group_id: 12,
        local_path: 'release/missing.tar.gz',
        remote_path: '/opt/releases/missing.tar.gz',
      },
      resultRecord: {
        reason: '文件对象不存在: release/missing.tar.gz',
      },
    })

    expect(model.mode).toBe('failed')
    expect(model.shell.status).toBe('failed')
    expect(model.shell.statusLabel).toBe('创建失败')
    expect(model.errorText).toBe('文件对象不存在: release/missing.tar.gz')
  })
})
