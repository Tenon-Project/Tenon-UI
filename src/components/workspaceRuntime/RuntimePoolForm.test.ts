import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))

import RuntimePoolForm from './RuntimePoolForm.vue'

const DIGEST = 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'

const stubs = {
  'v-dialog': { props: ['modelValue'], template: '<section v-if="modelValue"><slot /></section>' },
  'v-card': { template: '<section><slot /></section>' },
  'v-card-title': { template: '<h2><slot /></h2>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-spacer': { template: '<span />' },
  'v-text-field': { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
  'v-switch': { props: ['modelValue'], template: '<input type="checkbox" :checked="modelValue" />' },
  'v-alert': { template: '<div role="alert"><slot /></div>' },
  'v-select': {
    props: ['items', 'label', 'modelValue'],
    emits: ['update:modelValue'],
    template: '<div class="v-select-stub" :data-label="label"><button v-for="item in items" :key="item.value ?? item.id" type="button" :data-value="item.value ?? item.id" @click="$emit(\'update:modelValue\', Array.isArray(modelValue) ? [...modelValue, item.value ?? item.id] : item.value ?? item.id)">{{ item.title ?? item.name }}</button></div>',
  },
  'v-btn': { emits: ['click'], template: '<button type="button" @click="$emit(\'click\')"><slot /></button>' },
}

function mountForm() {
  return mount(RuntimePoolForm, {
    props: {
      modelValue: true,
      pool: null,
      hosts: [],
      pools: [],
      targets: { nodes: [{ id: 'node-1', name: '节点一' }], node_groups: [{ id: 7, name: '集群一' }] },
      readyImages: [{ digest: DIGEST, label: 'code-server test image' }],
      submitting: false,
    },
    global: {
      stubs,
      mocks: { $t: (key: string) => key },
    },
  })
}

describe('RuntimePoolForm', () => {
  it('exposes panel, dedicated, node-group and fixed-node placement choices', () => {
    const wrapper = mountForm()
    const target = wrapper.get('[data-label="workspaceRuntime.fields.target"]')

    expect(target.text()).toContain('面板本机')
    expect(target.text()).toContain('专用主机')
    expect(target.text()).toContain('节点组')
    expect(target.text()).toContain('指定节点')
  })

  it('submits the chosen node-group target without leaking other target references', async () => {
    const wrapper = mountForm()

    await wrapper.find('input').setValue('开发节点组')
    await wrapper.get('[data-label="workspaceRuntime.fields.target"] [data-value="node_group"]').trigger('click')
    await wrapper.get('[data-label="workspaceRuntime.fields.nodeGroup"] [data-value="7"]').trigger('click')
    await wrapper.get('[data-label="workspaceRuntime.fields.imageDigests"] [data-value="' + DIGEST + '"]').trigger('click')
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text() === 'common.actions.save')!.trigger('click')

    expect(wrapper.emitted('submit')?.[0]?.[0]).toMatchObject({
      target_kind: 'node_group',
      node_group_id: 7,
      fixed_node_id: null,
      dedicated_host_ids: [],
      allowed_image_digests: [DIGEST],
    })
  })

  it('does not submit a node-backed target until its node or node group is selected', async () => {
    const wrapper = mountForm()

    await wrapper.find('input').setValue('缺少节点组')
    await wrapper.get('[data-label="workspaceRuntime.fields.target"] [data-value="node_group"]').trigger('click')
    await wrapper.get('[data-label="workspaceRuntime.fields.imageDigests"] [data-value="' + DIGEST + '"]').trigger('click')
    await wrapper.findAll('button').find(button => button.text() === 'common.actions.save')!.trigger('click')

    expect(wrapper.emitted('submit')).toBeUndefined()
    expect(wrapper.get('[role="alert"]').text()).toContain('workspaceRuntime.messages.invalidForm')
  })
})
