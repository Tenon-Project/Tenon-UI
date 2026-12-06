import { describe, expect, it } from 'vitest'
import { extractPluginRouteParams, matchPluginRoutePath, resolvePluginRoutePath } from '@/shared/plugin-sdk/routePathMatch'

describe('matchPluginRoutePath', () => {
  it('matches exact static paths', () => {
    expect(matchPluginRoutePath('/plugins/sample-plugin/projects', '/plugins/sample-plugin/projects')).toBe(true)
  })

  it('rejects non-matching static paths', () => {
    expect(matchPluginRoutePath('/plugins/sample-plugin/projects', '/plugins/sample-plugin/jobs')).toBe(false)
  })

  it('matches single dynamic segment :param against UUID', () => {
    // 这是用户报告的 404 场景的精确再现
    expect(matchPluginRoutePath(
      '/plugins/sample-plugin/projects/:projectId',
      '/plugins/sample-plugin/projects/9ed2b269-b8fd-4caa-a9c5-212a0f115557',
    )).toBe(true)
  })

  it('matches single dynamic segment :param against simple id', () => {
    expect(matchPluginRoutePath(
      '/plugins/sample-plugin/jobs/:jobId',
      '/plugins/sample-plugin/jobs/abc123',
    )).toBe(true)
  })

  it('does NOT match when extra segments are present', () => {
    expect(matchPluginRoutePath(
      '/plugins/sample-plugin/projects/:projectId',
      '/plugins/sample-plugin/projects/abc/extra',
    )).toBe(false)
  })

  it('matches multi-segment patterns with two params', () => {
    expect(matchPluginRoutePath(
      '/plugins/sample-plugin/projects/:projectId/datasets',
      '/plugins/sample-plugin/projects/9ed2b269-b8fd-4caa-a9c5-212a0f115557/datasets',
    )).toBe(true)
  })

  it('matches deeper nested patterns', () => {
    expect(matchPluginRoutePath(
      '/plugins/sample-plugin/experiments/:experimentId/jobs/submit',
      '/plugins/sample-plugin/experiments/abc-def/jobs/submit',
    )).toBe(true)
  })

  it('does NOT match when actual path missing terminal segment', () => {
    expect(matchPluginRoutePath(
      '/plugins/sample-plugin/experiments/:experimentId/jobs/submit',
      '/plugins/sample-plugin/experiments/abc-def/jobs',
    )).toBe(false)
  })

  it('returns false for empty inputs', () => {
    expect(matchPluginRoutePath('', '/x')).toBe(false)
    expect(matchPluginRoutePath('/x', '')).toBe(false)
  })

  it('escapes regex metacharacters in literal segments', () => {
    // 不应把 . + ? 当成正则元字符
    expect(matchPluginRoutePath('/foo.bar/baz', '/fooXbar/baz')).toBe(false)
    expect(matchPluginRoutePath('/foo.bar/baz', '/foo.bar/baz')).toBe(true)
  })
})

describe('extractPluginRouteParams', () => {
  it('extracts named parameters from a matched plugin route', () => {
    expect(extractPluginRouteParams(
      '/plugins/sample-plugin/runs/:runId',
      '/plugins/sample-plugin/runs/a3c9440a-f10d-4435-a5f8-d5511b04481b',
    )).toEqual({ runId: 'a3c9440a-f10d-4435-a5f8-d5511b04481b' })
  })

  it('returns an empty object when the route does not match', () => {
    expect(extractPluginRouteParams(
      '/plugins/sample-plugin/runs/:runId',
      '/plugins/sample-plugin/jobs/a3c9440a-f10d-4435-a5f8-d5511b04481b',
    )).toEqual({})
  })
})

describe('resolvePluginRoutePath', () => {
  it('fills contextual named parameters and encodes each segment', () => {
    expect(resolvePluginRoutePath(
      '/plugins/importer/projects/:projectId/imports',
      { projectId: 'project id/unsafe' },
    )).toBe('/plugins/importer/projects/project%20id%2Funsafe/imports')
  })

  it('fails closed when a dynamic menu parameter is unavailable', () => {
    expect(resolvePluginRoutePath(
      '/plugins/importer/projects/:projectId/imports',
      {},
    )).toBeNull()
  })
})
