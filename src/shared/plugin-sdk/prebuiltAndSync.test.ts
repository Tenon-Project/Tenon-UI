import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearPluginEditGuards,
  createPluginLifecycleGuard,
  getPendingPluginUpdate,
  isPluginSubmissionBlocked,
  resolvePendingPluginUpdate,
} from './editGuard'
import {
  clearPrebuiltPluginCache,
  executePrebuiltEntry,
  type PrebuiltFrontendManifest,
} from './prebuiltLoader'
import {
  handlePluginRevokedEvent,
  handlePluginUpdatedEvent,
  onPluginRevoked,
  pluginRenderRevision,
  registerPluginCleanup,
} from './runtimeSync'
import { createPluginHttpClient, PluginHttpError } from './pluginHttpClient'
import axiosplus from '@/shared/api/http'

describe('prebuiltLoader & runtimeSync & editGuard', () => {
  beforeEach(() => {
    clearPrebuiltPluginCache()
    clearPluginEditGuards('demo-plugin')
    clearPluginEditGuards('clean-plugin')
    vi.restoreAllMocks()
  })

  it('executes prebuilt CJS entry and shared chunks without browser SFC compilation', async () => {
    const manifest: PrebuiltFrontendManifest = {
      schema_version: 1,
      format: 'tenon-cjs-v1',
      plugin_id: 'demo-plugin',
      build_hash: 'a'.repeat(64),
      prebuilt: true,
      production_strict: true,
      entries: {
        'DemoPage.vue': {
          js: 'assets/DemoPage.111.js',
          imports: ['assets/chunk-shared.222.js'],
          dynamic_imports: [],
          css: ['assets/DemoPage.333.css'],
          externals: ['vue'],
        },
      },
      chunks: {
        'assets/chunk-shared.222.js': {
          imports: [],
          dynamic_imports: [],
          css: [],
          sha256: 'b'.repeat(64),
          size: 40,
        },
      },
      styles: {},
      i18n: {},
      assets: {},
      files: {},
    }

    const getSpy = vi.spyOn(axiosplus, 'get').mockImplementation(async (url: string) => {
      if (url.includes('chunk-shared.222.js')) {
        return { data: 'exports.label = "prebuilt-shared";' }
      }
      if (url.includes('DemoPage.111.js')) {
        return {
          data: 'const s = require("./chunk-shared.222.js"); const v = require("vue"); exports.default = { name: "DemoPage", label: s.label, hasVue: Boolean(v) };',
        }
      }
      if (url.includes('DemoPage.333.css')) {
        return { data: '.demo-box { color: green; }' }
      }
      throw new Error(`unexpected url: ${url}`)
    })

    const comp: any = await executePrebuiltEntry(
      'demo-plugin',
      'DemoPage.vue',
      manifest,
      { vue: { ref: () => null } },
    )
    expect(comp.name).toBe('DemoPage')
    expect(comp.label).toBe('prebuilt-shared')
    expect(comp.hasVue).toBe(true)
    expect(getSpy).toHaveBeenCalledTimes(3)
    expect(document.querySelector('style[data-plugin-id="demo-plugin"]')?.textContent).toContain('.demo-box')

    // 同一 build_hash 再次执行应直接复用内存缓存，不重复拉取网络
    const comp2: any = await executePrebuiltEntry(
      'demo-plugin',
      'DemoPage.vue',
      manifest,
      { vue: { ref: () => null } },
    )
    expect(comp2.label).toBe('prebuilt-shared')
    expect(getSpy).toHaveBeenCalledTimes(3)
  })

  it('auto-switches clean pages on normal upgrade and protects unsaved edits', async () => {
    const revBefore = pluginRenderRevision['clean-plugin'] || 0
    handlePluginUpdatedEvent('clean-plugin', {
      version: '1.0.0',
      build_hash: 'h1',
      api_compat_version: '1',
      frontend_ready: true,
    })
    handlePluginUpdatedEvent('clean-plugin', {
      version: '1.0.0',
      build_hash: 'h2',
      api_compat_version: '1',
      frontend_ready: true,
    })
    expect(pluginRenderRevision['clean-plugin']).toBe(revBefore + 1)

    // 有未保存编辑时保留页面并等待用户决策；保存失败保留输入
    const guard = createPluginLifecycleGuard('demo-plugin')
    let shouldSaveSucceed = false
    guard.reportDirty(true, {
      label: '表单编辑',
      onSave: async () => shouldSaveSucceed,
      getRecoverySnapshot: () => ({ title: 'draft-title' }),
    })

    handlePluginUpdatedEvent('demo-plugin', {
      version: '1.0.0',
      build_hash: 'd1',
      api_compat_version: '1',
      frontend_ready: true,
    })
    const dirtyRevBefore = pluginRenderRevision['demo-plugin'] || 0
    handlePluginUpdatedEvent('demo-plugin', {
      version: '1.0.1',
      build_hash: 'd2',
      api_compat_version: '1',
      frontend_ready: true,
    })
    expect(pluginRenderRevision['demo-plugin'] || 0).toBe(dirtyRevBefore)
    expect(getPendingPluginUpdate('demo-plugin')?.buildHash).toBe('d2')

    // 取消或保存失败时保留输入与页面
    const cancelRes = await resolvePendingPluginUpdate('demo-plugin', 'cancel')
    expect(cancelRes.applied).toBe(false)
    const failRes = await resolvePendingPluginUpdate('demo-plugin', 'save_and_update')
    expect(failRes.applied).toBe(false)
    expect(failRes.reason).toBe('save_failed')

    // 保存成功后自动切换到新版
    shouldSaveSucceed = true
    const okRes = await resolvePendingPluginUpdate('demo-plugin', 'save_and_update')
    expect(okRes.applied).toBe(true)
    expect(pluginRenderRevision['demo-plugin']).toBe(dirtyRevBefore + 1)
    expect(getPendingPluginUpdate('demo-plugin')).toBeNull()
    guard.dispose()
  })

  it('waits during active submission and blocks incompatible submissions with recovery snapshot', async () => {
    const guard = createPluginLifecycleGuard('demo-plugin')
    guard.reportDirty(true, {
      getRecoverySnapshot: () => ({ script: 'train.py --epochs 3' }),
    })

    // 1. 提交中发生兼容升级 -> 等待提交结果；若结果未知先提示不强刷
    handlePluginUpdatedEvent('demo-plugin', {
      version: '1.0.0',
      build_hash: 's1',
      api_compat_version: '1',
      frontend_ready: true,
    })
    const submitId = guard.beginSubmit()
    const revBefore = pluginRenderRevision['demo-plugin'] || 0
    handlePluginUpdatedEvent('demo-plugin', {
      version: '1.0.1',
      build_hash: 's2',
      api_compat_version: '1',
      frontend_ready: true,
    })
    expect(getPendingPluginUpdate('demo-plugin')?.awaitingSubmit).toBe(true)
    guard.endSubmit(submitId, 'unknown')
    expect(getPendingPluginUpdate('demo-plugin')?.submitStatusUnknown).toBe(true)
    expect(pluginRenderRevision['demo-plugin'] || 0).toBe(revBefore)

    // 2. 新版接口不兼容 -> 阻止旧页面继续提交并保留可取回快照
    handlePluginUpdatedEvent('demo-plugin', {
      version: '2.0.0',
      build_hash: 's3',
      api_compat_version: '2',
      frontend_ready: true,
    })
    expect(isPluginSubmissionBlocked('demo-plugin')).toBe(true)
    expect(getPendingPluginUpdate('demo-plugin')?.recoverySnapshot).toEqual({
      script: 'train.py --epochs 3',
    })
    expect(() => guard.beginSubmit()).toThrow('PLUGIN_UPDATE_INCOMPATIBLE_BLOCKED')

    const http = createPluginHttpClient({ pluginId: 'demo-plugin' })
    await expect(http.post('/items', { name: 'x' })).rejects.toBeInstanceOf(PluginHttpError)
    guard.dispose()
  })

  it('revocation immediately closes subscriptions, clears caches and notifies listeners', () => {
    const closeSub = vi.fn()
    const revokedSpy = vi.fn()
    registerPluginCleanup('demo-plugin', closeSub)
    const unsubRevoked = onPluginRevoked(revokedSpy)

    sessionStorage.setItem('plugin:demo-plugin:draft', 'secret-temp')
    handlePluginRevokedEvent({ reason: 'plugin_disabled', pluginId: 'demo-plugin' })

    expect(closeSub).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem('plugin:demo-plugin:draft')).toBeNull()
    expect(revokedSpy).toHaveBeenCalledWith({ reason: 'plugin_disabled', pluginId: 'demo-plugin' })
    unsubRevoked()
  })
})
