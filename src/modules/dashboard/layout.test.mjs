import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  clampItemToGrid,
  findOpenSlot,
  makeRoomForDrop,
  hasOverlap,
  layoutRenderSignature,
  normalizeLayout,
  repairLayout,
  rectsOverlap,
  resizeItemFromDelta,
  resolveLayoutMove,
  validateLayout,
} from './layout.ts'

test('rect overlap detects collisions', () => {
  assert.equal(rectsOverlap({ x: 0, y: 0, w: 4, h: 3 }, { x: 3, y: 2, w: 4, h: 3 }), true)
  assert.equal(rectsOverlap({ x: 0, y: 0, w: 4, h: 3 }, { x: 4, y: 0, w: 4, h: 3 }), false)
})

test('layout validation rejects overlap and bounds', () => {
  assert.equal(hasOverlap([
    { x: 0, y: 0, w: 4, h: 2 },
    { x: 1, y: 1, w: 4, h: 2 },
  ]), true)
  assert.equal(validateLayout({ modules: [{ x: 10, y: 0, w: 4, h: 2 }] }).valid, false)
})

test('layout validation rejects duplicate ids and invalid numbers', () => {
  assert.equal(validateLayout({
    modules: [
      { id: 'a', x: 0, y: 0, w: 4, h: 2 },
      { id: 'a', x: 4, y: 0, w: 4, h: 2 },
    ],
  }).valid, false)
  assert.equal(validateLayout({ modules: [{ id: 'a', x: Number.NaN, y: 0, w: 4, h: 2 }] }).valid, false)
  assert.equal(validateLayout({ modules: [{ id: 'a', x: 0.5, y: 0, w: 4, h: 2 }] }).valid, false)
})

test('size clamp follows module constraints', () => {
  const item = clampItemToGrid(
    { x: 11, y: 0, w: 20, h: 1 },
    { minW: 3, minH: 2, maxW: 8, maxH: 6, defaultW: 4, defaultH: 3 },
  )
  assert.equal(item.w, 8)
  assert.equal(item.h, 2)
  assert.equal(item.x, 4)
})

test('find open slot returns nearest free grid cell', () => {
  const slot = findOpenSlot(4, 2, [{ x: 0, y: 0, w: 4, h: 2 }])
  assert.deepEqual(slot, { x: 4, y: 0 })
})

test('normalize layout auto moves conflicting modules', () => {
  const layout = normalizeLayout({
    modules: [
      { id: 'a', moduleType: 'm', x: 0, y: 0, w: 4, h: 2 },
      { id: 'b', moduleType: 'm', x: 0, y: 0, w: 4, h: 2 },
    ],
  }, [{ moduleType: 'm', layoutConstraints: { minW: 2, minH: 2, maxW: 6, maxH: 6 } }])
  assert.equal(validateLayout(layout).valid, true)
  assert.deepEqual(layout.modules[1], { id: 'b', moduleType: 'm', x: 0, y: 2, w: 4, h: 2 })
})

test('normalize layout repairs duplicate module ids without reusing vue keys', () => {
  const layout = normalizeLayout({
    modules: [
      { id: 'same', moduleType: 'm', x: 0, y: 0, w: 4, h: 2 },
      { id: 'same', moduleType: 'm', x: 4, y: 0, w: 4, h: 2 },
    ],
  }, [{ moduleType: 'm', layoutConstraints: { minW: 2, minH: 2, maxW: 6, maxH: 6 } }])

  assert.equal(validateLayout(layout).valid, true)
  assert.deepEqual(layout.modules.map(item => item.id), ['same', 'same-1'])
})

test('repair layout fixes stale overlapping dashboard state', () => {
  const definitions = [
    { moduleType: 'builtin.node_list', layoutConstraints: { minW: 4, minH: 3, maxW: 12, maxH: 10, defaultW: 6, defaultH: 5 } },
    { moduleType: 'builtin.recent_events', layoutConstraints: { minW: 4, minH: 3, maxW: 12, maxH: 8, defaultW: 4, defaultH: 4 } },
    { moduleType: 'builtin.messages', layoutConstraints: { minW: 3, minH: 3, maxW: 12, maxH: 8, defaultW: 4, defaultH: 4 } },
    { moduleType: 'builtin.arch_distribution', layoutConstraints: { minW: 3, minH: 3, maxW: 12, maxH: 8, defaultW: 4, defaultH: 4 } },
  ]
  const result = repairLayout({
    modules: [
      { id: 'node-list', moduleType: 'builtin.node_list', x: 3, y: 13, w: 6, h: 5 },
      { id: 'events', moduleType: 'builtin.recent_events', x: 0, y: 11, w: 4, h: 4 },
      { id: 'messages', moduleType: 'builtin.messages', x: 4, y: 12, w: 4, h: 4 },
      { id: 'arch', moduleType: 'builtin.arch_distribution', x: 8, y: 12, w: 4, h: 4 },
    ],
  }, definitions)

  assert.equal(result.error, '')
  assert.equal(result.repaired, true)
  assert.equal(validateLayout(result.layout).valid, true)
  assert.equal(result.layout.modules.length, 4)
})

test('nearest slot prefers the requested area when possible', () => {
  const slot = findOpenSlot(2, 2, [
    { x: 0, y: 0, w: 2, h: 2 },
    { x: 2, y: 0, w: 2, h: 2 },
  ], { x: 10, y: 0 })
  assert.deepEqual(slot, { x: 10, y: 0 })
})

test('dense module keeps readable minimum width', () => {
  const layout = normalizeLayout({
    modules: [
      { id: 'events', moduleType: 'builtin.recent_events', x: 0, y: 0, w: 4, h: 3 },
    ],
  }, [{ moduleType: 'builtin.recent_events', layoutConstraints: { minW: 4, minH: 3, maxW: 12, maxH: 6 } }])
  assert.equal(layout.modules[0].w, 4)
})

test('visual minimums keep dense modules readable', () => {
  const layout = normalizeLayout({
    modules: [
      { id: 'stats', moduleType: 'builtin.statistics', x: 0, y: 0, w: 4, h: 3 },
      { id: 'quick', moduleType: 'builtin.quick_stats', x: 0, y: 4, w: 3, h: 2 },
    ],
  }, [
    { moduleType: 'builtin.statistics', layoutConstraints: { minW: 4, minH: 3, maxW: 12, maxH: 8 } },
    { moduleType: 'builtin.quick_stats', layoutConstraints: { minW: 3, minH: 2, maxW: 12, maxH: 7 } },
  ])

  assert.deepEqual(
    layout.modules.map(item => ({ id: item.id, w: item.w, h: item.h })),
    [
      { id: 'stats', w: 4, h: 4 },
      { id: 'quick', w: 4, h: 4 },
    ],
  )
})

test('render signature changes when display density changes', () => {
  const comfortable = {
    modules: [{
      id: 'stats',
      moduleType: 'builtin.statistics',
      x: 0,
      y: 0,
      w: 6,
      h: 4,
      displayMode: 'chart',
      displayConfig: { density: 'comfortable' },
      dataConfig: {},
    }],
  }
  const compact = {
    modules: [{
      ...comfortable.modules[0],
      displayConfig: { density: 'compact' },
    }],
  }

  assert.notEqual(layoutRenderSignature(comfortable), layoutRenderSignature(compact))
})

test('layout move displaces collided modules instead of requiring manual sliding', () => {
  const definitions = [{ moduleType: 'm', layoutConstraints: { minW: 2, minH: 2, maxW: 12, maxH: 12 } }]
  const modules = [
    { id: 'a', moduleType: 'm', x: 0, y: 0, w: 4, h: 2 },
    { id: 'b', moduleType: 'm', x: 4, y: 0, w: 4, h: 2 },
    { id: 'c', moduleType: 'm', x: 8, y: 0, w: 4, h: 2 },
  ]
  const moved = { ...modules[0], x: 4, y: 0 }
  const resolved = resolveLayoutMove(modules, 'a', moved, { dx: 4, dy: 0 }, definitions)

  assert.equal(validateLayout({ modules: resolved }).valid, true)
  assert.deepEqual(resolved.find(item => item.id === 'a'), { id: 'a', moduleType: 'm', x: 4, y: 0, w: 4, h: 2 })
  assert.equal(resolved.some(item => item.id === 'b' && item.x !== 4), true)
})

test('a small overlap keeps adjacent cards in place until the drag reaches the midpoint', () => {
  const modules = [
    { id: 'a', x: 0, y: 0, w: 6, h: 4 },
    { id: 'b', x: 6, y: 0, w: 6, h: 4 },
  ]
  const drag = x => resolveLayoutMove(modules, 'a', { ...modules[0], x }, { dx: x, dy: 0 })
  assert.deepEqual(drag(1), modules)
  assert.deepEqual(drag(3).map(item => item.x), [6, 0])
})

test('displaced cards use nearby space before moving past a full row', () => {
  const modules = [
    { id: 'a', x: 0, y: 0, w: 6, h: 4 },
    { id: 'b', x: 0, y: 4, w: 6, h: 3 },
    { id: 'c', x: 6, y: 0, w: 6, h: 7 },
    { id: 'd', x: 0, y: 7, w: 12, h: 6 },
  ]
  const result = resolveLayoutMove(modules, 'a', { ...modules[0], y: 3 }, { dx: 0, dy: 3 })
  assert.equal(result.find(item => item.id === 'b').y, 0)
  assert.equal(validateLayout({ modules: result }).valid, true)
})

test('continuous drag stays stable when every frame resolves from pointerdown layout', () => {
  const definitions = [{ moduleType: 'm', layoutConstraints: { minW: 2, minH: 2, maxW: 12, maxH: 12 } }]
  const modules = [
    { id: 'a', moduleType: 'm', x: 0, y: 0, w: 4, h: 2 },
    { id: 'b', moduleType: 'm', x: 4, y: 0, w: 4, h: 2 },
    { id: 'c', moduleType: 'm', x: 8, y: 0, w: 4, h: 2 },
  ]

  const fromOriginal = [1, 2, 3, 4, 5, 6, 7, 8].map(dx => resolveLayoutMove(
    modules,
    'a',
    { ...modules[0], x: dx, y: 0 },
    { dx, dy: 0 },
    definitions,
  ))

  assert.equal(fromOriginal.every(layout => validateLayout({ modules: layout }).valid), true)
  assert.deepEqual(fromOriginal[3].find(item => item.id === 'a'), { id: 'a', moduleType: 'm', x: 4, y: 0, w: 4, h: 2 })
  assert.deepEqual(fromOriginal[7].find(item => item.id === 'a'), { id: 'a', moduleType: 'm', x: 8, y: 0, w: 4, h: 2 })
  assert.deepEqual(fromOriginal[7].find(item => item.id === 'b'), { id: 'b', moduleType: 'm', x: 4, y: 0, w: 4, h: 2 })
  assert.deepEqual(fromOriginal[7].find(item => item.id === 'c'), { id: 'c', moduleType: 'm', x: 0, y: 0, w: 4, h: 2 })
})

test('displaced module can be dragged normally in a later interaction', () => {
  const definitions = [{ moduleType: 'm', layoutConstraints: { minW: 2, minH: 2, maxW: 12, maxH: 12 } }]
  const modules = [
    { id: 'a', moduleType: 'm', x: 0, y: 0, w: 4, h: 2 },
    { id: 'b', moduleType: 'm', x: 4, y: 0, w: 4, h: 2 },
    { id: 'c', moduleType: 'm', x: 8, y: 0, w: 4, h: 2 },
  ]
  const afterDisplacement = resolveLayoutMove(
    modules,
    'a',
    { ...modules[0], x: 4, y: 0 },
    { dx: 4, dy: 0 },
    definitions,
  )
  const displaced = afterDisplacement.find(item => item.id === 'b')
  const movedAgain = resolveLayoutMove(
    afterDisplacement,
    'b',
    { ...displaced, x: 0, y: 2 },
    { dx: 0 - displaced.x, dy: 2 - displaced.y },
    definitions,
  )

  assert.equal(validateLayout({ modules: afterDisplacement }).valid, true)
  assert.equal(validateLayout({ modules: movedAgain }).valid, true)
  assert.deepEqual(movedAgain.find(item => item.id === 'b'), { id: 'b', moduleType: 'm', x: 0, y: 2, w: 4, h: 2 })
})

test('module displaced downward can move from its new coordinates', () => {
  const definitions = [{ moduleType: 'm', layoutConstraints: { minW: 2, minH: 2, maxW: 12, maxH: 12 } }]
  const modules = [
    { id: 'a', moduleType: 'm', x: 0, y: 0, w: 6, h: 3 },
    { id: 'b', moduleType: 'm', x: 0, y: 3, w: 6, h: 3 },
    { id: 'c', moduleType: 'm', x: 6, y: 3, w: 6, h: 3 },
  ]
  const afterPush = resolveLayoutMove(
    modules,
    'a',
    { ...modules[0], x: 0, y: 3 },
    { dx: 0, dy: 3 },
    definitions,
  )
  const displaced = afterPush.find(item => item.id === 'b')
  const movedDisplaced = resolveLayoutMove(
    afterPush,
    'b',
    { ...displaced, x: 6, y: 0 },
    { dx: 6 - displaced.x, dy: -displaced.y },
    definitions,
  )

  assert.equal(validateLayout({ modules: afterPush }).valid, true)
  assert.equal(validateLayout({ modules: movedDisplaced }).valid, true)
  assert.deepEqual(movedDisplaced.find(item => item.id === 'b'), { id: 'b', moduleType: 'm', x: 6, y: 0, w: 6, h: 3 })
})

test('resize displaces colliding modules without same-size swap', () => {
  const definitions = [{ moduleType: 'm', layoutConstraints: { minW: 2, minH: 2, maxW: 12, maxH: 12 } }]
  const modules = [
    { id: 'a', moduleType: 'm', x: 0, y: 0, w: 4, h: 2 },
    { id: 'b', moduleType: 'm', x: 4, y: 0, w: 4, h: 2 },
    { id: 'c', moduleType: 'm', x: 8, y: 0, w: 4, h: 2 },
  ]
  const resized = resolveLayoutMove(
    modules,
    'a',
    { ...modules[0], w: 8, h: 2 },
    { dx: 4, dy: 0 },
    definitions,
  )

  assert.equal(validateLayout({ modules: resized }).valid, true)
  assert.deepEqual(resized.find(item => item.id === 'a'), { id: 'a', moduleType: 'm', x: 0, y: 0, w: 8, h: 2 })
  assert.notDeepEqual(resized.find(item => item.id === 'b'), { id: 'b', moduleType: 'm', x: 0, y: 0, w: 4, h: 2 })
})

test('right-edge modules can grow horizontally without being locked by the grid boundary', () => {
  const resized = resizeItemFromDelta(
    { id: 'right', moduleType: 'builtin.statistics', x: 8, y: 0, w: 4, h: 5 },
    { dx: 4, dy: 0 },
    { minW: 4, minH: 4, maxW: 12, maxH: 8 },
    'se',
  )

  assert.deepEqual(
    { x: resized.x, w: resized.w, h: resized.h },
    { x: 4, w: 8, h: 5 },
  )
})

test('south-west resize handle preserves the original right edge', () => {
  const resized = resizeItemFromDelta(
    { id: 'right', moduleType: 'builtin.statistics', x: 8, y: 0, w: 4, h: 5 },
    { dx: -4, dy: 0 },
    { minW: 4, minH: 4, maxW: 12, maxH: 8 },
    'sw',
  )

  assert.deepEqual(
    { x: resized.x, w: resized.w, right: resized.x + resized.w },
    { x: 4, w: 8, right: 12 },
  )
})

test('real dashboard modules remain non-overlapping when a module is pushed into occupied area', () => {
  const definitions = [
    { moduleType: 'builtin.node_overview', layoutConstraints: { minW: 4, minH: 4, maxW: 12, maxH: 8, defaultW: 4, defaultH: 5 } },
    { moduleType: 'builtin.node_list', layoutConstraints: { minW: 4, minH: 3, maxW: 12, maxH: 10, defaultW: 6, defaultH: 5 } },
    { moduleType: 'builtin.quick_stats', layoutConstraints: { minW: 4, minH: 4, maxW: 12, maxH: 8, defaultW: 4, defaultH: 5 } },
    { moduleType: 'builtin.recent_events', layoutConstraints: { minW: 4, minH: 4, maxW: 12, maxH: 8, defaultW: 4, defaultH: 5 } },
    { moduleType: 'builtin.recent_events', layoutConstraints: { minW: 4, minH: 3, maxW: 12, maxH: 8, defaultW: 4, defaultH: 4 } },
    { moduleType: 'builtin.messages', layoutConstraints: { minW: 3, minH: 3, maxW: 12, maxH: 8, defaultW: 4, defaultH: 4 } },
    { moduleType: 'builtin.arch_distribution', layoutConstraints: { minW: 3, minH: 3, maxW: 12, maxH: 8, defaultW: 4, defaultH: 4 } },
    { moduleType: 'builtin.statistics', layoutConstraints: { minW: 4, minH: 3, maxW: 12, maxH: 8, defaultW: 6, defaultH: 5 } },
  ]
  const modules = [
    { id: 'overview', moduleType: 'builtin.node_overview', x: 0, y: 0, w: 12, h: 3 },
    { id: 'node-list', moduleType: 'builtin.node_list', x: 0, y: 3, w: 6, h: 5 },
    { id: 'quick-stats', moduleType: 'builtin.quick_stats', x: 6, y: 3, w: 6, h: 4 },
    { id: 'statistics', moduleType: 'builtin.statistics', x: 6, y: 16, w: 6, h: 5 },
    { id: 'web-status', moduleType: 'builtin.recent_events', x: 0, y: 8, w: 6, h: 3 },
    { id: 'events', moduleType: 'builtin.recent_events', x: 0, y: 11, w: 4, h: 4 },
    { id: 'messages', moduleType: 'builtin.messages', x: 4, y: 12, w: 4, h: 4 },
    { id: 'arch', moduleType: 'builtin.arch_distribution', x: 8, y: 12, w: 4, h: 4 },
  ]
  const resolved = resolveLayoutMove(
    modules,
    'web-status',
    { ...modules[4], x: 0, y: 3 },
    { dx: 0, dy: -5 },
    definitions,
  )

  assert.equal(validateLayout({ modules: resolved }).valid, true)
  assert.deepEqual(resolved.find(item => item.id === 'web-status'), { id: 'web-status', moduleType: 'builtin.recent_events', x: 0, y: 3, w: 6, h: 4 })
  assert.equal(resolved.some(item => item.id === 'node-list' && item.y >= 7), true)
})

test('library insert opens the target row without altering the original or the mobile order', () => {
  const modules = [
    { id: 'b', x: 6, y: 0, w: 6, h: 4 },
    { id: 'a', x: 0, y: 0, w: 6, h: 4 },
    { id: 'c', x: 0, y: 4, w: 12, h: 3 },
  ]
  const slot = { id: 'added', x: 0, y: 0, w: 6, h: 5 }
  const shifted = makeRoomForDrop(modules, slot)
  assert.deepEqual(shifted.map(item => [item.id, item.y]), [['b', 0], ['a', 5], ['c', 9]])
  assert.deepEqual(modules.map(item => item.y), [0, 0, 4])
  assert.equal(validateLayout({ modules: [...shifted, slot] }).valid, true)
  assert.equal(makeRoomForDrop(modules, { ...slot, h: 96 }), null)
})
