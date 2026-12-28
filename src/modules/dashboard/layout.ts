export const GRID_COLUMNS = 12
export const GRID_MAX_ROWS = 96
export const DEFAULT_GRID = {
  columns: GRID_COLUMNS,
  rowHeight: 72,
  gap: 10,
}

type GridInput = number | string | null | undefined

export interface DashboardLayoutItem {
  id?: string
  moduleType?: string
  x?: GridInput
  y?: GridInput
  w?: GridInput
  h?: GridInput
  displayMode?: string
  hidden?: boolean
  displayConfig?: Record<string, unknown>
  dataConfig?: Record<string, unknown>
  [key: string]: unknown
}

export interface DashboardLayoutDefinition {
  moduleType: string
  layoutConstraints?: LayoutConstraints
  [key: string]: unknown
}

interface LayoutConstraints {
  minW?: GridInput
  minH?: GridInput
  maxW?: GridInput
  maxH?: GridInput
  defaultW?: GridInput
  defaultH?: GridInput
  [key: string]: unknown
}

interface GridRect extends DashboardLayoutItem {
  x: number
  y: number
  w: number
  h: number
}

interface GridDelta {
  dx: number
  dy: number
}

interface CandidateOptions {
  origin?: DashboardLayoutItem
  seeds?: DashboardLayoutItem[]
  anchor?: DashboardLayoutItem | null
  preferredDelta?: GridDelta
}

interface DashboardLayout {
  grid?: Record<string, unknown>
  modules?: DashboardLayoutItem[]
  [key: string]: unknown
}

export function toInt(value: GridInput, fallback = 0): number {
  const parsed = Number.parseInt(String(value ?? ""), 10)
  return Number.isFinite(parsed) ? parsed : fallback
}

function toGridNumber(value: GridInput): number | null {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function normalizeRectForCheck(item: DashboardLayoutItem | null | undefined): GridRect | null {
  const x = toGridNumber(item?.x)
  const y = toGridNumber(item?.y)
  const w = toGridNumber(item?.w)
  const h = toGridNumber(item?.h)
  if (x === null || y === null || w === null || h === null) return null
  if (w <= 0 || h <= 0) return null
  return { ...item, x, y, w, h }
}

export function rectsOverlap(a: DashboardLayoutItem, b: DashboardLayoutItem): boolean {
  const rectA = normalizeRectForCheck(a)
  const rectB = normalizeRectForCheck(b)
  if (!rectA || !rectB) return false
  return (
    rectA.x < rectB.x + rectB.w &&
    rectA.x + rectA.w > rectB.x &&
    rectA.y < rectB.y + rectB.h &&
    rectA.y + rectA.h > rectB.y
  )
}

export function hasOverlap(items: DashboardLayoutItem[]): boolean {
  return items.some((item, index) => (
    items.slice(index + 1).some(other => rectsOverlap(item, other))
  ))
}

export function clampSize(item: DashboardLayoutItem, constraints: LayoutConstraints = {}) {
  const minW = Math.max(1, Math.min(GRID_COLUMNS, toInt(constraints.minW, 3)))
  const minH = Math.max(1, Math.min(GRID_MAX_ROWS, toInt(constraints.minH, 2)))
  const maxW = Math.max(minW, Math.min(GRID_COLUMNS, toInt(constraints.maxW, GRID_COLUMNS)))
  const maxH = Math.max(minH, Math.min(GRID_MAX_ROWS, toInt(constraints.maxH, 12)))
  const defaultW = Math.max(minW, Math.min(maxW, toInt(constraints.defaultW, minW)))
  const defaultH = Math.max(minH, Math.min(maxH, toInt(constraints.defaultH, minH)))
  const w = Math.max(minW, Math.min(maxW, toInt(item?.w, defaultW)))
  const h = Math.max(minH, Math.min(maxH, toInt(item?.h, defaultH)))
  return { w, h, minW, minH, maxW, maxH, defaultW, defaultH }
}

const VISUAL_MINIMUMS: Record<string, { minW: number; minH: number }> = {
  'builtin.node_overview': { minW: 4, minH: 4 },
  'builtin.quick_stats': { minW: 4, minH: 4 },
  'builtin.node_list': { minW: 4, minH: 4 },
  'builtin.statistics': { minW: 4, minH: 4 },
  'builtin.messages': { minW: 4, minH: 4 },
  'builtin.recent_events': { minW: 4, minH: 4 },
  'builtin.audit_heatmap': { minW: 4, minH: 4 },
  'builtin.cluster_distribution': { minW: 4, minH: 4 },
  'builtin.arch_distribution': { minW: 4, minH: 4 },
}

export function visualConstraints(moduleType: string | undefined, constraints: LayoutConstraints = {}): LayoutConstraints {
  if (!moduleType) return constraints
  const minimum = VISUAL_MINIMUMS[moduleType]
  if (minimum) {
    const minW = Math.max(minimum.minW, toInt(constraints.minW, minimum.minW))
    const minH = Math.max(minimum.minH, toInt(constraints.minH, minimum.minH))
    return {
      ...constraints,
      minW,
      minH,
      defaultW: Math.max(minW, toInt(constraints.defaultW, minW)),
      defaultH: Math.max(minH, toInt(constraints.defaultH, minH)),
    }
  }
  return constraints
}

export function clampItemToGrid(item: DashboardLayoutItem, constraints: LayoutConstraints = {}): GridRect {
  const size = clampSize(item, visualConstraints(item?.moduleType, constraints))
  return {
    ...item,
    w: size.w,
    h: size.h,
    x: Math.max(0, Math.min(GRID_COLUMNS - size.w, toInt(item?.x, 0))),
    y: Math.max(0, Math.min(GRID_MAX_ROWS - size.h, toInt(item?.y, 0))),
  }
}

export function resizeItemFromDelta(
  origin: DashboardLayoutItem,
  delta: GridDelta,
  constraints: LayoutConstraints = {},
  direction: 'se' | 'sw' = 'se',
): GridRect {
  const start = clampItemToGrid(origin, constraints)
  const widthDelta = direction === 'sw' ? -toInt(delta.dx, 0) : toInt(delta.dx, 0)
  const size = clampSize(
    {
      ...start,
      w: start.w + widthDelta,
      h: start.h + toInt(delta.dy, 0),
    },
    visualConstraints(start.moduleType, constraints),
  )

  return clampItemToGrid({
    ...start,
    x: direction === 'sw' ? start.x + start.w - size.w : start.x,
    w: size.w,
    h: size.h,
  }, constraints)
}

export function findOpenSlot(
  width: GridInput,
  height: GridInput,
  placed: DashboardLayoutItem[] = [],
  preferred: DashboardLayoutItem | null = null,
): { x: number; y: number } | null {
  const w = Math.max(1, Math.min(GRID_COLUMNS, toInt(width, 1)))
  const h = Math.max(1, Math.min(GRID_MAX_ROWS, toInt(height, 1)))
  const candidates: { x: number; y: number }[] = []
  for (let y = 0; y <= GRID_MAX_ROWS - h; y += 1) {
    for (let x = 0; x <= GRID_COLUMNS - w; x += 1) {
      const candidate = { x, y, w, h }
      if (!placed.some(item => rectsOverlap(candidate, item))) {
        candidates.push({ x, y })
      }
    }
  }
  if (candidates.length === 0) return null
  if (preferred) {
    const px = toInt(preferred.x, 0)
    const py = toInt(preferred.y, 0)
    candidates.sort((a, b) => {
      const distanceA = Math.abs(a.x - px) + Math.abs(a.y - py)
      const distanceB = Math.abs(b.x - px) + Math.abs(b.y - py)
      if (distanceA !== distanceB) return distanceA - distanceB
      if (a.y !== b.y) return a.y - b.y
      return a.x - b.x
    })
  }
  return candidates[0]
}

export function resolveItemPosition(
  item: DashboardLayoutItem,
  placed: DashboardLayoutItem[] = [],
  preferred: Partial<DashboardLayoutItem> = {},
): GridRect | null {
  const size = clampSize(item)
  const candidate: GridRect = {
    ...item,
    x: toInt(preferred.x, toInt(item.x, 0)),
    y: toInt(preferred.y, toInt(item.y, 0)),
    w: size.w,
    h: size.h,
  }
  if (
    candidate.x >= 0 &&
    candidate.y >= 0 &&
    candidate.x + candidate.w <= GRID_COLUMNS &&
    candidate.y + candidate.h <= GRID_MAX_ROWS &&
    !placed.some(other => rectsOverlap(candidate, other))
  ) {
    return candidate
  }
  const slot = findOpenSlot(candidate.w, candidate.h, placed, candidate)
  if (!slot) return null
  return { ...candidate, ...slot }
}

export function sortLayoutItems<T extends DashboardLayoutItem>(items: T[] = []): T[] {
  return [...(items || [])].sort((a, b) => {
    if (toInt(a.y, 0) !== toInt(b.y, 0)) return toInt(a.y, 0) - toInt(b.y, 0)
    if (toInt(a.x, 0) !== toInt(b.x, 0)) return toInt(a.x, 0) - toInt(b.x, 0)
    return String(a.id || '').localeCompare(String(b.id || ''))
  })
}

export function makeRoomForDrop(modules: DashboardLayoutItem[], slot: GridRect): DashboardLayoutItem[] | null {
  const placed = [slot]
  const updated = new Map<DashboardLayoutItem, GridRect>()
  for (const item of sortLayoutItems(modules)) {
    const rect = { ...item, x: toInt(item.x), y: toInt(item.y), w: toInt(item.w), h: toInt(item.h) }
    for (const blocker of sortLayoutItems(placed)) {
      if (rectsOverlap(rect, blocker)) rect.y = blocker.y + blocker.h
    }
    if (rect.y + rect.h > GRID_MAX_ROWS) return null
    placed.push(rect)
    updated.set(item, rect)
  }
  return modules.map(item => updated.get(item)!)
}

function definitionForItem(item: DashboardLayoutItem, definitions: DashboardLayoutDefinition[] = []): DashboardLayoutDefinition | null {
  return (definitions || []).find(definition => definition.moduleType === item?.moduleType) || null
}

function clampItemWithDefinitions(item: DashboardLayoutItem, definitions: DashboardLayoutDefinition[] = []): GridRect {
  return clampItemToGrid(item, definitionForItem(item, definitions)?.layoutConstraints || {})
}

function hasCollision(item: DashboardLayoutItem, ignoreId: string | null = null, modules: DashboardLayoutItem[] = []): boolean {
  return modules.some(module => module.id !== ignoreId && rectsOverlap(item, module))
}

function getCollidingItems(item: DashboardLayoutItem, ignoreId: string | null = null, modules: DashboardLayoutItem[] = []): DashboardLayoutItem[] {
  return modules.filter(module => module.id !== ignoreId && rectsOverlap(item, module))
}

function getLayoutCollision(modules: DashboardLayoutItem[] = []): [DashboardLayoutItem, DashboardLayoutItem] | null {
  for (let index = 0; index < modules.length; index += 1) {
    for (let itemIndex = index + 1; itemIndex < modules.length; itemIndex += 1) {
      if (rectsOverlap(modules[index], modules[itemIndex])) return [modules[index], modules[itemIndex]]
    }
  }
  return null
}

function isLayoutItemsValid(modules: DashboardLayoutItem[] = []): boolean {
  return validateLayout({ modules }).valid
}

function validLayoutOrNull<T extends DashboardLayoutItem>(modules: T[] = []): T[] | null {
  return isLayoutItemsValid(modules) ? modules : null
}

function distanceToItem(a: DashboardLayoutItem, b: DashboardLayoutItem): number {
  return Math.abs(toInt(a.x, 0) - toInt(b.x, 0)) + Math.abs(toInt(a.y, 0) - toInt(b.y, 0))
}

function getDisplacementSeeds(
  anchor: GridRect,
  item: GridRect,
  delta: GridDelta,
  definitions: DashboardLayoutDefinition[] = [],
): GridRect[] {
  const horizontalFirst = Math.abs(delta.dx || 0) >= Math.abs(delta.dy || 0)
  const horizontalDirection = (delta.dx || 0) >= 0 ? 1 : -1
  const verticalDirection = (delta.dy || 0) >= 0 ? 1 : -1
  const directions = horizontalFirst
    ? [{ x: horizontalDirection, y: 0 }, { x: 0, y: verticalDirection }, { x: -horizontalDirection, y: 0 }, { x: 0, y: -verticalDirection }]
    : [{ x: 0, y: verticalDirection }, { x: horizontalDirection, y: 0 }, { x: 0, y: -verticalDirection }, { x: -horizontalDirection, y: 0 }]

  return directions.map(direction => {
    const seed = { ...item }
    if (direction.x > 0) seed.x = anchor.x + anchor.w
    if (direction.x < 0) seed.x = anchor.x - item.w
    if (direction.y > 0) seed.y = anchor.y + anchor.h
    if (direction.y < 0) seed.y = anchor.y - item.h
    return clampItemWithDefinitions(seed, definitions)
  })
}

function scoreCandidate(
  candidate: GridRect,
  origin: DashboardLayoutItem,
  anchor: DashboardLayoutItem | null | undefined,
  preferredDelta: GridDelta = { dx: 0, dy: 0 },
): number {
  const originScore = Math.abs(candidate.x - toInt(origin.x, 0)) + Math.abs(candidate.y - toInt(origin.y, 0))
  if (!anchor) return originScore

  const centerX = candidate.x + candidate.w / 2
  const centerY = candidate.y + candidate.h / 2
  const anchorRect = clampItemToGrid(anchor)
  const anchorCenterX = anchorRect.x + anchorRect.w / 2
  const anchorCenterY = anchorRect.y + anchorRect.h / 2
  const directionalPenalty =
    (preferredDelta.dx > 0 && centerX < anchorCenterX ? 0.25 : 0) +
    (preferredDelta.dx < 0 && centerX > anchorCenterX ? 0.25 : 0) +
    (preferredDelta.dy > 0 && centerY < anchorCenterY ? 0.25 : 0) +
    (preferredDelta.dy < 0 && centerY > anchorCenterY ? 0.25 : 0)

  return originScore + directionalPenalty
}

function findNearestAvailableItem(
  item: DashboardLayoutItem,
  ignoreId: string | null = null,
  modules: DashboardLayoutItem[] = [],
  definitions: DashboardLayoutDefinition[] = [],
  options: CandidateOptions = {},
): GridRect | null {
  const origin = options.origin || item
  const rect = clampItemWithDefinitions(item, definitions)
  let best: GridRect | null = null
  let bestScore = Infinity
  const consider = (candidate: GridRect) => {
    const score = scoreCandidate(candidate, origin, options.anchor, options.preferredDelta)
    if (score >= bestScore || hasCollision(candidate, ignoreId, modules)) return
    best = candidate
    bestScore = score
  }

  for (const seed of options.seeds || []) consider(clampItemWithDefinitions(seed, definitions))
  for (let y = 0; y <= GRID_MAX_ROWS - rect.h; y += 1) {
    if (Math.abs(y - toInt(origin.y)) >= bestScore) continue
    for (let x = 0; x <= GRID_COLUMNS - rect.w; x += 1) {
      consider({ ...rect, x, y })
    }
  }
  return best
}

function compactLayoutItems(modules: DashboardLayoutItem[] = [], definitions: DashboardLayoutDefinition[] = []): GridRect[] {
  let cursorX = 0
  let cursorY = 0
  let rowHeight = 0
  return sortLayoutItems(modules).map(module => {
    const item = clampItemWithDefinitions(module, definitions)
    if (cursorX + item.w > GRID_COLUMNS) {
      cursorX = 0
      cursorY += rowHeight
      rowHeight = 0
    }
    const next = clampItemWithDefinitions({ ...item, x: cursorX, y: cursorY }, definitions)
    cursorX += next.w
    rowHeight = Math.max(rowHeight, next.h)
    return next
  })
}

function packAroundFixed(
  modules: DashboardLayoutItem[],
  fixedId: string,
  fixedItem: DashboardLayoutItem,
  definitions: DashboardLayoutDefinition[] = [],
): GridRect[] | null {
  const fixed = clampItemWithDefinitions(fixedItem, definitions)
  const placed = [fixed]
  const others = sortLayoutItems(modules.filter(module => module.id !== fixedId)).map(module => clampItemWithDefinitions(module, definitions))

  for (const item of others) {
    const available = findNearestAvailableItem(item, item.id, placed, definitions, { origin: item })
    if (!available) return null
    placed.push(available)
  }

  return isLayoutItemsValid(placed) ? placed : null
}

function createSwapLayout(
  sourceModules: DashboardLayoutItem[],
  movingId: string,
  movedItem: DashboardLayoutItem,
  definitions: DashboardLayoutDefinition[] = [],
  swapOnContact = false,
): GridRect[] | null {
  const moving = sourceModules.find(module => module.id === movingId)
  if (!moving) return null
  const movingSizeChanged = moving.w !== movedItem.w || moving.h !== movedItem.h
  if (movingSizeChanged) return null
  const colliders = getCollidingItems(movedItem, movingId, sourceModules)
  if (colliders.length !== 1) return null

  const target = colliders[0]
  const sameSize = moving.w === target.w && moving.h === target.h
  if (!sameSize) return null
  if (!swapOnContact && rectsOverlap(moving, movedItem) && distanceToItem(moving, movedItem) < distanceToItem(target, movedItem)) {
    return validLayoutOrNull(sourceModules.map(module => clampItemWithDefinitions(module, definitions)))
  }

  const swapped = sourceModules.map(module => {
    if (module.id === movingId) return clampItemWithDefinitions({ ...module, x: target.x, y: target.y }, definitions)
    if (module.id === target.id) return clampItemWithDefinitions({ ...module, x: moving.x, y: moving.y }, definitions)
    return clampItemWithDefinitions(module, definitions)
  })

  return validLayoutOrNull(swapped)
}

function createReorderedLayout(
  sourceModules: DashboardLayoutItem[],
  movingId: string,
  movedItem: DashboardLayoutItem,
  definitions: DashboardLayoutDefinition[] = [],
): GridRect[] | null {
  const modules = sourceModules.map(module => module.id === movingId ? clampItemWithDefinitions(movedItem, definitions) : clampItemWithDefinitions(module, definitions))
  const moving = modules.find(module => module.id === movingId)
  if (!moving) return null

  const ordered = sortLayoutItems(modules.filter(module => module.id !== movingId))
  const centerY = moving.y + moving.h / 2
  const centerX = moving.x + moving.w / 2
  const insertIndex = ordered.findIndex(module => (
    centerY < module.y + module.h / 2 ||
    (Math.abs(centerY - (module.y + module.h / 2)) < 0.001 && centerX < module.x + module.w / 2)
  ))
  const nextOrder = [...ordered]
  nextOrder.splice(insertIndex === -1 ? nextOrder.length : insertIndex, 0, moving)

  const compacted = compactLayoutItems(nextOrder, definitions)
  return validLayoutOrNull(compacted)
}

export function resolveLayoutMove(
  sourceModules: DashboardLayoutItem[] = [],
  movingId: string,
  movedItem: DashboardLayoutItem,
  delta: GridDelta = { dx: 0, dy: 0 },
  definitions: DashboardLayoutDefinition[] = [],
  options: { swapOnContact?: boolean } = {},
): GridRect[] | null {
  const moved = clampItemWithDefinitions(movedItem, definitions)
  const swapped = createSwapLayout(sourceModules, movingId, moved, definitions, options.swapOnContact)
  if (swapped) return swapped

  const modules = sourceModules.map(module => module.id === movingId ? moved : clampItemWithDefinitions(module, definitions))
  const maxPasses = Math.max(12, modules.length * 4)

  for (let pass = 0; pass < maxPasses; pass += 1) {
    const collision = getLayoutCollision(modules)
    if (!collision) return validLayoutOrNull(modules)

    const [first, second] = collision
    const firstIsMoving = first.id === movingId
    const secondIsMoving = second.id === movingId
    const anchor = firstIsMoving
      ? first
      : secondIsMoving
        ? second
        : distanceToItem(first, moved) <= distanceToItem(second, moved)
          ? first
          : second
    const displaced = anchor.id === first.id ? second : first
    const displacedIndex = modules.findIndex(module => module.id === displaced.id)
    if (displacedIndex < 0 || displaced.id === movingId) return null

    const original = sourceModules.find(module => module.id === displaced.id) || displaced
    const seeds = getDisplacementSeeds(
      clampItemWithDefinitions(anchor, definitions),
      clampItemWithDefinitions(displaced, definitions),
      delta,
      definitions,
    )
    const available = findNearestAvailableItem(displaced, displaced.id, modules, definitions, {
      origin: original,
      seeds,
      anchor,
      preferredDelta: delta,
    })
    if (!available) {
      return packAroundFixed(modules, movingId, moved, definitions) || createReorderedLayout(sourceModules, movingId, moved, definitions)
    }
    modules[displacedIndex] = available
  }

  return packAroundFixed(modules, movingId, moved, definitions) || createReorderedLayout(sourceModules, movingId, moved, definitions)
}

function uniqueModuleId(rawId: unknown, index: number, seen: Set<string>): string {
  const base = String(rawId || `module-${index + 1}`).trim() || `module-${index + 1}`
  let candidate = base
  let suffix = 1
  while (seen.has(candidate)) {
    candidate = `${base}-${suffix}`
    suffix += 1
  }
  seen.add(candidate)
  return candidate
}

export function normalizeLayout(layout: DashboardLayout, definitions: DashboardLayoutDefinition[] = []) {
  const byType = new Map(definitions.map(item => [item.moduleType, item]))
  const placed: GridRect[] = []
  const seenIds = new Set<string>()
  const rawModules = Array.isArray(layout?.modules) ? layout.modules : []
  for (const [index, rawItem] of rawModules.entries()) {
    if (!rawItem || typeof rawItem !== 'object') continue
    const definition = rawItem.moduleType ? byType.get(rawItem.moduleType) : undefined
    const constraints = definition?.layoutConstraints || {}
    const item = clampItemToGrid({
      ...rawItem,
      id: uniqueModuleId(rawItem.id, index, seenIds),
    }, constraints)
    const resolved = resolveItemPosition(item, placed, { x: item.x, y: item.y })
    if (resolved) placed.push(resolved)
  }
  return {
    version: 2,
    grid: { ...DEFAULT_GRID, ...(layout?.grid || {}) },
    modules: placed,
  }
}

function countLayoutItems(layout: DashboardLayout): number {
  return (Array.isArray(layout?.modules) ? layout.modules : [])
    .filter(item => item && typeof item === 'object')
    .length
}

function signatureGridValue(value: GridInput): number | null {
  const parsed = toGridNumber(value)
  return parsed === null ? null : parsed
}

export function layoutGeometrySignature(layout: DashboardLayout): string {
  const modules = Array.isArray(layout?.modules) ? layout.modules : []
  return JSON.stringify(modules.map(item => ({
    id: String(item?.id || ''),
    moduleType: String(item?.moduleType || ''),
    x: signatureGridValue(item?.x),
    y: signatureGridValue(item?.y),
    w: signatureGridValue(item?.w),
    h: signatureGridValue(item?.h),
    displayMode: String(item?.displayMode || ''),
    hidden: Boolean(item?.hidden),
  })))
}

export function layoutRenderSignature(layout: DashboardLayout): string {
  const modules = Array.isArray(layout?.modules) ? layout.modules : []
  return JSON.stringify(modules.map(item => ({
    id: String(item?.id || ''),
    moduleType: String(item?.moduleType || ''),
    x: signatureGridValue(item?.x),
    y: signatureGridValue(item?.y),
    w: signatureGridValue(item?.w),
    h: signatureGridValue(item?.h),
    displayMode: String(item?.displayMode || ''),
    hidden: Boolean(item?.hidden),
    displayConfig: item?.displayConfig || {},
    dataConfig: item?.dataConfig || {},
  })))
}

export function repairLayout(layout: DashboardLayout, definitions: DashboardLayoutDefinition[] = []) {
  const normalized = normalizeLayout(layout, definitions)
  if (normalized.modules.length !== countLayoutItems(layout)) {
    return {
      layout: null,
      repaired: false,
      error: '当前空间不足，无法自动修复布局',
    }
  }

  const validation = validateLayout(normalized)
  if (!validation.valid) {
    return {
      layout: null,
      repaired: false,
      error: validation.message || '布局无效',
    }
  }

  return {
    layout: normalized,
    repaired: layoutGeometrySignature(layout) !== layoutGeometrySignature(normalized),
    error: '',
  }
}

export function validateLayout(layout: DashboardLayout): { valid: boolean; message: string } {
  const modules = Array.isArray(layout?.modules) ? layout.modules : []
  const ids = new Set()
  const normalized = []
  for (const item of modules) {
    const id = String(item?.id || '').trim()
    if (!id) return { valid: false, message: '模块标识无效' }
    if (ids.has(id)) return { valid: false, message: '模块标识重复，请重新添加模块' }
    ids.add(id)

    const rect = normalizeRectForCheck(item)
    if (!rect) return { valid: false, message: '模块位置或尺寸无效' }
    if (
      !Number.isInteger(rect.x) ||
      !Number.isInteger(rect.y) ||
      !Number.isInteger(rect.w) ||
      !Number.isInteger(rect.h)
    ) {
      return { valid: false, message: '模块位置或尺寸无效' }
    }
    if (
      rect.x < 0 ||
      rect.y < 0 ||
      rect.x + rect.w > GRID_COLUMNS ||
      rect.y + rect.h > GRID_MAX_ROWS
    ) {
      return { valid: false, message: '模块不能超出仪表盘边界' }
    }
    normalized.push(rect)
  }
  if (hasOverlap(normalized)) {
    return { valid: false, message: '模块之间不能重叠' }
  }
  return { valid: true, message: '' }
}
