/**
 * locale 键集一致性（parity）测试。
 *
 * 四个 locale（zh-CN / en / ja / zh-TW）的键集必须完全一致：任一 locale
 * 缺键都会让对应语言的用户看到裸 key（`te()` 检查失败后原样回显），多出
 * 的死键则会在下次翻译同步时被误当作"已有翻译"而漏改。
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

import en from './locales/en'
import ja from './locales/ja'
import zhCN from './locales/zh-CN'
import zhTW from './locales/zh-TW'

type LocaleTree = Record<string, unknown>

const LOCALES: Record<string, LocaleTree> = { zhCN, en, ja, zhTW }

/** 深度展开嵌套对象为点路径键集（叶子节点）。 */
function flattenKeys(tree: LocaleTree, prefix = '', out: Set<string> = new Set()): Set<string> {
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      flattenKeys(value as LocaleTree, path, out)
    } else {
      out.add(path)
    }
  }
  return out
}

function leafCount(tree: LocaleTree, prefix = ''): number {
  let count = 0
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      count += leafCount(value as LocaleTree, path)
    } else {
      count += 1
    }
  }
  return count
}

describe('locale parity', () => {
  const base = flattenKeys(LOCALES.zhCN)
  const baseSize = leafCount(LOCALES.zhCN)

  it('权限组列表和编辑器的静态文案在四种语言中均可解析', () => {
    const files = [
      '../layouts/admin/permission_group_layout.vue',
      '../components/permission/PermissionGroupEditorDialog.vue',
      '../components/dialogs/users/editUserPermission.vue',
    ]
    const required = new Set(files.flatMap((file) => {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8')
      return Array.from(source.matchAll(/\bt\('([^']+)'/g), (match) => match[1])
    }))
    for (const [name, tree] of Object.entries(LOCALES)) {
      const keys = flattenKeys(tree)
      expect([...required].filter((key) => !keys.has(key)), `${name} 缺少权限界面文案`).toEqual([])
    }
  })

  it('四个 locale 的叶子键集与 zh-CN 完全一致', () => {
    for (const [name, tree] of Object.entries(LOCALES)) {
      const keys = flattenKeys(tree)
      const missing = [...base].filter((key) => !keys.has(key))
      const extra = [...keys].filter((key) => !base.has(key))
      expect(
        { locale: name, missing: missing.slice(0, 20), extra: extra.slice(0, 20), missingCount: missing.length, extraCount: extra.length },
        `${name} 与 zh-CN 键集不一致`,
      ).toEqual({ locale: name, missing: [], extra: [], missingCount: 0, extraCount: 0 })
      expect(leafCount(tree), `${name} 叶子数应与 zh-CN 一致`).toBe(baseSize)
    }
  })

  it('P1-8 废除的审批过期键不再出现在任何 locale', () => {
    for (const [name, tree] of Object.entries(LOCALES)) {
      const keys = flattenKeys(tree)
      expect(keys.has('approval.expiresAt'), `${name} 不应再含 approval.expiresAt`).toBe(false)
      expect(keys.has('approval.detail.expiresAt'), `${name} 不应再含 approval.detail.expiresAt`).toBe(false)
      expect(keys.has('audit.action.expireApprovalRequests'), `${name} 不应再含审计过期动作键`).toBe(false)
    }
  })

  it('P1-10 补齐的权限键在全部 locale 存在', () => {
    const required = [
      'permission.agent.use',
      'permission.agent.use.desc',
      'permission.agent.manage',
      'permission.agent.manage.desc',
      'permission.agent.execute',
      'permission.agent.execute.desc',
      'permission.agent.skillUse',
      'permission.agent.skillUse.desc',
      'permission.agent.skillManage',
      'permission.agent.skillManage.desc',
      'permission.agent.mcpInvoke',
      'permission.agent.mcpInvoke.desc',
      'permission.agent.mcpManage',
      'permission.agent.mcpManage.desc',
      'permission.agent.panelHost',
      'permission.agent.panelHost.desc',
      'permission.node.clusterMaintenanceView',
      'permission.node.clusterMaintenanceView.desc',
      'permission.node.clusterMaintenanceExecute',
      'permission.node.clusterMaintenanceExecute.desc',
      'permission.node.clusterMaintenanceRelease',
      'permission.node.clusterMaintenanceRelease.desc',
    ]
    for (const [name, tree] of Object.entries(LOCALES)) {
      const keys = flattenKeys(tree)
      const missing = required.filter((key) => !keys.has(key))
      expect(missing, `${name} 缺少权限键`).toEqual([])
    }
  })

  it('zh-CN 拥有顶层 config 设置文案段（与 en 同键集）', () => {
    const enConfig = flattenKeys(LOCALES.en.config as LocaleTree)
    const zhConfig = flattenKeys(LOCALES.zhCN.config as LocaleTree)
    const missing = [...enConfig].filter((key) => !zhConfig.has(key))
    expect(missing, `zh-CN config 段缺少键：${missing.slice(0, 20)}`).toEqual([])
    expect(zhConfig.size).toBeGreaterThan(50)
  })

  it('LP 服务端错误与编辑器冲突提示键在全部 locale 存在', () => {
    const required = [
      'api.permission.versionConflict',
      'permissionManagement.messages.conflictReloading',
      'permissionManagement.messages.parentLoadFailed',
      'permissionManagement.mode.userGlobalTempNotice',
      'permissionManagement.actions.retry',
    ]
    for (const [name, tree] of Object.entries(LOCALES)) {
      const keys = flattenKeys(tree)
      const missing = required.filter((key) => !keys.has(key))
      expect(missing, `${name} 缺少 LP 错误/交互键`).toEqual([])
    }
  })
})
