import { describe, expect, it } from 'vitest'

import {
  formatInstallStepLabel,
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

describe('formatInstallStepLabel', () => {
  // 模拟 i18n：已知键返回可识别标签，未知键返回 MISSING 前缀；te 报告键是否存在。
  const knownLabels = new Set([
    'node.control.install.wizard.stepLabels.put_text',
    'node.control.install.wizard.stepLabels.prepare_install_dir',
  ])
  const t = (key: string): string => (knownLabels.has(key) ? `LABEL:${key}` : `MISSING:${key}`)
  const te = (key: string): boolean => knownLabels.has(key)

  it('裸 put_text token（新契约，不再拼远程路径）映射到写入配置标签', () => {
    expect(formatInstallStepLabel('put_text', t, te)).toBe(
      'LABEL:node.control.install.wizard.stepLabels.put_text',
    )
  })

  it('旧 put_text:<path> 形状仍映射到同一标签（兼容存量任务日志）', () => {
    expect(formatInstallStepLabel('put_text:/tmp/.tenon-abc123-config.toml', t, te)).toBe(
      'LABEL:node.control.install.wizard.stepLabels.put_text',
    )
  })

  it('已知步骤走 i18n 标签', () => {
    expect(formatInstallStepLabel('prepare_install_dir', t, te)).toBe(
      'LABEL:node.control.install.wizard.stepLabels.prepare_install_dir',
    )
  })

  it('未知步骤回退为原始 step', () => {
    expect(formatInstallStepLabel('some_unknown_step', t, te)).toBe('some_unknown_step')
  })

  it('空步骤返回 --', () => {
    expect(formatInstallStepLabel('', t, te)).toBe('--')
    expect(formatInstallStepLabel(undefined, t, te)).toBe('--')
  })
})
