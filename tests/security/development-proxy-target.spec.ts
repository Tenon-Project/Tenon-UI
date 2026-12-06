import { describe, expect, it } from 'vitest'
import { developmentProxyTargets } from '../../scripts/development-proxy-target.mjs'

describe('development proxy target', () => {
  it('preserves the default and pairs HTTP with WebSocket', () => {
    expect(developmentProxyTargets()).toEqual({ api: 'http://127.0.0.1:8000', websocket: 'ws://127.0.0.1:8000' })
    expect(developmentProxyTargets('https://dev.example.test:8443')).toEqual({ api: 'https://dev.example.test:8443', websocket: 'wss://dev.example.test:8443' })
  })
  it.each(['file:///tmp/server', 'javascript:alert(1)', 'http://user:secret@localhost:8000', 'http://localhost:8000/private', 'http://localhost:8000?token=secret', 'http://localhost:8000#private'])('rejects non-origin and credential-bearing targets', value => {
    expect(() => developmentProxyTargets(value)).toThrow('Invalid development API proxy target')
  })
})
