import { describe, expect, it } from 'vitest'

import {
  buildBarOption,
  buildComboOption,
  buildDoughnutOption,
  buildGaugeOption,
  buildLineOption,
  buildSparklineOption,
  type ChartOptionInput,
} from '../echarts'

/** 取 option 中的序列数组，统一做类型收窄便于断言。 */
function seriesOf(option: Record<string, unknown>): Record<string, unknown>[] {
  return option.series as Record<string, unknown>[]
}

describe('buildLineOption', () => {
  it('fills the area for a single series to emphasise magnitude', () => {
    const option = buildLineOption({
      labels: ['a', 'b'],
      series: [{ label: 'CPU', data: [1, 2] }],
    })

    expect(seriesOf(option)[0].areaStyle).toBeDefined()
    expect(seriesOf(option)[0].type).toBe('line')
  })

  it('omits the area for multiple series so they do not occlude each other', () => {
    const option = buildLineOption({
      labels: ['a', 'b'],
      series: [
        { label: 'read', data: [1, 2] },
        { label: 'write', data: [3, 4] },
      ],
    })

    expect(seriesOf(option)[0].areaStyle).toBeUndefined()
    expect(seriesOf(option)[1].areaStyle).toBeUndefined()
  })

  it('lets each series override the area decision', () => {
    const option = buildLineOption({
      labels: ['a'],
      series: [
        { label: 'total', data: [1], area: true },
        { label: 'core', data: [2], area: false },
      ],
    })

    expect(seriesOf(option)[0].areaStyle).toBeDefined()
    expect(seriesOf(option)[1].areaStyle).toBeUndefined()
  })

  it('enables LTTB sampling for large time series', () => {
    const option = buildLineOption({
      labels: ['a'],
      series: [{ label: 'CPU', data: [1] }],
      enableSampling: true,
    })

    expect(seriesOf(option)[0].sampling).toBe('lttb')
  })

  it('omits sampling when not requested', () => {
    const option = buildLineOption({
      labels: ['a'],
      series: [{ label: 'CPU', data: [1] }],
    })

    expect(seriesOf(option)[0].sampling).toBeUndefined()
  })

  it('leaves the x axis as category by default', () => {
    const option = buildLineOption({
      labels: ['a', 'b'],
      series: [{ label: 'CPU', data: [1, 2] }],
    })

    expect((option.xAxis as Record<string, unknown>).type).toBe('category')
  })

  it('switches to a time axis when requested and drops the category data', () => {
    const option = buildLineOption({
      labels: ['2026-05-01T00:00:00+00:00'],
      series: [{ label: 'CPU', data: [[Date.parse('2026-05-01T00:00:00+00:00'), 5]] }],
      xAxisType: 'time',
    })

    const xAxis = option.xAxis as Record<string, unknown>
    expect(xAxis.type).toBe('time')
    expect(xAxis.data).toBeUndefined()
  })

  it('pairs flat numeric series with timestamps when xAxisType is time', () => {
    const t1 = '2026-05-01T00:00:00+00:00'
    const t2 = '2026-05-01T00:05:00+00:00'
    const option = buildLineOption({
      labels: [t1, t2],
      series: [{ label: 'Load', data: [12.5, 25] }],
      xAxisType: 'time',
    })

    expect(seriesOf(option)[0].data).toEqual([
      [Date.parse(t1), 12.5],
      [Date.parse(t2), 25],
    ])
  })

  it('adds an inside dataZoom only when zoom is enabled', () => {
    const withZoom = buildLineOption({
      labels: ['a'],
      series: [{ label: 'CPU', data: [1] }],
      enableZoom: true,
    })
    const withoutZoom = buildLineOption({
      labels: ['a'],
      series: [{ label: 'CPU', data: [1] }],
    })

    expect(withZoom.dataZoom).toEqual([{ type: 'inside', throttle: 60 }])
    expect(withoutZoom.dataZoom).toBeUndefined()
  })

  it('clamps the value axis with the given bounds', () => {
    const option = buildLineOption({
      labels: ['a'],
      series: [{ label: 'CPU', data: [50] }],
      min: 0,
      max: 100,
    })

    const yAxis = option.yAxis as Record<string, unknown>
    expect(yAxis.min).toBe(0)
    expect(yAxis.max).toBe(100)
  })

  it('hides series listed as hidden in the legend selection', () => {
    const option = buildLineOption({
      labels: ['a'],
      series: [
        { label: 'total', data: [1] },
        { label: 'core', data: [2], hidden: true },
      ],
    })

    expect((option.legend as Record<string, unknown>).selected).toEqual({ core: false })
  })

  it('formats tooltip values through the provided formatter', () => {
    const input: ChartOptionInput = {
      labels: ['2026-05-01T00:00:00+00:00'],
      series: [{ label: 'read', data: [1536] }],
      tooltipFormatter: (value, label) => `${label}: ${value}B`,
    }
    const option = buildLineOption(input)
    const tooltip = option.tooltip as { formatter: (params: unknown) => string }

    const text = tooltip.formatter([{ axisValueLabel: '05-01', seriesName: 'read', value: 1536, dataIndex: 0 }])
    expect(text).toContain('read: 1536B')
  })

  it('keeps a gradient fill instead of a flat area color', () => {
    const option = buildLineOption({
      labels: ['a'],
      series: [{ label: 'CPU', data: [1], color: '#1867C0' }],
    })

    const areaStyle = seriesOf(option)[0].areaStyle as { color: { type: string } }
    expect(areaStyle.color.type).toBe('linear')
  })

  it('leaves the legend clear of the axis labels by reserving bottom space', () => {
    const option = buildLineOption({
      labels: ['a', 'b'],
      series: [
        { label: 'charge', data: [1, 2] },
        { label: 'load', data: [3, 4] },
      ],
      showLegend: true,
    })

    const grid = option.grid as Record<string, number>
    // 图例固定在 bottom: 0，网格底部必须留出比图例更高的空间，
    // 否则 24h 时间刻度会被图例覆盖（曾在监控抽屉里压成一条）。
    expect(grid.bottom).toBeGreaterThanOrEqual(34)
  })

  it('uses compact legend markers instead of oversized symbols', () => {
    const option = buildLineOption({
      labels: ['a'],
      series: [{ label: 'charge', data: [1] }],
      showLegend: true,
    })

    const legend = option.legend as Record<string, unknown>
    expect(legend.itemWidth).toBe(12)
    expect(legend.itemHeight).toBe(8)
  })

  it('disables animation by default and enables smooth update animation when animate is true', () => {
    const staticOption = buildLineOption({
      labels: ['12:00:00'],
      series: [{ label: 'CPU', data: [10] }],
    })
    expect(staticOption.animation).toBe(false)

    const liveOption = buildLineOption({
      labels: ['12:00:00'],
      series: [{ label: 'CPU', data: [10] }],
      animate: true,
    })
    expect(liveOption.animation).toBe(true)
    expect(liveOption.animationDuration).toBe(300)
    expect(liveOption.animationDurationUpdate).toBe(300)
    expect(liveOption.animationEasingUpdate).toBe('linear')
  })
})

describe('buildLineOption themeDriven', () => {
  it('omits explicit series colors so the registered theme owns the palette', () => {
    const option = buildLineOption({
      labels: ['a'],
      series: [
        { label: 'charge', data: [1] },
        { label: 'load', data: [2] },
      ],
      themeDriven: true,
    })

    for (const item of seriesOf(option)) {
      expect((item.lineStyle as Record<string, unknown>).color).toBeUndefined()
      expect(item.itemStyle).toBeUndefined()
    }
  })

  it('omits axis and legend text colors so the theme decides readability', () => {
    const option = buildLineOption({
      labels: ['a'],
      series: [{ label: 'charge', data: [1] }],
      showLegend: true,
      themeDriven: true,
    })

    const xAxis = option.xAxis as { axisLabel: Record<string, unknown> }
    const yAxis = option.yAxis as { axisLabel: Record<string, unknown> }
    const legend = option.legend as Record<string, unknown>

    // 保留 hideOverlap / formatter 等行为，只让颜色留空。
    expect(xAxis.axisLabel.color).toBeUndefined()
    expect(yAxis.axisLabel.color).toBeUndefined()
    expect(legend.textStyle).toBeUndefined()
  })

  it('keeps series geometry (symbols, dashed, width, y axis) intact', () => {
    const option = buildLineOption({
      labels: ['a'],
      series: [{ label: 'charge', data: [1], pointRadius: 3, dashed: true, lineWidth: 3, yAxisIndex: 1 }],
      themeDriven: true,
    })

    const series = seriesOf(option)[0]
    expect(series.showSymbol).toBe(true)
    expect(series.symbolSize).toBe(3)
    expect((series.lineStyle as Record<string, unknown>).type).toBe('dashed')
    expect((series.lineStyle as Record<string, unknown>).width).toBe(3)
    expect(series.yAxisIndex).toBe(1)
  })

  it('still formats tooltip rows and axis labels', () => {
    const option = buildLineOption({
      labels: ['a'],
      series: [{ label: 'charge', data: [42] }],
      themeDriven: true,
      valueFormatter: value => `${value}%`,
    })

    const tooltip = option.tooltip as { formatter: (params: unknown) => string }
    expect(tooltip.formatter([{ axisValueLabel: '18:00', seriesName: 'charge', value: 42, dataIndex: 0 }]))
      .toContain('charge: 42%')

    const yAxis = option.yAxis as { axisLabel: { formatter: (value: number) => string } }
    expect(yAxis.axisLabel.formatter(42)).toBe('42%')
  })
})

describe('buildBarOption', () => {
  it('puts the category axis on y when horizontal', () => {
    const option = buildBarOption(
      { labels: ['node-a', 'node-b'], series: [{ label: '', data: [70, 40] }] },
      true,
      true,
    )

    expect((option.yAxis as Record<string, unknown>).type).toBe('category')
    expect((option.xAxis as Record<string, unknown>).type).toBe('value')
  })

  it('keeps the category axis on x when vertical', () => {
    const option = buildBarOption(
      { labels: ['a', 'b'], series: [{ label: '', data: [1, 2] }] },
      false,
      false,
    )

    expect((option.xAxis as Record<string, unknown>).type).toBe('category')
    expect((option.yAxis as Record<string, unknown>).type).toBe('value')
  })

  it('hides the legend by default for single-purpose rankings', () => {
    const option = buildBarOption({ labels: ['a'], series: [{ label: '', data: [1] }] })

    expect((option.legend as Record<string, unknown>).show).toBe(false)
  })

  it('defaults to the light dashboard axis colors when none are given', () => {
    const option = buildBarOption({ labels: ['a'], series: [{ label: '', data: [1] }] })
    const yAxis = option.yAxis as { axisLabel: { color: string } }

    // 不传颜色时沿用大屏浅色标签，仪表盘会显式传主题色覆盖。
    expect(yAxis.axisLabel.color).toBe('rgba(255, 255, 255, 0.7)')
  })

  it('honours an explicit axis label and grid color so host dashboards match their theme', () => {
    const option = buildBarOption({
      labels: ['a'],
      series: [{ label: '', data: [1] }],
      axisLabelColor: 'rgba(0, 0, 0, 0.82)',
      splitLineColor: 'rgba(0, 0, 0, 0.12)',
    })
    const yAxis = option.yAxis as {
      axisLabel: { color: string }
      splitLine: { lineStyle: { color: string } }
    }

    expect(yAxis.axisLabel.color).toBe('rgba(0, 0, 0, 0.82)')
    expect(yAxis.splitLine.lineStyle.color).toBe('rgba(0, 0, 0, 0.12)')
  })
})

describe('buildDoughnutOption', () => {
  it('maps items into pie data with explicit colors', () => {
    const option = buildDoughnutOption([
      { name: 'normal', value: 8, color: '#00B0FF' },
      { name: 'warning', value: 2, color: '#FFC107' },
    ])

    const data = seriesOf(option)[0].data as { name: string; value: number; itemStyle: { color: string } }[]
    expect(data).toHaveLength(2)
    expect(data[0].name).toBe('normal')
    expect(data[0].value).toBe(8)
    expect(data[0].itemStyle.color).toBe('#00B0FF')
  })

  it('renders the centre value and caption as one rich-text block', () => {
    const option = buildDoughnutOption(
      [{ name: 'arch', value: 3 }],
      { centerLabel: '3', centerSubLabel: '节点总数' },
    )

    const graphic = option.graphic as { style: { text: string; rich: Record<string, unknown> } }[]
    // 必须只有一块文本：拆成两个 graphic 元素时 ECharts 会忽略 x/y 偏移，
    // 两行会叠在同一位置。
    expect(graphic).toHaveLength(1)
    expect(graphic[0].style.text).toContain('{value|3}')
    expect(graphic[0].style.text).toContain('{sub|节点总数}')
    expect(graphic[0].style.text).toContain('\n')
    expect(graphic[0].style.rich).toHaveProperty('value')
    expect(graphic[0].style.rich).toHaveProperty('sub')
  })

  it('omits the caption line when no caption is given', () => {
    const option = buildDoughnutOption([{ name: 'arch', value: 3 }], { centerLabel: '3' })

    const graphic = option.graphic as { style: { text: string } }[]
    expect(graphic[0].style.text).toBe('{value|3}')
    expect(graphic[0].style.text).not.toContain('\n')
  })

  it('keeps the centre text colours overridable per theme', () => {
    const option = buildDoughnutOption(
      [{ name: 'arch', value: 3 }],
      {
        centerLabel: '3',
        centerSubLabel: '节点总数',
        centerLabelColor: 'rgb(240, 240, 240)',
        centerSubLabelColor: 'rgba(240, 240, 240, 0.62)',
      },
    )

    const graphic = option.graphic as {
      style: { rich: { value: { fill: string }; sub: { fill: string } } }
    }[]
    expect(graphic[0].style.rich.value.fill).toBe('rgb(240, 240, 240)')
    expect(graphic[0].style.rich.sub.fill).toBe('rgba(240, 240, 240, 0.62)')
  })

  it('omits centre labels when no centre value is provided', () => {
    const option = buildDoughnutOption([{ name: 'arch', value: 3 }])

    expect(option.graphic).toBeUndefined()
  })
})

describe('buildGaugeOption', () => {
  it('clamps out-of-range values into 0-100', () => {
    const over = buildGaugeOption(180)
    const under = buildGaugeOption(-20)

    const overData = seriesOf(over)[0].data as { value: number }[]
    const underData = seriesOf(under)[0].data as { value: number }[]
    expect(overData[0].value).toBe(100)
    expect(underData[0].value).toBe(0)
  })

  it('renders the percentage and caption as one rich-text block', () => {
    const option = buildGaugeOption(92.34, { label: '在线率' })
    const graphic = option.graphic as { style: { text: string; rich: Record<string, unknown> } }[]

    expect(graphic).toHaveLength(1)
    expect(graphic[0].style.text).toContain('{value|92.3%}')
    expect(graphic[0].style.text).toContain('{sub|在线率}')
    expect(graphic[0].style.rich).toHaveProperty('value')
    expect(graphic[0].style.rich).toHaveProperty('sub')
  })

  it('renders only the percentage when no caption is given', () => {
    const option = buildGaugeOption(50)
    const graphic = option.graphic as { style: { text: string } }[]

    expect(graphic[0].style.text).toBe('{value|50.0%}')
  })

  it('survives a non-numeric percentage', () => {
    const option = buildGaugeOption(Number.NaN)
    const data = seriesOf(option)[0].data as { value: number }[]

    expect(data[0].value).toBe(0)
  })
})

describe('buildComboOption', () => {
  it('assigns bars to the left axis and lines to the right axis', () => {
    const option = buildComboOption({
      labels: ['05-01', '05-02'],
      bars: [{ label: '成功', data: [3, 4] }],
      lines: [{ label: '平均耗时', data: [1.2, 2.4] }],
    })

    const series = seriesOf(option)
    expect(series[0].yAxisIndex).toBe(0)
    expect(series[1].yAxisIndex).toBe(1)
    expect((option.yAxis as Record<string, unknown>[])).toHaveLength(2)
  })

  it('keeps both bar series on the left axis', () => {
    const option = buildComboOption({
      labels: ['05-01'],
      bars: [
        { label: '成功', data: [1] },
        { label: '失败', data: [2] },
      ],
      lines: [{ label: '平均耗时', data: [3] }],
    })

    const series = seriesOf(option)
    expect(series[0].yAxisIndex).toBe(0)
    expect(series[1].yAxisIndex).toBe(0)
    expect(series[2].yAxisIndex).toBe(1)
  })
})

describe('buildSparklineOption', () => {
  it('hides every axis so only the shape remains', () => {
    const option = buildSparklineOption([1, 2, 3])

    expect((option.xAxis as Record<string, unknown>).show).toBe(false)
    expect((option.yAxis as Record<string, unknown>).show).toBe(false)
    expect((option.tooltip as Record<string, unknown>).show).toBe(false)
    expect((option.legend as Record<string, unknown>).show).toBe(false)
  })

  it('keeps the raw values as the series data', () => {
    const option = buildSparklineOption([4, 5, 6])
    const series = seriesOf(option)[0]

    expect(series.data).toEqual([4, 5, 6])
    expect(series.showSymbol).toBe(false)
  })
})

describe('grid layout', () => {
  /** 所有会生成直角坐标系的构造器。 */
  const GRID_BUILDERS: [string, () => Record<string, unknown>][] = [
    ['buildLineOption', () => buildLineOption({ labels: ['a'], series: [{ label: 's', data: [1] }] })],
    ['buildBarOption', () => buildBarOption({ labels: ['a'], series: [{ label: 's', data: [1] }] })],
    [
      'buildComboOption',
      () => buildComboOption({ labels: ['a'], bars: [{ label: 'b', data: [1] }], lines: [{ label: 'l', data: [1] }] }),
    ],
    ['buildSparklineOption', () => buildSparklineOption([1, 2])],
  ]

  it.each(GRID_BUILDERS)('%s 不使用 ECharts 6 已废弃的 grid.containLabel', (_name, build) => {
    const grid = build().grid as Record<string, unknown>

    // ECharts 6 用 outerBoundsMode / outerBoundsContain 取代 containLabel，
    // 继续使用废弃字段会在控制台持续告警。
    expect(grid).not.toHaveProperty('containLabel')
  })

  it.each(GRID_BUILDERS.filter(([name]) => name !== 'buildSparklineOption'))(
    '%s 通过 outerBounds 让网格包含坐标轴标签',
    (_name, build) => {
      const grid = build().grid as Record<string, unknown>

      expect(grid.outerBoundsMode).toBe('same')
      expect(grid.outerBoundsContain).toBe('axisLabel')
    },
  )

  it('迷你图不为轴标签预留外边界', () => {
    const grid = buildSparklineOption([1, 2]).grid as Record<string, unknown>

    expect(grid.outerBoundsMode).toBeUndefined()
  })
})
