const PAGE_TABLE = '.sm-list-table--page, .sm-list-table--page-frame'
const HEIGHT = '--sm-page-table-height'

/** The marker is reserved for primary paginated lists, never dialogs or detail panes. */
export function observePageTables(root: HTMLElement): () => void {
  const tables = new Set<HTMLElement>()
  const ownedRegions = new Map<HTMLElement, boolean>()
  let frame = 0
  let disposed = false
  const schedule = () => {
    if (!disposed && !frame) frame = window.requestAnimationFrame(measure)
  }
  const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null
  function measure() {
    frame = 0
    if (disposed) return
    const height = window.visualViewport?.height ?? window.innerHeight
    const pageInset = window.innerWidth <= 600 ? 12 : window.innerWidth <= 960 ? 18 : 24
    for (const table of tables) {
      if (!table.getClientRects().length) continue
      const top = Math.max(0, table.getBoundingClientRect().top + window.scrollY)
      const value = `${Math.round(Math.max(Math.min(280, height * .7), height - top - pageInset))}px`
      if (table.style.getPropertyValue(HEIGHT) !== value) table.style.setProperty(HEIGHT, value)
      const regions = [...table.querySelectorAll<HTMLElement>(':scope > .v-table__wrapper, :scope > .sm-page-table__body, :scope > .sm-page-table__body > .v-table > .v-table__wrapper, :scope > .sm-page-table__body.v-table > .v-table__wrapper')]
      if (table.querySelector(':scope > table')) regions.push(table)
      for (const region of regions) {
        const scrollable = region.scrollHeight > region.clientHeight + 1 || region.scrollWidth > region.clientWidth + 1
        if (!scrollable && ownedRegions.has(region)) clearRegion(region)
        if (!scrollable || region.hasAttribute('tabindex')) continue
        region.tabIndex = 0
        const label = table.getAttribute('aria-label') || table.closest('section')?.querySelector('h1,h2,h3')?.textContent?.trim()
        const labelled = Boolean(label && !region.hasAttribute('role') && !region.hasAttribute('aria-label') && !region.hasAttribute('aria-labelledby'))
        if (labelled && label) { region.setAttribute('role', 'region'); region.setAttribute('aria-label', label) }
        ownedRegions.set(region, labelled)
      }
    }
  }
  function clearRegion(region: HTMLElement) {
    if (region.getAttribute('tabindex') === '0') region.removeAttribute('tabindex')
    if (ownedRegions.get(region)) { region.removeAttribute('role'); region.removeAttribute('aria-label') }
    ownedRegions.delete(region)
  }
  function reconcile() {
    for (const region of ownedRegions.keys()) if (!root.contains(region)) clearRegion(region)
    const next = new Set(root.querySelectorAll<HTMLElement>(PAGE_TABLE))
    for (const table of tables) {
      if (!next.has(table)) { resize?.unobserve(table); tables.delete(table); table.style.removeProperty(HEIGHT) }
    }
    for (const table of next) {
      if (!tables.has(table)) { tables.add(table); resize?.observe(table) }
    }
    schedule()
  }
  // Observe route/tab/table mount changes; resize observation catches header and responsive changes.
  const mutation = new MutationObserver(records => {
    const membershipChanged = records.some(record => [...record.addedNodes, ...record.removedNodes].some(node =>
      node instanceof HTMLElement && (node.matches(PAGE_TABLE) || Boolean(node.querySelector(PAGE_TABLE)))))
    if (membershipChanged) reconcile()
    else if (tables.size) schedule()
  })
  mutation.observe(root, { childList: true, subtree: true })
  resize?.observe(root)
  window.addEventListener('resize', schedule)
  window.visualViewport?.addEventListener('resize', schedule)
  reconcile()
  return () => {
    disposed = true
    mutation.disconnect()
    resize?.disconnect()
    window.cancelAnimationFrame(frame)
    window.removeEventListener('resize', schedule)
    window.visualViewport?.removeEventListener('resize', schedule)
    for (const table of tables) table.style.removeProperty(HEIGHT)
    for (const region of ownedRegions.keys()) clearRegion(region)
    tables.clear()
  }
}
