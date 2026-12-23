import { describe, expect, it } from 'vitest'

import { formatAgentVersion, stripAgentVersionPrefix } from './agentVersion'

describe('agentVersion helpers', () => {
  it('hides empty, placeholder, and unknown values', () => {
    expect(formatAgentVersion('')).toBe('')
    expect(formatAgentVersion('   ')).toBe('')
    expect(formatAgentVersion(null)).toBe('')
    expect(formatAgentVersion(undefined)).toBe('')
    expect(formatAgentVersion('unknown')).toBe('')
    expect(formatAgentVersion('Unknown')).toBe('')
    expect(formatAgentVersion('vunknown')).toBe('')
    expect(formatAgentVersion('--')).toBe('')
  })

  it('adds a single v prefix without duplicating existing prefixes', () => {
    expect(formatAgentVersion('1.2.3')).toBe('v1.2.3')
    expect(formatAgentVersion('v1.2.3')).toBe('v1.2.3')
    expect(formatAgentVersion('V1.2.3')).toBe('v1.2.3')
    expect(formatAgentVersion('vv1.2.3')).toBe('v1.2.3')
  })

  it('strips leading v prefixes for templates that already include v', () => {
    expect(stripAgentVersionPrefix('v2.4.0')).toBe('2.4.0')
    expect(stripAgentVersionPrefix('2.4.0')).toBe('2.4.0')
    expect(stripAgentVersionPrefix('unknown')).toBe('')
  })
})
