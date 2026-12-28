// Test-only host fixture contract for plugin browser tests. The helpers
// exercise the visible login flow against synthetic routes; this entry point
// is not exposed to runtime plugins or included in the production UI SDK.
export { apiData, apiJson, loginThroughUi } from './auth'
export type { E2EUser } from './auth'
