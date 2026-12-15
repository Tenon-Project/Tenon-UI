import { afterEach, describe, expect, it } from 'vitest'
import { cleanupOrphanOverlays } from '@/scripts/utils/dialogs'

describe('cleanupOrphanOverlays (U-1)', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('removes empty inactive .v-overlay nodes while keeping active or populated overlays', () => {
    const container = document.createElement('div')
    container.className = 'v-overlay-container'

    const orphan = document.createElement('div')
    orphan.className = 'v-overlay'

    const active = document.createElement('div')
    active.className = 'v-overlay v-overlay--active'

    const populated = document.createElement('div')
    populated.className = 'v-overlay'
    populated.appendChild(document.createElement('div'))

    container.append(orphan, active, populated)
    document.body.appendChild(container)

    cleanupOrphanOverlays()

    expect(container.contains(orphan)).toBe(false)
    expect(container.contains(active)).toBe(true)
    expect(container.contains(populated)).toBe(true)
  })
})
