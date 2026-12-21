import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import {
  PluginDataTable,
  PluginDashboardFrame,
  PluginErrorState,
  PluginLazyMount,
  PluginPagination,
  PluginSchemaForm,
  PluginConfirmDialog,
  PluginUserAvatar,
  PluginUserIdentity,
  resolvePluginApiBase,
  resolveAvatarSeed,
} from './plugin-ui'
import { generatedAvatarDataUrl } from '../users/avatar'

describe('resolvePluginApiBase', () => {
  it('把 plugins 根补成本插件根', () => {
    expect(resolvePluginApiBase('/api/plugins', 'captcha-recaptcha'))
      .toBe('/api/plugins/captcha-recaptcha')
  })

  it('已是本插件根时幂等返回，不重复拼 pluginId', () => {
    expect(resolvePluginApiBase('/api/plugins/captcha-recaptcha', 'captcha-recaptcha'))
      .toBe('/api/plugins/captcha-recaptcha')
  })

  it('去掉末尾多余斜杠后再判断，避免拼出 //', () => {
    expect(resolvePluginApiBase('/api/plugins/', 'example-agent')).toBe('/api/plugins/example-agent')
    expect(resolvePluginApiBase('/api/plugins/example-agent/', 'example-agent'))
      .toBe('/api/plugins/example-agent')
  })

  it('空 apiBase 返回空串，让组件跳过请求而不是拼出相对路径', () => {
    expect(resolvePluginApiBase('', 'example-agent')).toBe('')
    expect(resolvePluginApiBase('   ', 'example-agent')).toBe('')
  })

  it('缺失 pluginId 时原样返回 base', () => {
    expect(resolvePluginApiBase('/api/plugins', '')).toBe('/api/plugins')
  })

  it('只拼一层：宿主改成传本插件根后，两种传法的结果必须一致', () => {
    const fromPluginsRoot = resolvePluginApiBase('/api/plugins', 'oauth2-github')
    const fromPluginRoot = resolvePluginApiBase('/api/plugins/oauth2-github', 'oauth2-github')
    expect(fromPluginsRoot).toBe(fromPluginRoot)
  })
})

describe('plugin ui components', () => {
  it('renders data table columns and rows', () => {
    const wrapper = mount(PluginDataTable, {
      props: {
        columns: [{ key: 'name', title: 'Name' }, { key: 'status', title: 'Status' }],
        items: [{ name: 'Job', status: 'running' }],
      },
    })

    expect(wrapper.text()).toContain('Name')
    expect(wrapper.text()).toContain('running')
  })

  it('emits retry from error state', async () => {
    const wrapper = mount(PluginErrorState, {
      props: { error: { message: 'failed' } },
    })

    await wrapper.get('button').trigger('click')

    expect(wrapper.text()).toContain('failed')
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })

  it('emits pagination updates within bounds', async () => {
    const wrapper = mount(PluginPagination, {
      props: { page: 1, pageSize: 10, total: 25 },
    })

    const buttons = wrapper.findAll('button')
    expect(buttons[0].attributes('disabled')).toBeDefined()
    await buttons[1].trigger('click')

    expect(wrapper.emitted('update:page')?.[0]).toEqual([2])
  })

  it('maps schema form field changes and submit payload', async () => {
    const wrapper = mount(PluginSchemaForm, {
      props: {
        schema: { properties: { title: { title: 'Title' } } },
        modelValue: { title: 'old' },
      },
    })

    await wrapper.get('input').setValue('new')
    await wrapper.get('form').trigger('submit')

    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([{ title: 'new' }])
    expect(wrapper.emitted('submit')?.[0]).toEqual([{ title: 'new' }])
  })

  it('renders lazy/dashboard/confirm helpers through the public UI module', async () => {
    const lazy = mount(PluginLazyMount, { props: { visible: true }, slots: { default: '<span>ready</span>' } })
    expect(lazy.text()).toContain('ready')

    const frame = mount(PluginDashboardFrame, { props: { title: 'Metrics' }, slots: { default: '<b>42</b>' } })
    expect(frame.text()).toContain('Metrics')
    expect(frame.text()).toContain('42')

    const dialog = mount(PluginConfirmDialog, { props: { modelValue: true, title: 'Delete?' } })
    await dialog.findAll('button')[1].trigger('click')
    expect(dialog.emitted('confirm')).toHaveLength(1)
    expect(dialog.emitted('update:modelValue')?.[0]).toEqual([false])
  })

  it('renders the shared generated avatar when no browser-safe image is available', () => {
    const wrapper = mount(PluginUserAvatar, {
      props: {
        seed: 'codex-browser-admin',
        src: 'stored-avatar-hash',
        alt: 'Codex Browser Admin',
      },
    })

    const image = wrapper.get('img')
    expect(image.attributes('src')).toContain('data:image/svg+xml')
    expect(image.attributes('alt')).toBe('Codex Browser Admin')
  })

  it('renders a reusable user identity with generated avatar and secondary username', () => {
    const wrapper = mount(PluginUserIdentity, {
      props: {
        user: {
          id: 3,
          username: 'codex_browser_admin_20260710',
          display_name: 'Codex Browser Admin',
        },
      },
    })

    expect(wrapper.text()).toContain('Codex Browser Admin')
    expect(wrapper.text()).toContain('@codex_browser_admin_20260710')
    expect(wrapper.get('img').attributes('src')).toContain('data:image/svg+xml')
  })

  it('renders the same avatar as the host top bar for the same user (username-first seed)', () => {
    const user = {
      id: 1,
      username: 'admin',
      userName: 'admin',
      real_name: '系统管理员',
      display_name: '系统管理员',
      email: 'admin@example.test',
    }
    const wrapper = mount(PluginUserIdentity, { props: { user } })

    // 顶栏 seed 口径：宿主 user store 快照（userName/realName 别名）
    const topBarAvatar = generatedAvatarDataUrl(resolveAvatarSeed(user))
    expect(wrapper.get('img').attributes('src')).toBe(topBarAvatar)
    // 回归断言：内部数值 id 不得优先于 username 参与 seed
    expect(wrapper.get('img').attributes('src')).toBe(generatedAvatarDataUrl('admin'))
    expect(wrapper.get('img').attributes('src')).not.toBe(generatedAvatarDataUrl('1'))
  })
})
