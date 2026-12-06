import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createAuthorizationRevision, createPluginPageNavigationResolver, invalidatePluginPageNavigation } from '@/shared/plugin-sdk/pageNavigation'
import { effectScope, ref } from 'vue'
import type { PluginPageComponentMeta } from '@/shared/plugin-sdk/pageResolver'

const page = { pluginId: 'fixture', path: '/plugins/fixture/items/one' }
const outside = { pluginId: '', path: '/' }
const component: PluginPageComponentMeta = {
  plugin_id: 'fixture', component_type: 'page', component_name: 'ItemPage',
  route_path: '/plugins/fixture/items/:itemId', entry_file: 'Item.vue', required_permission: 'fixture.read',
}

function setup() {
  let scope = 'reader:read'
  const loadComponents = vi.fn().mockResolvedValue([component])
  const canAccess = vi.fn().mockReturnValue(true)
  const resolve = createPluginPageNavigationResolver({ loadComponents, canAccess, authorizationScope: () => scope })
  return { resolve, loadComponents, canAccess, setScope: (next: string) => { scope = next } }
}

beforeEach(invalidatePluginPageNavigation)
describe('active plugin page navigation isolation', () => {
  it('rejects pending and cached declarations after an authorization ABA', async () => {
    const actor = ref('A'), scope = effectScope()
    const revision = scope.run(() => createAuthorizationRevision(() => actor.value))!
    let complete!: (value: PluginPageComponentMeta[]) => void
    const loadComponents = vi.fn().mockResolvedValue([component])
    const resolve = createPluginPageNavigationResolver({ loadComponents, canAccess: () => true, authorizationScope: () => String(revision.value) })
    await resolve(page, outside)
    actor.value = 'B'; actor.value = 'A'
    await resolve(page, page)
    expect(loadComponents).toHaveBeenCalledTimes(2)
    loadComponents.mockReturnValueOnce(new Promise(done => { complete = done }))
    const pending = resolve(page, outside)
    actor.value = 'B'; actor.value = 'A'
    complete([component])
    expect(await pending).toBeNull()
    scope.stop()
  })
  it('reuses only the active same-path page for query and hash navigation and rechecks permissions', async () => {
    const { resolve, loadComponents, canAccess } = setup()
    expect(await resolve(page, outside)).toEqual(component)
    expect(await resolve(page, page)).toEqual(component)
    expect(await resolve(page, page)).toEqual(component)
    expect(loadComponents).toHaveBeenCalledTimes(1)
    expect(canAccess).toHaveBeenCalledTimes(3)
  })

  it.each([
    { pluginId: 'fixture', path: '/plugins/fixture/items/two' },
    { pluginId: 'other', path: '/plugins/other/items/one' },
    { ...page, isDefaultPluginPage: true },
  ])('does not reuse a different resource, plugin or default route mode: %j', async target => {
    const { resolve, loadComponents } = setup()
    await resolve(page, outside)
    await resolve(target, page)
    expect(loadComponents).toHaveBeenCalledTimes(2)
  })

  it('reloads after leaving and returning instead of retaining a global resource cache', async () => {
    const { resolve, loadComponents } = setup()
    await resolve(page, outside)
    await resolve(page, outside)
    expect(loadComponents).toHaveBeenCalledTimes(2)
  })

  it.each(['another-reader:read', 'reader:no-permissions', 'uninitialized'])('does not reuse a changed authorization scope %s', async scope => {
    const { resolve, loadComponents, setScope } = setup()
    await resolve(page, outside)
    setScope(scope)
    await resolve(page, page)
    expect(loadComponents).toHaveBeenCalledTimes(2)
  })

  it('rejects a revoked permission even on the reuse path', async () => {
    const { resolve, canAccess } = setup()
    await resolve(page, outside)
    canAccess.mockReturnValue(false)
    expect(await resolve(page, page)).toBeNull()
  })

  it('invalidates the active declaration when the plugin catalog changes', async () => {
    const { resolve, loadComponents } = setup()
    await resolve(page, outside)
    invalidatePluginPageNavigation()
    loadComponents.mockResolvedValue([])
    expect(await resolve(page, page)).toBeNull()
    expect(loadComponents).toHaveBeenCalledTimes(2)
  })

  it.each(['scope', 'catalog'])('discards a pending catalog response after %s changes', async change => {
    const { resolve, loadComponents, setScope } = setup()
    let complete!: (value: PluginPageComponentMeta[]) => void
    loadComponents.mockReturnValue(new Promise(done => { complete = done }))
    const pending = resolve(page, outside)
    if (change === 'scope') setScope('different-reader')
    else invalidatePluginPageNavigation()
    complete([component])
    expect(await pending).toBeNull()
  })

  it('does not cache failures or invent a page when the catalog is unavailable', async () => {
    const { resolve, loadComponents } = setup()
    loadComponents.mockRejectedValueOnce(new Error('offline'))
    await expect(resolve(page, outside)).rejects.toThrow('offline')
    expect(await resolve(page, outside)).toEqual(component)
    expect(loadComponents).toHaveBeenCalledTimes(2)
  })
})
