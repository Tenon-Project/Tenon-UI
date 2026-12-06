import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  acceptPluginAgreementsApi: vi.fn(),
  getPluginDetailApi: vi.fn(),
  installPackageApi: vi.fn(),
  listPackagesApi: vi.fn(),
  showSuccess: vi.fn(),
  showWarning: vi.fn(),
}))

vi.mock('@/shared/api/plugins', () => ({
  acceptPluginAgreementsApi: (...args: any[]) => mocks.acceptPluginAgreementsApi(...args),
  getPluginDetailApi: (pluginId: string) => mocks.getPluginDetailApi(pluginId),
  installPackageApi: (...args: any[]) => mocks.installPackageApi(...args),
  listPackagesApi: (pluginId: string) => mocks.listPackagesApi(pluginId),
  uninstallPackageApi: vi.fn(),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showApiSuccess: vi.fn(),
    showSuccess: (...args: any[]) => mocks.showSuccess(...args),
    showWarning: (...args: any[]) => mocks.showWarning(...args),
  },
}))

vi.mock('@/scripts/utils/apiError', () => ({
  showRequestError: vi.fn(),
}))

vi.mock('@/scripts/utils/dialogs', () => ({
  default: { confirm: vi.fn() },
}))

import PackageManageDialog from './PackageManageDialog.vue'

const pluginDetail = {
  id: 'risk-plugin',
  name: 'Risk Plugin',
  agreements: [{
    id: 'pip-risk',
    title: '高风险依赖来源',
    content: '允许插件从 VCS、本地路径或额外 pip index 安装依赖。',
    version: '1',
  }],
  accepted_agreements: {},
  risk_acceptance: {
    pip_sources: [{ agreement: 'pip-risk' }],
  },
}

describe('PackageManageDialog risk agreements', () => {
  beforeEach(() => {
    mocks.acceptPluginAgreementsApi.mockReset()
    mocks.acceptPluginAgreementsApi.mockResolvedValue({ status: 1 })
    mocks.getPluginDetailApi.mockReset()
    mocks.getPluginDetailApi.mockResolvedValue({ data: pluginDetail })
    mocks.installPackageApi.mockReset()
    mocks.installPackageApi.mockResolvedValue({ status: 1 })
    mocks.listPackagesApi.mockReset()
    mocks.listPackagesApi.mockResolvedValue({ data: [] })
    mocks.showSuccess.mockReset()
    mocks.showWarning.mockReset()
  })

  function mountDialog() {
    return shallowMount(PackageManageDialog, {
      props: {
        modelValue: true,
        pluginId: 'risk-plugin',
        pluginName: 'Risk Plugin',
      },
      global: {
        mocks: {
          $t: (key: string) => key,
          $i18n: { locale: 'zh-CN' },
        },
      },
    })
  }

  it('blocks risky package installation until the declared risk agreement is accepted', async () => {
    const wrapper = mountDialog()
    await (wrapper.vm as any).loadPackages()

    ;(wrapper.vm as any).newPackage = 'private-pkg --extra-index-url https://packages.example/simple'

    expect((wrapper.vm as any).packageLooksRisky()).toBe(true)
    expect((wrapper.vm as any).hasAcceptedPackageRisk()).toBe(false)

    await (wrapper.vm as any).installPackage()

    expect(mocks.installPackageApi).not.toHaveBeenCalled()
    expect((wrapper.vm as any).packageInstallError).toBe('plugin.package.riskRequiredBeforeInstall')
  })

  it('accepts package risk agreements through the existing agreement API', async () => {
    const acceptedDetail = {
      ...pluginDetail,
      accepted_agreements: { 'pip-risk': '1' },
    }
    mocks.getPluginDetailApi
      .mockResolvedValueOnce({ data: pluginDetail })
      .mockResolvedValueOnce({ data: acceptedDetail })

    const wrapper = mountDialog()
    await (wrapper.vm as any).loadPackages()
    ;(wrapper.vm as any).selectedRiskAgreementIds = ['pip-risk']

    await (wrapper.vm as any).acceptPackageRiskAgreements()

    expect(mocks.acceptPluginAgreementsApi).toHaveBeenCalledWith('risk-plugin', ['pip-risk'])
    expect((wrapper.vm as any).hasAcceptedPackageRisk()).toBe(true)
  })
})
