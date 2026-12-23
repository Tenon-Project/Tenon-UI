import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))

import RuntimePoolForm from './RuntimePoolForm.vue'
import type { RuntimePool } from '@/shared/api/workspace_runtime'

const DIGEST = 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const HISTORICAL = 'sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'

const selectStub = {
  props: ['items', 'label', 'modelValue'],
  emits: ['update:modelValue'],
  template: '<div class="v-select-stub" :data-label="label"><button v-for="item in items" :key="item.value ?? item.id" type="button" :data-value="item.value ?? item.id" @click="$emit(\'update:modelValue\', Array.isArray(modelValue) ? [...modelValue, item.value ?? item.id] : item.value ?? item.id)">{{ item.title ?? item.name }}</button></div>',
}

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
  'v-select': selectStub,
  'v-autocomplete': selectStub,
  'v-icon': true,
  'v-btn': { emits: ['click'], template: '<button type="button" @click="$emit(\'click\')"><slot /></button>' },
}

function mountForm(pool: RuntimePool | null = null) {
  return mount(RuntimePoolForm, {
    props: {
      modelValue: true,
      pool,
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

    expect(target.text()).toContain('workspaceRuntime.options.target.panel_local')
    expect(target.text()).toContain('workspaceRuntime.options.target.dedicated_hosts')
    expect(target.text()).toContain('workspaceRuntime.options.target.node_group')
    expect(target.text()).toContain('workspaceRuntime.options.target.fixed_node')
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

  it('keeps historical digests inspectable, shortened visually, and unchanged when saving an edited pool', async () => {
    const pool: RuntimePool = {
      id: 'pool-id', name: 'Existing pool', enabled: false, priority: 23, target_kind: 'panel_local',
      node_group_id: null, fixed_node_id: null, dedicated_host_ids: [], architectures: ['x86_64'],
      label_selector: { profile: 'safe' }, security_mode: 'trusted_single_tenant', storage_mode: 'node_local',
      allowed_image_digests: [DIGEST, HISTORICAL], pre_pull_images: false,
      cpu_capacity_millicores: 2500, memory_capacity_bytes: 4 * 1024 ** 3, disk_capacity_bytes: 20 * 1024 ** 3,
      max_running: 3, max_starting: 1, network_policy: { policy: 'existing' }, allow_fallback: false, fallback_pool_id: null,
      security_profile_version: 1, health: 'healthy', draining: false, drain_reason: '',
    }
    const wrapper = mountForm(pool)
    const rows = wrapper.findAll('.runtime-pool-image-row')
    expect(rows).toHaveLength(2)
    expect(rows[1].text()).toContain('workspaceRuntime.messages.historicalImage')
    const digest = rows[1].get('.runtime-pool-image-digest')
    expect(digest.attributes('title')).toBe(HISTORICAL)
    expect(digest.text()).toContain('…')
    expect(digest.text()).not.toBe(HISTORICAL)
    await wrapper.findAll('button').find(button => button.text() === 'common.actions.save')!.trigger('click')
    const { id: _id, security_profile_version: _version, health: _health, draining: _draining, drain_reason: _reason, ...expected } = pool
    expect(wrapper.emitted('submit')?.[0]?.[0]).toMatchObject(expected)
  })
})
