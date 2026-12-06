import { GRID_MAX_ROWS, toInt, type DashboardLayoutDefinition, type DashboardLayoutItem } from './layout'

export function visibleDashboardModules(
  modules: readonly DashboardLayoutItem[],
  definitions: readonly DashboardLayoutDefinition[],
  data: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {},
): DashboardLayoutItem[] {
  const available = new Set(definitions.map(item => item.moduleType))
  const visible = modules.filter(item => !item.hidden && typeof item.moduleType === 'string'
    && available.has(item.moduleType) && data[String(item.id)]?.unavailable !== true)
  const occupied = new Set<number>()
  for (const item of visible) {
    const y = Math.max(0, Math.min(GRID_MAX_ROWS - 1, toInt(item.y)))
    const height = Math.max(1, Math.min(GRID_MAX_ROWS - y, toInt(item.h, 1)))
    for (let row = y; row < y + height; row++) occupied.add(row)
  }
  const offsets: number[] = []
  let empty = 0
  for (let row = 0; row < GRID_MAX_ROWS; row++) {
    offsets[row] = empty
    if (!occupied.has(row)) empty++
  }
  return visible.map(item => {
    const y = Math.max(0, Math.min(GRID_MAX_ROWS - 1, toInt(item.y)))
    return { ...item, y: y - (offsets[y] ?? 0) }
  })
}
