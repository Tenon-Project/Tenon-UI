import { describe, expect, it } from 'vitest'
import {
  SAFE_CONFIG_GROUPS,
  DEFAULT_SAFE_CONFIG,
  DOCKER_SAFE_CONFIG_OPTIONS,
  FILE_MANAGER_ROOT_OPTION,
  buildNodeConfig,
  createDefaultSafeConfig,
} from './nodeConfig'

describe('nodeConfig', () => {
  it('exports the file manager root option used by the node create dialogs', () => {
    expect(FILE_MANAGER_ROOT_OPTION).toMatchObject({
      key: 'file_manager_root',
      type: 'string',
      requires: 'allow_custom_file_manager_root',
    })
  })

  it('keeps the browser-facing js shim aligned with the TypeScript source', async () => {
    const runtimeModule = await import('./nodeConfig.js')

    expect(runtimeModule.FILE_MANAGER_ROOT_OPTION).toMatchObject({
      key: 'file_manager_root',
      type: 'string',
      requires: 'allow_custom_file_manager_root',
    })
    expect(runtimeModule.DEFAULT_SAFE_CONFIG.docker_compose_manage).toBe(false)
  })

  it('keeps docker compose support in the safe config defaults and option registry', () => {
    expect(DEFAULT_SAFE_CONFIG.docker_compose_manage).toBe(false)
    expect(createDefaultSafeConfig().docker_compose_manage).toBe(false)
    expect(DOCKER_SAFE_CONFIG_OPTIONS.map((item) => item.key)).toContain('docker_compose_manage')
  })

  it('keeps system operations opt-in and emits the explicit agent safety switch', () => {
    expect(DEFAULT_SAFE_CONFIG.system_operation).toBe(false)
    expect(createDefaultSafeConfig().system_operation).toBe(false)
    expect(SAFE_CONFIG_GROUPS.find((group) => group.key === 'system')?.options.map((item) => item.key)).toContain('system_operation')
    const node = { node_uuid: 'bcc158a4-7bd2-4512-bae1-58d084a99325', node_name: 'node-a', node_token: 'token' }
    expect(buildNodeConfig('https://panel.example.test', node)).toContain('node_uuid = "' + node.node_uuid + '"')
    expect(() => buildNodeConfig('https://panel.example.test', { ...node, node_uuid: '' })).toThrow()
    expect(buildNodeConfig('https://panel.example.test', node, {
      system_operation: true,
    })).toContain('system_operation = true')
  })
})
