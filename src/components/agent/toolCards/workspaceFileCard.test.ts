import { describe, expect, it } from 'vitest'
import { buildWorkspaceFileCardModel, formatWorkspaceBytes } from './workspaceFileCard.ts'

describe('workspaceFileCard model', () => {
  it('renders create results with path, size and download link', () => {
    const model = buildWorkspaceFileCardModel({
      key: 'workspace_create',
      name: 'workspace_create',
      title: 'workspace_create',
      status: 'completed',
      duration: '0.6s',
      riskLevel: 'write',
      args: { path: 'reports/summary.md' },
      resultRecord: {
        action: 'created',
        artifact_id: 'art-1',
        file_name: 'summary.md',
        path: 'reports/summary.md',
        size_bytes: 2048,
        status: 'ready',
        download_url: 'https://rustfs.test/signed?x=1',
        download_url_expires_seconds: 900,
      },
    })

    expect(model.shell.status).toBe('completed')
    expect(model.shell.statusTone).toBe('success')
    expect(model.shell.accentTone).toBe('success')
    expect(model.shell.icon).toBe('mdi-file-plus-outline')
    expect(model.action).toBe('created')
    expect(model.actionLabelKey).toBe('agent.toolCard.workspace.actionCreated')
    expect(model.fields[0]).toMatchObject({ key: 'path', value: 'reports/summary.md', monospace: true })
    expect(model.fields[1]).toMatchObject({ key: 'size', value: '2.0 KB' })
    expect(model.downloadUrl).toBe('https://rustfs.test/signed?x=1')
    expect(model.artifactId).toBe('art-1')
    expect(model.expiresSeconds).toBe(900)
    expect(model.running).toBe(false)
    expect(model.failed).toBe(false)
  })

  it('derives edit and pack specifics from the result record', () => {
    const edit = buildWorkspaceFileCardModel({
      key: 'workspace_edit',
      status: 'completed',
      args: { path: 'notes.txt' },
      resultRecord: { action: 'modified', path: 'notes.txt', replacements: 3, artifact_id: 'a2' },
    })
    expect(edit.action).toBe('modified')
    expect(edit.fields.some((row) => row.key === 'replacements' && row.value === '3')).toBe(true)

    const pack = buildWorkspaceFileCardModel({
      key: 'workspace_pack',
      status: 'completed',
      args: { sources: ['src'], archive_path: 'out.zip' },
      resultRecord: { action: 'packed', path: 'out.zip', members: 5, artifact_id: 'a3' },
    })
    expect(pack.action).toBe('packed')
    expect(pack.shell.icon).toBe('mdi-zip-box-outline')
    expect(pack.fields.some((row) => row.key === 'members' && row.value === '5')).toBe(true)
  })

  it('maps share results to a read-tone card with url payload', () => {
    const model = buildWorkspaceFileCardModel({
      key: 'workspace_share',
      status: 'completed',
      args: { path: 'out.zip' },
      resultRecord: {
        path: 'out.zip',
        url: 'https://rustfs.test/signed?x=2',
        expires_seconds: 900,
        artifact_id: 'a4',
      },
    })

    expect(model.shell.tone).toBe('read')
    expect(model.action).toBe('shared')
    expect(model.downloadUrl).toBe('https://rustfs.test/signed?x=2')
    expect(model.expiresSeconds).toBe(900)
  })

  it('marks failed runs and keeps the error text', () => {
    const model = buildWorkspaceFileCardModel({
      key: 'workspace_create',
      status: 'failed',
      error: '同名目录已存在',
      resultRecord: { error: '同名目录已存在' },
    })

    expect(model.failed).toBe(true)
    expect(model.shell.tone).toBe('failed')
    expect(model.shell.accentTone).toBe('')
    expect(model.error).toBe('同名目录已存在')
  })

  it('falls back to generic action for unknown tool keys', () => {
    const model = buildWorkspaceFileCardModel({
      key: 'workspace_unknown_later',
      status: 'completed',
      resultRecord: { path: 'x.txt' },
    })

    expect(model.action).toBe('')
    expect(model.actionLabelKey).toBe('agent.toolCard.workspace.actionGeneric')
    expect(model.shell.icon).toBe('mdi-file-outline')
  })

  it('formats byte sizes for display', () => {
    expect(formatWorkspaceBytes(0)).toBe('')
    expect(formatWorkspaceBytes(512)).toBe('512 B')
    expect(formatWorkspaceBytes(2048)).toBe('2.0 KB')
    expect(formatWorkspaceBytes(5 * 1024 * 1024)).toBe('5.0 MB')
    expect(formatWorkspaceBytes(1.5 * 1024 * 1024 * 1024)).toBe('1.50 GB')
  })
})
