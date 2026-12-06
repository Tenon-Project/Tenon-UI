import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/shared/api/setting', () => ({
  getServerConfigApi: vi.fn(),
}))

import { getServerConfigApi } from '@/shared/api/setting'
import { useWebsiteSettingStore } from './webSiteSetting'

describe('webSiteSetting store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('loads server config into state', async () => {
    vi.mocked(getServerConfigApi).mockResolvedValueOnce({
      data: {
        installed: true,
        webSite_name: 'Tenon',
        forceTwoFactorBind: false,
        email_configured: true,
      },
    } as any)

    const store = useWebsiteSettingStore()
    const result = await store.updateServerConfig(true)

    expect(result?.init).toBe(true)
    expect(store.serverConfig.installed).toBe(true)
    expect(store.serverConfig.webSite_name).toBe('Tenon')
  })

  it('does not reject when server config request fails', async () => {
    vi.mocked(getServerConfigApi).mockRejectedValueOnce(new Error('Bad Gateway'))

    const store = useWebsiteSettingStore()
    await expect(store.updateServerConfig(true)).resolves.toBeNull()
    expect(store.serverConfig.init).toBe(false)
  })
})
