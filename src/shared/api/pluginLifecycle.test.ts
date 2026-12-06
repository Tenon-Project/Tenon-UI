import { describe, expect, it } from 'vitest'

import {
  getAutoEnableDependencies,
  getHardBlockingDependencies,
} from './pluginLifecycle'

describe('plugin dependency lifecycle', () => {
  it('allows an installed compatible disabled dependency to be enabled together', () => {
    const dependencies = [{
      id: 'network-helper',
      installed: true,
      enabled: false,
      version_satisfied: true,
      auto_enable_available: true,
      hard_blocking: false,
    }]

    expect(getAutoEnableDependencies(dependencies)).toEqual(dependencies)
    expect(getHardBlockingDependencies(dependencies)).toEqual([])
  })

  it('keeps missing and incompatible dependencies as hard blockers', () => {
    const dependencies = [
      { id: 'missing-core', installed: false, enabled: false, version_satisfied: false },
      { id: 'old-core', installed: true, enabled: false, version_satisfied: false },
    ]

    expect(getAutoEnableDependencies(dependencies)).toEqual([])
    expect(getHardBlockingDependencies(dependencies)).toEqual(dependencies)
  })
})
