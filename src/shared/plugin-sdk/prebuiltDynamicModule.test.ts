import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineAsyncComponent, defineComponent, h, nextTick, type Component } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import axiosplus from '@/shared/api/http'
import { clearPrebuiltPluginCache, executePrebuiltEntry, type PrebuiltFrontendManifest } from './prebuiltLoader'

function manifest(buildHash = 'a'.repeat(64)): PrebuiltFrontendManifest {
  return {
    schema_version: 1,
    format: 'tenon-cjs-v1',
    plugin_id: 'dynamic-fixture',
    build_hash: buildHash,
    prebuilt: true,
    production_strict: true,
    entries: {
      'Page.vue': { js: 'assets/Page.js', imports: [], dynamic_imports: ['assets/lazy.js'], css: [] },
    },
    chunks: {
      'assets/lazy.js': { imports: ['assets/shared.js'], dynamic_imports: [], css: ['assets/lazy.css'], sha256: 'b'.repeat(64), size: 100 },
    },
    styles: {},
    i18n: {},
    assets: {},
    files: {},
  }
}

function fixtures(lazyCode: string) {
  const entryCode = 'exports.default = { load: () => __tenonLoadChunk("./lazy.js"), raw: () => require("./lazy.js") };'
  const codes: Record<string, string> = {
    'Page.js': entryCode,
    'lazy.js': lazyCode,
    'shared.js': 'exports.text = "loaded panel";',
    'lazy.css': '.lazy-panel { display: block; }',
  }
  return vi.spyOn(axiosplus, 'get').mockImplementation(async (url) => {
    const filename = String(url).split('?')[0].split('/').at(-1)!
    if (!(filename in codes)) throw new Error('unexpected fixture asset')
    return { data: codes[filename] }
  })
}

interface Entry {
  load: () => Promise<Record<string | symbol, unknown>>
  raw: () => Record<string | symbol, unknown>
}
async function loadEntry(buildHash?: string): Promise<Entry> {
  return await executePrebuiltEntry('dynamic-fixture', 'Page.vue', manifest(buildHash), { vue: { h } }) as Entry
}

describe('prebuilt dynamic CJS module interop', () => {
  beforeEach(() => { clearPrebuiltPluginCache(); vi.restoreAllMocks() })

  it('renders a privately split CJS default component and retains named exports without mutating static requires', async () => {
    fixtures('const v = require("vue"); const s = require("./shared.js"); exports.default = { setup: () => () => v.h("div", { class: "lazy-panel" }, s.text) }; exports.count = 7;')
    const entry = await loadEntry()
    const result = await entry.load()
    expect(result[Symbol.toStringTag]).toBe('Module')
    expect(result.default).toBe(entry.raw().default)
    expect(result.count).toBe(7)
    expect(entry.raw()[Symbol.toStringTag]).toBeUndefined()
    expect(await entry.load()).toBe(result)
    const AsyncPanel = defineAsyncComponent({ loader: entry.load as () => Promise<Component> })
    const wrapper = mount(defineComponent({ setup: () => () => h(AsyncPanel) }))
    try {
      await flushPromises()
      await nextTick()
      expect(wrapper.get('.lazy-panel').text()).toBe('loaded panel')
      expect(document.querySelector('[data-plugin-prebuilt-css="assets/lazy.css"]')?.textContent).toContain('.lazy-panel')
    } finally { wrapper.unmount() }
  })

  it('preserves existing ESM markers and identity for entry-style exports', async () => {
    fixtures('Object.defineProperties(exports,{__esModule:{value:true},[Symbol.toStringTag]:{value:"Module"}}); exports.default={name:"Marked"}; exports.named="named";')
    const entry = await loadEntry()
    const result = await entry.load()
    expect(result).toBe(entry.raw())
    expect(result[Symbol.toStringTag]).toBe('Module')
    expect(result.named).toBe('named')
  })

  it('keeps dynamic named exports accessible and scopes the namespace to each build', async () => {
    fixtures('exports.named={name:"NamedPanel"};')
    const first = await loadEntry()
    const a = await first.load()
    expect(a.named).toBe(first.raw().named)
    expect(a.default).toBeUndefined()
    expect(a[Symbol.toStringTag]).toBe('Module')
    const second = await loadEntry('c'.repeat(64))
    const b = await second.load()
    expect(b).not.toBe(a)
    expect(b.named).not.toBe(a.named)
  })
})
