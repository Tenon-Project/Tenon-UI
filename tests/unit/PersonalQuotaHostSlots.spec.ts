import { mount } from '@vue/test-utils'
import { defineComponent, h, reactive } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import UserInfoEdit from '@/layouts/UserInfo/user_info_edit.vue'
import Dashboard from '@/views/Dashboard.vue'

const session = vi.hoisted(() => ({ id: 7 as number | null }))
vi.mock('@/shared/session/user', () => ({ useSessionUserStore: () => reactive(session) }))
vi.mock('@/shared/plugin-sdk/HostSlot.vue', () => ({
  default: defineComponent({
    props: { slotId: String, props: Object },
    setup(props) { return () => h('div', { 'data-slot-id': props.slotId, 'data-user': (props.props?.user as { id: number })?.id }) },
  }),
}))
vi.mock('@/layouts/dashboard/dashboard_layout.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/UserInfo/changePassword.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/UserInfo/editUserInfo.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/UserInfo/loginDevices.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/UserInfo/TwoFactorStatus.vue', () => ({ default: { template: '<div />' } }))

describe('personal quota host slots', () => {
  it('mounts the profile slot with only the current user and the existing dashboard slot', () => {
    const profile = mount(UserInfoEdit)
    const dashboard = mount(Dashboard)
    expect(profile.get('[data-slot-id="user.profile.tabs"]').attributes('data-user')).toBe('7')
    expect(dashboard.find('[data-slot-id="dashboard.sections"]').exists()).toBe(true)
    profile.unmount()
    dashboard.unmount()
  })
  it('does not mount quota slots for an absent session user', () => {
    session.id = null
    const profile = mount(UserInfoEdit)
    const dashboard = mount(Dashboard)
    expect(profile.find('[data-slot-id="user.profile.tabs"]').exists()).toBe(false)
    expect(dashboard.find('[data-slot-id="dashboard.sections"]').exists()).toBe(false)
    profile.unmount()
    dashboard.unmount()
    session.id = 7
  })
})
