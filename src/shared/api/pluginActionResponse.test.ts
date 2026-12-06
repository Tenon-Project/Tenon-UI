import { describe, expect, it } from 'vitest'

import {
  getPluginActionContinuation,
  isPluginActionContinuationResponse,
} from './pluginActionResponse'

describe('plugin action continuation responses', () => {
  it.each([
    ['PLUGIN_SANDBOX_CONFIRMATION_REQUIRED', 'sandbox'],
    ['PLUGIN_PERMISSION_APPROVAL_REQUIRED', 'permission'],
    ['PLUGIN_AGREEMENT_REQUIRED', 'agreement'],
    ['PLUGIN_DEPENDENCY_ENABLE_CONFIRMATION_REQUIRED', 'dependency'],
  ])('maps %s to %s', (code, continuation) => {
    const payload = { status: 0, code }

    expect(getPluginActionContinuation(payload)).toBe(continuation)
    expect(isPluginActionContinuationResponse(payload)).toBe(true)
  })

  it('does not treat ordinary API failures as continuation responses', () => {
    const payload = { status: 0, code: 'PLUGIN_DEPENDENCY_MISSING' }

    expect(getPluginActionContinuation(payload)).toBeNull()
    expect(isPluginActionContinuationResponse(payload)).toBe(false)
  })
})
