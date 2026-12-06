import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const source = readFileSync(resolve(__dirname, '../../src/views/plugin/PluginDevtools.vue'), 'utf8')
const zhSource = readFileSync(resolve(__dirname, '../../src/i18n/locales/zh-CN.ts'), 'utf8')
const enSource = readFileSync(resolve(__dirname, '../../src/i18n/locales/en.ts'), 'utf8')

function cssBlock(selector: string) {
  const start = source.indexOf(selector)
  expect(start).toBeGreaterThanOrEqual(0)
  const end = source.indexOf('\n}', start)
  expect(end).toBeGreaterThan(start)
  return source.slice(start, end)
}

describe('PluginDevtools layout contract', () => {
  it('keeps the plugin picker as a sticky panel with an internal list scroll', () => {
    expect(source).toContain('.plugin-devtools__plugins {')
    expect(source).toContain('position: sticky;')
    expect(source).toContain('top: 80px;')
    expect(source).toContain('height: calc(100dvh - 104px);')
    expect(source).toContain('.plugin-devtools__plugin-list {')
    expect(source).toContain('overflow: auto;')
    expect(source).toContain('.plugin-devtools__plugins :deep(.sm-panel__body) {')
    expect(source).toContain('overflow: hidden;')
  })

  it('keeps workspace tabs integrated with the panel header instead of styling them as a card', () => {
    const tabsBlock = cssBlock('.plugin-devtools__tabs {')

    expect(source).toContain('class="plugin-devtools__tabs" show-arrows')
    expect(tabsBlock).toContain('background: transparent;')
    expect(tabsBlock).toContain('box-shadow: none;')
    expect(tabsBlock).not.toContain('border:')
    expect(source).toContain('border-radius: 0;')
  })

  it('renders devtools output as structured summaries instead of raw JSON by default', () => {
    expect(source).toContain('plugin-devtools__result-body')
    expect(source).toContain("resultFieldLabel(item.key)")
    expect(source).toContain('storage.returns_sensitive_values')
    expect(source).toContain("t('plugin.devtools.values.noStructuredResult')")
    expect(source).not.toContain("t('plugin.devtools.values.rawResponse')")
    expect(source).not.toContain('rawResultJson')
    expect(source).not.toContain('<pre>{{ JSON.stringify(resultPayload || {}, null, 2) }}</pre>')
  })

  it('keeps API probe route choices concise and treats templates as an advanced control', () => {
    expect(source).toContain("title: String(route?.name || path)")
    expect(source).toContain('subtitle: [')
    expect(source).toContain('<template #selection="{ item }">')
    expect(source).toContain("item.raw?.title || item.title")
    expect(source).toContain('applyApiSchemaExamples(option)')
    expect(source).toContain('watch(apiMethod')
    expect(source).toContain('apiProbeContractHint')
    expect(source).toContain("t('plugin.devtools.fields.advancedRouteTemplate')")
    expect(source).toContain('selectedApiRouteSchemaSummary')
    expect(source).toContain('selectedApiRequestFields')
    expect(source).toContain('selectedApiQueryFields')
    expect(source).toContain('apiPayloadFieldValues')
    expect(source).toContain('setApiSchemaField')
    expect(source).toContain("t('plugin.devtools.values.requestJsonPreview')")
  })

  it('generates hook/action payload examples from declared contracts', () => {
    expect(source).toContain('selectedHookPayloadSchema')
    expect(source).toContain('selectedActionPayloadSchema')
    expect(source).toContain('applyHookPayloadExample')
    expect(source).toContain('applyActionPayloadExample')
    expect(source).toContain("t('plugin.devtools.fields.callablePayloadJson')")
    expect(source).toContain("t('plugin.devtools.commands.fillExample')")
  })

  it('shows model metadata, constraints, and pagination in the model workbench', () => {
    expect(source).toContain('title: String(model.name || model.table ||')
    expect(source).toContain("t('plugin.devtools.values.tableName'")
    expect(source).toContain("t('plugin.devtools.values.relationCount'")
    expect(source).toContain('fieldBadges(column)')
    expect(source).toContain('fieldRelation(column)')
    expect(source).toContain('modelRelations')
    expect(source).toContain('modelPagination.maxPage')
    expect(source).toContain('<v-pagination')
    expect(source).toContain('setModelPageSize')
  })

  it('shows model and audit pagination with explicit page status', () => {
    expect(source).toContain("t('plugin.devtools.values.pageIndex', { page: modelPagination.page")
    expect(source).toContain('auditPagination.maxPage')
    expect(source).toContain('setAuditPageSize')
    expect(source).toContain("t('plugin.devtools.values.pageIndex', { page: auditPagination.page")
  })

  it('does not expose Source Map as an empty primary tab', () => {
    expect(source).not.toContain('<v-tab value="source">')
    expect(source).not.toContain("tab === 'source'")
  })

  it('surfaces diagnostics as actionable next steps instead of only a registry dump', () => {
    expect(source).toContain('diagnosticsActions')
    expect(source).toContain("t('plugin.devtools.actions.completeApiContracts')")
    expect(source).toContain('resultActionItems')
    expect(source).toContain('diagnosticsCapabilityRows')
    expect(source).toContain('plugin-devtools__issue-list')
    expect(source).toContain('plugin-devtools__capability-grid')
    expect(source).toContain('scannedFilesLabel')
    expect(source).not.toContain("t('plugin.devtools.descriptions.actualUsage'")
    expect(source).not.toContain("t('plugin.devtools.descriptions.actualUiUsage'")
    expect(zhSource).toContain("noResultYet: '暂无结果'")
    expect(zhSource).toContain("fixSdkVersionDetail: '补 sdk_version'")
    expect(enSource).toContain("noResultYet: 'No result'")
    expect(enSource).toContain("fixSdkVersionDetail: 'Add sdk_version'")
  })

  it('does not let background diagnostics refresh replace the active probe result', () => {
    expect(source).toContain("loadDiagnostics({ showPanelResult: false })")
    expect(source).toContain('options.showPanelResult === true')
    expect(source).toContain("if (showPanelResult) showResult('diagnostics', diagnostics.value)")
  })

  it('formats event timestamp fallbacks instead of exposing raw API values', () => {
    expect(source).toContain('event.message || event.source || displayDateTime(event.created_at)')
  })

  it('disables plugin list sticky positioning once grid collapses to a single column at 960px', () => {
    const media960Start = source.indexOf('@media (max-width: 960px)')
    const media760Start = source.indexOf('@media (max-width: 760px)')
    expect(media960Start).toBeGreaterThan(-1)
    expect(media760Start).toBeGreaterThan(media960Start)
    const media960Block = source.slice(media960Start, media760Start)
    expect(media960Block).toContain('grid-template-columns: minmax(0, 1fr);')
    expect(media960Block).toContain('.plugin-devtools__plugins')
    expect(media960Block).toContain('position: static;')
    expect(media960Block).toContain('height: auto;')
  })

  it('guards async diagnostics/model/audit loads and clears stale results across switches', () => {
    expect(source).toContain('diagnosticsRequestToken')
    expect(source).toContain('modelRowsRequestToken')
    expect(source).toContain('auditRowsRequestToken')
    expect(source).toContain('function clearResult()')
    expect(source).not.toContain("showResult('hook-probe', {})")
    expect(source).not.toContain("showResult('action-probe', {})")
  })
})
