import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zhCN from '@/i18n/locales/zh-CN'
import DockerComposeTab from './DockerComposeTab.vue'
import type { ComposeProject } from './types'

const i18n = createI18n({
  legacy: false,
  locale: 'zh-CN',
  messages: { 'zh-CN': zhCN },
})

const stubs = {
  'v-text-field': { template: '<input />' },
  'v-spacer': { template: '<span />' },
  'v-btn': { props: ['disabled', 'title'], template: '<button :disabled="disabled" :title="title" @click="$emit(\'click\')"><slot /></button>' },
  'v-chip': { template: '<span class="chip"><slot /></span>' },
  'v-menu': { template: '<div><slot name="activator" :props="{}" /><slot /></div>' },
  'v-list': { template: '<div><slot /></div>' },
  'v-list-item': { template: '<button class="menu-item" @click="$emit(\'click\')"><slot /></button>' },
  'v-list-item-title': { template: '<span><slot /></span>' },
  'v-divider': { template: '<hr />' },
  'v-progress-circular': { template: '<span />' },
  'v-icon': { template: '<i />' },
  'v-data-table': {
    props: ['items', 'headers', 'loading', 'search'],
    template: `
      <div class="data-table" :data-loading="String(loading)">
        <template v-if="!items.length">
          <slot name="no-data" />
        </template>
        <div v-for="item in items" :key="item.project" class="project-row">
          <slot name="item.project" :item="item" />
          <slot name="item.actions" :item="item" />
        </div>
      </div>
    `,
  },
}

describe('DockerComposeTab', () => {
  it('shows a loading state instead of empty state while projects are being fetched', () => {
    const wrapper = mount(DockerComposeTab, {
      props: { projects: [], loading: true },
      global: { plugins: [i18n], stubs },
    })

    expect(wrapper.find('[data-test="docker-compose-loading"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain(zhCN.node.control.docker.messages.noComposeProjects)
  })

  it('displays external host-discovered compose projects with host chip, config path, and safe lifecycle actions', async () => {
    const projects: ComposeProject[] = [
      {
        project: 'host-stack',
        managed: false,
        config_files: ['/srv/host-stack/docker-compose.yml'],
        working_dir: '/srv/host-stack',
        container_count: 3,
        running_count: 3,
      },
      {
        project: 'managed-stack',
        managed: true,
        path: '/var/lib/tenon/compose/managed-stack/compose.yml',
        container_count: 1,
        running_count: 1,
      },
    ]

    const wrapper = mount(DockerComposeTab, {
      props: { projects, loading: false },
      global: { plugins: [i18n], stubs },
    })

    const rows = wrapper.findAll('.project-row')
    expect(rows).toHaveLength(2)

    expect(rows[0].find('[data-test="docker-compose-external-chip"]').exists()).toBe(true)
    expect(rows[0].find('.docker-name-cell__secondary').text()).toBe('/srv/host-stack/docker-compose.yml')
    expect(rows[0].find('.docker-name-cell__secondary').attributes('title')).toContain('/srv/host-stack')
    const externalMenuItems = rows[0].findAll('.menu-item').map((el) => el.text())
    expect(externalMenuItems).toContain(zhCN.node.control.docker.actions.down)
    expect(externalMenuItems).toContain(zhCN.node.control.docker.actions.restart)
    expect(externalMenuItems).toContain(zhCN.node.control.docker.actions.viewLogs)
    expect(externalMenuItems).not.toContain(zhCN.common.actions.edit)
    expect(externalMenuItems).not.toContain(zhCN.common.actions.delete)

    await rows[0].find('button[title="启动项目"]').trigger('click')
    expect(wrapper.emitted('compose-op')?.[0]).toEqual([projects[0], 'up'])

    expect(rows[1].find('[data-test="docker-compose-external-chip"]').exists()).toBe(false)
    const managedMenuItems = rows[1].findAll('.menu-item').map((el) => el.text())
    expect(managedMenuItems).toContain(zhCN.common.actions.edit)
    expect(managedMenuItems).toContain(zhCN.common.actions.delete)
  })
})
