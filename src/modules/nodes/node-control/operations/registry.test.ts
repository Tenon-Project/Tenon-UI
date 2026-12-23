import { describe, expect, it, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import zhCN from '@/i18n/locales/zh-CN'
import zhTW from '@/i18n/locales/zh-TW'
import en from '@/i18n/locales/en'
import ja from '@/i18n/locales/ja'

// 该测试真实加载全部操作面板实现，其中 Docker 面板会间接引入代码编辑器，
// 编辑器的 worker 在 happy-dom 下无法实例化。这里只关心模块能否加载，
// 因此把 worker 入口替换为空实现。
vi.mock('monaco-yaml/yaml.worker?worker', () => ({ default: class { postMessage() {} terminate() {} } }))
vi.mock('monaco-editor/editor/editor.worker.js?worker', () => ({ default: class { postMessage() {} terminate() {} } }))
vi.mock('monaco-editor/language/json/json.worker.js?worker', () => ({ default: class { postMessage() {} terminate() {} } }))

import {
  NODE_OPERATION_GROUPS,
  NODE_OPERATION_SPECS,
  NODE_WORKSPACE_KEPT_PANEL_NAMES,
  findNodeOperation,
  isNodeOperationVisible,
  resolveNodeOperationId,
} from './registry'

describe('node operation registry', () => {
  it('resolves every navigation label in all supported locales', () => {
    const messages = { 'zh-CN': zhCN, 'zh-TW': zhTW, en, ja }
    const i18n = createI18n({ legacy: false, locale: 'zh-CN', messages })
    for (const locale of Object.keys(messages) as Array<keyof typeof messages>) {
      for (const operation of NODE_OPERATION_SPECS) {
        expect(i18n.global.te(operation.labelKey, locale), `${locale}: ${operation.labelKey}`).toBe(true)
      }
    }
  })
  it('publishes one frozen catalog containing every mature node operation in four tracks', () => {
    expect(Object.isFrozen(NODE_OPERATION_SPECS)).toBe(true)
    expect(NODE_OPERATION_GROUPS).toEqual(['overview', 'observe', 'operate', 'maintain'])
    expect(new Set(NODE_OPERATION_SPECS.map((spec) => spec.id)).size).toBe(NODE_OPERATION_SPECS.length)
    expect(NODE_OPERATION_SPECS.map((spec) => spec.id)).toEqual([
      'overview',
      'storage',
      'performance',
      'events',
      'alarm-rules',
      'diagnostics-logs',
      'processes',
      'terminal',
      'files',
      'remote-desktop',
      'containers',
      'install',
      'system-maintenance',
      'services',
      'firewall',
      'assets-security',
      'access-control',
      'system-users',
    ])
    expect(NODE_OPERATION_SPECS.every((spec) => Object.isFrozen(spec))).toBe(true)
    expect(NODE_OPERATION_SPECS.find((spec) => spec.id === 'processes')?.availability).toBe('online')
    expect(NODE_OPERATION_SPECS.find((spec) => spec.id === 'services')?.icon).toBe('mdi-cog-outline')
    expect(NODE_OPERATION_SPECS.find((spec) => spec.id === 'firewall')?.icon).toBe('mdi-shield-lock-outline')
    expect(NODE_WORKSPACE_KEPT_PANEL_NAMES).toEqual([
      'OverviewPanel',
      'StoragePanel',
      'PerformancePanel',
      'EventPanel',
      'AlarmRulesPanel',
      'DiagnosticsLogsPanel',
      'ProcessPanel',
      'TerminalPanel',
      'FilePanel',
      'RemoteDesktopPanel',
      'DockerPanel',
      'InstallPanel',
      'SystemMaintenancePanel',
      'ServicesPanel',
      'FirewallPanel',
      'AssetsSecurityPanel',
      'AccessControlPanel',
      'SystemUsersPanel',
    ])
  })

  it('caches every operation so panel switches never destroy filter or session state', () => {
    // include 列表必须覆盖全部面板：任何遗漏都会让该面板每次切回都重挂载。
    expect(NODE_WORKSPACE_KEPT_PANEL_NAMES).toHaveLength(NODE_OPERATION_SPECS.length)
    expect(new Set(NODE_WORKSPACE_KEPT_PANEL_NAMES).size).toBe(NODE_OPERATION_SPECS.length)
  })

  it('restores the requested panel from the query and decodes existing agent deep links', () => {
    expect(resolveNodeOperationId({ panel: 'files', tab: 'Docker' })).toBe('files')
    expect(resolveNodeOperationId({ tab: 'SystemMaintenance' })).toBe('system-maintenance')
    expect(resolveNodeOperationId({ panel: 'system-management' })).toBe('services')
    expect(resolveNodeOperationId({ tab: 'SystemManagement' })).toBe('services')
    expect(resolveNodeOperationId({ panel: 'firewall' })).toBe('firewall')
    expect(resolveNodeOperationId({})).toBe('overview')
    expect(resolveNodeOperationId({ panel: 'unknown' })).toBe('overview')
  })

  it('hides privileged panels fail-closed when effectivePermissions is null or empty', () => {
    const overview = findNodeOperation('overview')
    const terminal = findNodeOperation('terminal')
    const accessControl = findNodeOperation('access-control')
    const install = findNodeOperation('install')
    const nodeSafeFlags = { connect_terminal: true }
    expect(isNodeOperationVisible(overview, null)).toBe(true)
    expect(isNodeOperationVisible(terminal, null)).toBe(false)
    expect(isNodeOperationVisible(accessControl, null)).toBe(false)
    expect(isNodeOperationVisible(terminal, [])).toBe(false)
    expect(isNodeOperationVisible(terminal, ['node.terminal.connect'], nodeSafeFlags)).toBe(true)
    expect(isNodeOperationVisible(accessControl, ['*'])).toBe(true)
    // 远程安装 / Agent 升级对 node.edit 与 node.maintenance.manage 任一权限开放。
    expect(isNodeOperationVisible(install, ['node.edit'])).toBe(true)
    expect(isNodeOperationVisible(install, ['node.maintenance.manage'])).toBe(true)
    expect(isNodeOperationVisible(install, ['node.view', 'node.maintenance.execute'])).toBe(false)
    // 服务与防火墙各自受对应读权限门控。
    const services = findNodeOperation('services')
    const firewall = findNodeOperation('firewall')
    expect(isNodeOperationVisible(services, ['node.service.read'])).toBe(true)
    expect(isNodeOperationVisible(services, ['node.firewall.read'])).toBe(false)
    expect(isNodeOperationVisible(firewall, ['node.firewall.read'])).toBe(true)
    expect(isNodeOperationVisible(firewall, ['node.service.read'])).toBe(false)
  })

  it('hides node-side gated panels fail-closed unless the node enables their safe flags', () => {
    const overview = findNodeOperation('overview')
    const terminal = findNodeOperation('terminal')
    const processes = findNodeOperation('processes')
    const permissions = ['*']
    // 节点状态未知（null）或开关未启用（{}）都按隐藏处理：面板在节点未开启时完全不可用，
    // 展示出来只会让用户撞上空面板或报错，直接隐藏。
    expect(isNodeOperationVisible(terminal, permissions, null)).toBe(false)
    expect(isNodeOperationVisible(terminal, permissions, {})).toBe(false)
    expect(isNodeOperationVisible(terminal, permissions, { connect_terminal: false })).toBe(false)
    expect(isNodeOperationVisible(terminal, permissions, { connect_terminal: true })).toBe(true)
    expect(isNodeOperationVisible(processes, permissions, { process_list: true })).toBe(true)
    expect(isNodeOperationVisible(processes, permissions, { process_list: false, file_manager: true })).toBe(false)
    // 无节点侧开关的功能域不受 safe flag 影响。
    expect(isNodeOperationVisible(overview, permissions, null)).toBe(true)
  })

  it('loads an implementation for every registered operation', async () => {
    const modules = await Promise.all(NODE_OPERATION_SPECS.map((spec) => spec.load()))
    expect(modules).toHaveLength(NODE_OPERATION_SPECS.length)
    expect(modules.every((module) => Boolean(module.default))).toBe(true)
  }, 60000)
})
