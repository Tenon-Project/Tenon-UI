import { describe, expect, it, vi, beforeEach } from 'vitest'

vi.mock('@/shared/api/http', () => ({
  default: { get: vi.fn() },
}))

import httpClient from '@/shared/api/http'
import { fetchSlotContributions } from '@/shared/plugin-sdk/hostSlotApi'

describe('plugin-slot cross-tenant filtering', () => {
  beforeEach(() => {
    ;(httpClient.get as any).mockReset()
  })

  it('user A and user B receive only the contributions returned by the server (server is the source of truth)', async () => {
    ;(httpClient.get as any).mockImplementation(async () => ({
      data: [
        {
          plugin_id: 'admin-only',
          slot_id: 'node.detail.tabs',
          component_path: 'admin.vue',
          component_path_url: '/api/plugins/admin-only/static/admin.vue',
          required_permissions: ['adminPanel'],
          props_schema: {},
          slot_priority: 10,
        },
      ],
    }))
    const adminList = await fetchSlotContributions('node.detail.tabs')

    ;(httpClient.get as any).mockImplementation(async () => ({ data: [] }))
    const guestList = await fetchSlotContributions('node.detail.tabs')

    expect(adminList).toHaveLength(1)
    expect(adminList[0].plugin_id).toBe('admin-only')
    expect(guestList).toHaveLength(0)
  })

  it('uses the official slots endpoint URL', async () => {
    ;(httpClient.get as any).mockResolvedValue({ data: [] })
    await fetchSlotContributions('node.detail.tabs')
    expect(httpClient.get).toHaveBeenCalledWith('/api/plugins/slots/node.detail.tabs/')
  })

  it('encodes slot ids that contain special characters', async () => {
    ;(httpClient.get as any).mockResolvedValue({ data: [] })
    await fetchSlotContributions('group/detail tabs')
    const url = (httpClient.get as any).mock.calls[0][0]
    expect(url).toBe('/api/plugins/slots/group%2Fdetail%20tabs/')
  })

  it('returns empty list when the API rejects the request', async () => {
    ;(httpClient.get as any).mockRejectedValue(new Error('forbidden'))
    const list = await fetchSlotContributions('node.detail.tabs')
    expect(list).toEqual([])
  })

  it('ignores non-array response payloads (defensive against API drift)', async () => {
    ;(httpClient.get as any).mockResolvedValue({ data: { plugin_id: 'sneaky' } })
    const list = await fetchSlotContributions('node.detail.tabs')
    expect(list).toEqual([])
  })
})
