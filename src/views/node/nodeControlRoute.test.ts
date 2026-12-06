import { describe, it, expect } from 'vitest'

import { resolveNodeControlNodeUuid } from './nodeControlRoute'

describe('resolveNodeControlNodeUuid', () => {
  it('prefers the hash fragment for node control routes', () => {
    const nodeUuid = resolveNodeControlNodeUuid({
      hash: '#node-123',
      params: { uuid: 'param-uuid' },
      query: { uuid: 'query-uuid' },
    })

    expect(nodeUuid).toBe('node-123')
  })

  it('falls back to route params and query values', () => {
    expect(resolveNodeControlNodeUuid({
      hash: '',
      params: { uuid: 'param-uuid' },
      query: { uuid: 'query-uuid' },
    })).toBe('param-uuid')

    expect(resolveNodeControlNodeUuid({
      hash: '',
      params: {},
      query: { uuid: 'query-uuid' },
    })).toBe('query-uuid')
  })
})
