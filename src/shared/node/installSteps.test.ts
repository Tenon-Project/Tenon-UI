import { describe, expect, it } from 'vitest'

import {
  installStatusColor,
  installStatusIcon,
  isInstallRunningStatus,
  normalizeInstallStatus,
} from './installSteps'

describe('normalizeInstallStatus', () => {
  it('映射全部状态码（含等待 sudo 密码的 7）', () => {
    expect(normalizeInstallStatus(1)).toBe('pending')
    expect(normalizeInstallStatus(2)).toBe('running')
    expect(normalizeInstallStatus(3)).toBe('success')
    expect(normalizeInstallStatus(4)).toBe('failed')
    expect(normalizeInstallStatus(5)).toBe('canceled')
    expect(normalizeInstallStatus(6)).toBe('waiting_online')
    expect(normalizeInstallStatus(7)).toBe('waiting_sudo_password')
  })

  it('接受字符串状态与数字字符串', () => {
    expect(normalizeInstallStatus('waiting_sudo_password')).toBe('waiting_sudo_password')
    expect(normalizeInstallStatus('7')).toBe('waiting_sudo_password')
    expect(normalizeInstallStatus('running')).toBe('running')
  })

  it('未知状态回退为 pending', () => {
    expect(normalizeInstallStatus(99)).toBe('pending')
    expect(normalizeInstallStatus(undefined)).toBe('pending')
    expect(normalizeInstallStatus('nope')).toBe('pending')
  })
})

describe('waiting_sudo_password 状态派生', () => {
  it('视为运行中，保留 SSE 与取消入口', () => {
    expect(isInstallRunningStatus(7)).toBe(true)
    expect(isInstallRunningStatus('waiting_sudo_password')).toBe(true)
    expect(isInstallRunningStatus(3)).toBe(false)
    expect(isInstallRunningStatus(4)).toBe(false)
  })

  it('使用 warning 颜色与 key 图标', () => {
    expect(installStatusColor(7)).toBe('warning')
    expect(installStatusIcon(7)).toBe('mdi-key-variant')
  })
})
