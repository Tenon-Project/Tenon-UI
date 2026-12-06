import { describe, expect, expectTypeOf, it } from 'vitest'
import type { NodeBasicInfo, NodeGroupSummary } from './node'

describe('NodeBasicInfo', () => {
  it('represents the shared node list and detail API aliases explicitly', () => {
    const group: NodeGroupSummary = {
      group_id: 1,
      group_name: 'default',
    }
    const node: NodeBasicInfo = {
      uuid: 'node-1',
      node_uuid: 'node-1',
      name: 'worker-a',
      node_name: 'worker-a',
      description: 'primary worker',
      node_desc: 'primary worker',
      node_description: 'primary worker',
      group: 'default',
      node_group: group,
      tags: ['gpu'],
      node_tags: ['gpu'],
      enable_auth_restrictions: false,
      creator: 'admin',
      baseData: {
        platform: 'Linux',
        hostname: 'worker-a',
        online: true,
        cpu_usage: '12%',
        memory_used: '34%',
      },
      auth_restrictions: {
        enable: false,
      },
    }

    expect(node.uuid).toBe(node.node_uuid)
    expect(node.name).toBe(node.node_name)
    expect(node.description).toBe(node.node_description)
    expect(node.node_group).toEqual(group)
    expectTypeOf(node.node_group).toEqualTypeOf<NodeGroupSummary | string | number | null | undefined>()
  })
})
