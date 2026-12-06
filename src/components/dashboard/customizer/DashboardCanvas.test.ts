import { describe, expect, it } from 'vitest'
import DashboardCanvas from './DashboardCanvas.vue'

const nodeListItem = {
  id: 'node-list.1',
  moduleType: 'builtin.node_list',
  x: 0,
  y: 0,
  w: 4,
  h: 5,
}

describe('DashboardCanvas mobile card height', () => {
  const mobileHeightFor = (DashboardCanvas as any).methods.mobileHeightFor

  it('uses a fixed compact template height for node lists in view mode', () => {
    const sparseHeight = mobileHeightFor.call({
      editMode: false,
      moduleData: {
        'node-list.1': { items: [{ uuid: 'node-1' }] },
      },
    }, nodeListItem)
    const longHeight = mobileHeightFor.call({
      editMode: false,
      moduleData: {
        'node-list.1': {
          items: Array.from({ length: 8 }, (_, index) => ({ uuid: `node-${index}` })),
        },
      },
    }, nodeListItem)

    expect(sparseHeight).toBe(184)
    expect(longHeight).toBe(184)
  })

  it('keeps the layout height while editing', () => {
    const editingHeight = mobileHeightFor.call({
      editMode: true,
      moduleData: {},
    }, nodeListItem)

    expect(editingHeight).toBe(320)
  })
})
