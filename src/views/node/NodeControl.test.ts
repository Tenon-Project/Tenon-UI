import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push }),
  useRoute: () => ({
    hash: '#node-123',
    params: {},
    query: {},
  }),
}))

vi.mock('@/modules/nodes/node-control/views/NodeControlView.vue', () => ({
  default: {
    name: 'NodeControlViewStub',
    props: {
      nodeUuid: {
        type: String,
        default: '',
      },
    },
    template: '<div data-testid="node-control-view-stub">{{ nodeUuid }}</div>',
  },
}))

import NodeControlPage from './NodeControl.vue'

const stubs = {
  'v-btn': { template: '<button @click="$emit(\'click\')"><slot /></button>' },
  'v-icon': { template: '<i><slot /></i>' },
}

describe('NodeControl page wrapper', () => {
  beforeEach(() => {
    mocks.push.mockReset()
  })

  it('passes the resolved node uuid to the node control module and keeps the back button', async () => {
    const wrapper = mount(NodeControlPage, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs,
      },
    })

    expect(wrapper.find('main').exists()).toBe(false)
    expect(wrapper.find('section.sm-page.node-control-page .sm-page__icon').exists()).toBe(true)
    expect(wrapper.text()).toContain('node.control.title')
    expect(wrapper.find('[data-testid="node-control-view-stub"]').text()).toBe('node-123')

    await wrapper.find('button').trigger('click')
    expect(mocks.push).toHaveBeenCalledWith({ name: 'nodeList' })
  })
})
