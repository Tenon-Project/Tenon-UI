/**
 * ECharts 按需注册与图表 option 构造器。
 *
 * 全站图表共用这一处注册与配置基线，避免每个组件各自拼 grid / tooltip / 轴配置。
 * 只注册实际用到的图表与组件，控制打包体积。
 */
import * as echarts from 'echarts/core'
import { BarChart, GaugeChart, LineChart, ParallelChart, PieChart, ScatterChart } from 'echarts/charts'
import {
  AriaComponent,
  DataZoomComponent,
  GraphicComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  ParallelComponent,
  TitleComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

import { areaGradient, resolveCssColor, SCREEN_AXIS_LABEL_COLOR } from './palette'
import { toTimePairs } from './series'

echarts.use([
  LineChart,
  BarChart,
  PieChart,
  GaugeChart,
  ParallelChart,
  ScatterChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  TitleComponent,
  MarkLineComponent,
  GraphicComponent,
  AriaComponent,
  ParallelComponent,
  VisualMapComponent,
  CanvasRenderer,
])

export { echarts }
export type { EChartsOption } from 'echarts'

/** 单个数据点：普通数值，或时间轴上的 `[时间戳, 数值]`。 */
export type ChartSeriesPoint = number | null | readonly [number, number | null]

/** 中性数据序列：图表消费的统一形状。 */
export interface ChartSeriesInput {
  /** 序列名，用于图例与 tooltip。 */
  label: string
  /** 与横轴标签一一对应的数值；时间轴模式下可传 `[时间戳, 数值]`。 */
  data: readonly ChartSeriesPoint[]
  /** 序列颜色；缺省按调色板顺序取色。 */
  color?: string
  /** 是否填充面积。 */
  area?: boolean
  /** 是否默认在图例中隐藏。 */
  hidden?: boolean
  /** 是否平滑曲线。 */
  smooth?: boolean
  /** 线宽。 */
  lineWidth?: number
  /** 数据点半径；0 表示不显示数据点。 */
  pointRadius?: number
  /** 虚线样式。 */
  dashed?: boolean
  /** 归属的 y 轴索引（双轴图用）。 */
  yAxisIndex?: number
}

/** 横轴形态。 */
export type ChartAxisType = 'category' | 'time'

/** 构造图表 option 的公共入参。 */
export interface ChartOptionInput {
  /** 横轴标签。 */
  labels: readonly string[]
  /** 数据序列。 */
  series: readonly ChartSeriesInput[]
  /** 横轴类型，默认类目轴。 */
  xAxisType?: ChartAxisType
  /** 数值轴显示格式，例如 `{value}%`。 */
  valueFormatter?: (value: number) => string
  /** tooltip 数值格式，可拿到所属序列名与数据点索引。 */
  tooltipFormatter?: (value: number, seriesLabel: string, dataIndex: number) => string
  /** 是否显示图例。 */
  showLegend?: boolean
  /** 是否显示横向网格线。 */
  showSplitLine?: boolean
  /** 数值轴最小值。 */
  min?: number
  /** 数值轴最大值。 */
  max?: number
  /** 是否启用 dataZoom（滚轮缩放）。 */
  enableZoom?: boolean
  /** 是否启用 LTTB 采样（大数据量时间序列）。 */
  enableSampling?: boolean
  /** 面积渐变顶部透明度。 */
  areaTopAlpha?: number
  /** 面积渐变底部透明度。 */
  areaBottomAlpha?: number
  /** 图表内边距，紧凑卡片可传更小的值。 */
  padding?: { top?: number; right?: number; bottom?: number; left?: number }
  /** 坐标轴标签颜色，默认跟随深浅色主题。 */
  axisLabelColor?: string
  /** 坐标轴网格线颜色，默认跟随深浅色主题。 */
  splitLineColor?: string
  /**
   * 是否启用数据更新平滑过渡动画。
   *
   * 历史大数据量图表默认关闭以保证流畅度；实时监控图可显式开启。
   */
  animate?: boolean
  /**
   * 是否交由 ECharts 主题决定配色。
   *
   * 为 true 时不再写死序列颜色与坐标轴文字颜色，全部取自
   * `EChart` 在 init 时绑定的 `tenon-light` / `tenon-dark` 主题。
   * 插件与主题无关的调用方用这个模式，深浅色切换时无需重建 option。
   */
  themeDriven?: boolean
}

/** 统一的文字样式基线。 */
const AXIS_LABEL_STYLE = {
  color: 'rgba(128, 128, 128, 0.82)',
  fontSize: 10,
}

/** 统一的网格线样式基线。 */
const SPLIT_LINE_STYLE = {
  lineStyle: {
    color: 'rgba(128, 128, 128, 0.12)',
  },
}

/**
 * 图表文字默认色。
 *
 * 不能写死成深色：宿主有暗色主题，固定 `#333` 在深色背景上几乎不可读。
 * 这里用中等灰并在组件层按主题覆盖；未覆盖时至少深浅背景都能辨认。
 */
const DEFAULT_TEXT_COLOR = 'rgba(128, 128, 128, 0.95)'

/** 次要文字默认色，主观感弱于主文案。 */
const DEFAULT_MUTED_TEXT_COLOR = 'rgba(128, 128, 128, 0.75)'

/**
 * 构造图表网格配置。
 *
 * ECharts 6 里 `grid.containLabel` 已废弃，官方等价写法是
 * `{outerBoundsMode: 'same', outerBoundsContain: 'axisLabel'}`：
 * 让网格外边界包含坐标轴标签，避免标签被裁掉。这里统一封装，
 * 避免各处继续使用已废弃字段产生运行时告警。
 *
 * @param padding 内边距。
 * @param containAxisLabel 是否让外边界包含轴标签，默认包含。
 * @returns ECharts grid 配置。
 */
function buildGrid(
  padding?: { top?: number; right?: number; bottom?: number; left?: number },
  containAxisLabel = true,
): Record<string, unknown> {
  return {
    top: padding?.top ?? 10,
    right: padding?.right ?? 8,
    bottom: padding?.bottom ?? 10,
    left: padding?.left ?? 4,
    ...(containAxisLabel ? { outerBoundsMode: 'same' as const, outerBoundsContain: 'axisLabel' as const } : {}),
  }
}

/** 统一的 tooltip 样式基线。 */
const TOOLTIP_BASE = {
  trigger: 'axis' as const,
  axisPointer: { type: 'line' as const },
  confine: true,
  backgroundColor: 'rgba(30, 34, 42, 0.94)',
  borderWidth: 0,
  textStyle: { color: '#fff', fontSize: 11 },
}

/**
 * 按索引和是否暗色为序列补全颜色。
 *
 * @param series 输入序列。
 * @returns 带具体色值的序列。
 */
function withColor(series: readonly ChartSeriesInput[], dark: boolean): { label: string; color: string }[] {
  const colors = dark
    ? ['#9BB7D4', '#4FD1C5', '#FFC857', '#B79CED', '#FF6B6B', '#6FB3C4', '#94A6BC', '#E88FB4', '#7FA6E0', '#8CC98F']
    : ['#1867C0', '#20A7A5', '#F5A623', '#8A62D3', '#D64545', '#4A90A4', '#62748A', '#D06B9A', '#4D78CC', '#5D9B62']
  return series.map((item, index) => ({
    label: item.label,
    color: item.color ? resolveCssColor(item.color) : colors[index % colors.length],
  }))
}

/**
 * 构造折线 / 面积图 option。
 *
 * 单序列默认填充面积以强调趋势与量级，多序列默认只用线条避免互相遮挡；
 * 调用方可用每个序列的 `area` 字段覆盖。
 *
 * @param input 图表数据与展示参数。
 * @param dark 是否暗色主题。
 * @returns ECharts option。
 */
export function buildLineOption(input: ChartOptionInput, dark = false): Record<string, unknown> {
  const colors = withColor(input.series, dark)
  const themeDriven = input.themeDriven === true
  const isMultiSeries = input.series.length > 1
  const useTimeAxis = input.xAxisType === 'time'
  const axisLabelColor =
    input.axisLabelColor ?? (dark ? 'rgba(226, 232, 240, 0.72)' : 'rgba(71, 85, 105, 0.82)')
  const splitLineColor =
    input.splitLineColor ?? (dark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.08)')
  const axisLabelStyle = {
    color: axisLabelColor,
    fontSize: 11,
  }
  const splitLineStyle = {
    lineStyle: {
      color: splitLineColor,
    },
  }

  const series = input.series.map((item, index) => {
    const color = colors[index].color
    const area = item.area ?? !isMultiSeries
    // 时间轴模式下若调用方传的是扁平数值序列，自动配对 labels 转为 `[毫秒时间戳, 数值]`，
    // 否则 ECharts 会把数组下标 0,1,2... 当成 1970-01-01 00:00:00.00x 毫秒时间戳渲染。
    const hasTuplePoints = item.data.some(point => Array.isArray(point))
    const seriesData = useTimeAxis && !hasTuplePoints
      ? toTimePairs(input.labels, item.data as readonly (number | null)[])
      : item.data
    // 主题驱动模式下颜色留空，交给注册主题的 color 序列按索引取色。
    const themeColor = themeDriven ? undefined : color
    return {
      type: 'line' as const,
      name: item.label,
      data: seriesData,
      smooth: item.smooth ?? true,
      showSymbol: (item.pointRadius ?? 0) > 0,
      symbolSize: item.pointRadius ?? 0,
      lineStyle: {
        width: item.lineWidth ?? 2,
        ...(themeColor ? { color: themeColor } : {}),
        type: item.dashed ? ('dashed' as const) : ('solid' as const),
      },
      ...(themeColor ? { itemStyle: { color: themeColor } } : {}),
      // 主题驱动模式下不指定面积色，ECharts 会沿用序列自身颜色，
      // 深浅色切换后不会残留旧主题的渐变。
      areaStyle: area
        ? (themeDriven ? {} : { color: areaGradient(color, input.areaTopAlpha, input.areaBottomAlpha) })
        : undefined,
      sampling: input.enableSampling ? ('lttb' as const) : undefined,
      yAxisIndex: item.yAxisIndex ?? 0,
    }
  })

  const formatValue = (value: number): string => {
    if (input.valueFormatter) return input.valueFormatter(value)
    return String(value)
  }

  const animationConfig = input.animate
    ? {
        animation: true,
        animationDuration: 300,
        animationDurationUpdate: 300,
        animationEasingUpdate: 'linear' as const,
      }
    : {
        animation: false,
      }

  return {
    ...animationConfig,
    aria: { enabled: true },
    grid: buildGrid({
      top: input.padding?.top ?? 12,
      right: input.padding?.right ?? 12,
      bottom: input.padding?.bottom ?? (input.showLegend ? 34 : 8),
      left: input.padding?.left ?? 8,
    }),
    tooltip: {
      ...(themeDriven
        ? { trigger: 'axis' as const, axisPointer: { type: 'line' as const }, confine: true }
        : TOOLTIP_BASE),
      formatter: (params: unknown) => {
        const items = Array.isArray(params) ? params : [params]
        if (items.length === 0) return ''
        const header = String((items[0] as { axisValueLabel?: string }).axisValueLabel ?? '')
        const rows = items.map(item => {
          const entry = item as { seriesName?: string; value?: unknown; marker?: string; dataIndex?: number }
          const raw = Array.isArray(entry.value) ? entry.value[1] : entry.value
          const numeric = Number(raw)
          const text = input.tooltipFormatter
            ? input.tooltipFormatter(numeric, String(entry.seriesName ?? ''), entry.dataIndex ?? -1)
            : `${entry.seriesName ?? ''}: ${Number.isFinite(numeric) ? formatValue(numeric) : '-'}`
          return `${entry.marker ?? ''}${text}`
        })
        return [header, ...rows].filter(Boolean).join('<br/>')
      },
    },
    legend: {
      show: input.showLegend ?? isMultiSeries,
      type: 'scroll' as const,
      bottom: 0,
      itemWidth: 12,
      itemHeight: 8,
      ...(themeDriven ? {} : { textStyle: { ...axisLabelStyle, fontSize: 11 }, pageTextStyle: { color: axisLabelColor } }),
      selected: Object.fromEntries(
        input.series.filter(item => item.hidden).map(item => [item.label, false]),
      ),
    },
    xAxis: {
      type: useTimeAxis ? ('time' as const) : ('category' as const),
      boundaryGap: false,
      data: useTimeAxis ? undefined : input.labels,
      axisLabel: {
        ...(themeDriven ? {} : axisLabelStyle),
        hideOverlap: true,
      },
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value' as const,
      min: input.min,
      max: input.max,
      axisLabel: {
        ...(themeDriven ? {} : axisLabelStyle),
        formatter: (value: number) => formatValue(value),
      },
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: input.showSplitLine === false ? { show: false } : (themeDriven ? {} : splitLineStyle),
    },
    dataZoom: input.enableZoom
      ? [
          { type: 'inside' as const, throttle: 60 },
        ]
      : undefined,
    series,
  }
}

/**
 * 构造条形图 option。
 *
 * `horizontal` 为 true 时输出横向条形图（类目在 y 轴），适用于节点名较长、
 * 需要按数值降序排名的场景。
 *
 * @param input 图表数据与展示参数。
 * @param dark 是否暗色主题。
 * @param horizontal 是否横向条形。
 * @returns ECharts option。
 */
export function buildBarOption(
  input: ChartOptionInput,
  dark = false,
  horizontal = false,
): Record<string, unknown> {
  const colors = withColor(input.series, dark)

  const series = input.series.map((item, index) => {
    const color = colors[index].color
    return {
      type: 'bar' as const,
      name: item.label,
      data: item.data,
      barMaxWidth: 18,
      itemStyle: {
        color: areaGradient(color, 0.85, 0.15),
        borderRadius: horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0],
      },
      yAxisIndex: item.yAxisIndex ?? 0,
    }
  })

  const formatValue = (value: number): string => (input.valueFormatter ? input.valueFormatter(value) : String(value))

  // 大屏固定深色背景用浅色轴标签；宿主仪表盘按主题取色。
  const axisColor = input.axisLabelColor ?? SCREEN_AXIS_LABEL_COLOR
  const gridColor = input.splitLineColor ?? 'rgba(255, 255, 255, 0.06)'

  const categoryAxis = {
    type: 'category' as const,
    data: [...input.labels],
    axisLabel: { ...AXIS_LABEL_STYLE, color: axisColor, fontSize: 11 },
    axisLine: { show: false },
    axisTick: { show: false },
    splitLine: { show: false },
  }
  const valueAxis = {
    type: 'value' as const,
    min: input.min,
    max: input.max,
    axisLabel: {
      ...AXIS_LABEL_STYLE,
      color: axisColor,
      formatter: (value: number) => formatValue(value),
    },
    axisLine: { show: false },
    axisTick: { show: false },
    splitLine: input.showSplitLine === false ? { show: false } : { lineStyle: { color: gridColor } },
  }

  return {
    animation: false,
    aria: { enabled: true },
    grid: buildGrid({
      top: input.padding?.top ?? 10,
      right: input.padding?.right ?? 16,
      bottom: input.padding?.bottom ?? 10,
      left: input.padding?.left ?? 8,
    }),
    tooltip: {
      ...TOOLTIP_BASE,
      trigger: 'axis' as const,
      axisPointer: { type: 'shadow' as const },
      formatter: (params: unknown) => {
        const items = Array.isArray(params) ? params : [params]
        if (items.length === 0) return ''
        const header = String((items[0] as { name?: string }).name ?? '')
        const rows = items.map(item => {
          const entry = item as { value?: unknown; marker?: string; seriesName?: string; dataIndex?: number }
          const numeric = Number(entry.value)
          const text = input.tooltipFormatter
            ? input.tooltipFormatter(numeric, String(entry.seriesName ?? ''), entry.dataIndex ?? -1)
            : `${Number.isFinite(numeric) ? formatValue(numeric) : '-'}`
          return `${entry.marker ?? ''}${text}`
        })
        return [header, ...rows].filter(Boolean).join('<br/>')
      },
    },
    legend: {
      show: input.showLegend ?? false,
      type: 'scroll' as const,
      bottom: 0,
      textStyle: { ...AXIS_LABEL_STYLE, fontSize: 10 },
      selected: Object.fromEntries(input.series.filter(item => item.hidden).map(item => [item.label, false])),
    },
    xAxis: horizontal ? valueAxis : categoryAxis,
    yAxis: horizontal ? categoryAxis : valueAxis,
    series,
  }
}

/** 环形图数据项。 */
export interface PieChartItem {
  /** 分类名。 */
  name: string
  /** 分类数值。 */
  value: number
  /** 分类颜色。 */
  color?: string
}

/**
 * 构造环形图 option。
 *
 * @param items 分类数据。
 * @param options 展示参数。
 * @param options.centerLabel 中心主文案，例如总数。
 * @param options.centerSubLabel 中心副文案。
 * @param options.showLegend 是否显示图例，默认显示。
 * @param options.legendColor 图例文字颜色。
 * @param options.centerLabelColor 中心主文案颜色。
 * @param options.centerSubLabelColor 中心副文案颜色。
 * @param options.centerLabelSize 中心主文案字号。
 * @param options.centerSubLabelSize 中心副文案字号。
 * @param options.colors 缺省配色序列。
 * @param options.radius 环形内外半径比例。
 * @returns ECharts option。
 */
export function buildDoughnutOption(
  items: readonly PieChartItem[],
  options: {
    centerLabel?: string
    centerSubLabel?: string
    showLegend?: boolean
    legendColor?: string
    centerLabelColor?: string
    centerSubLabelColor?: string
    centerLabelSize?: number
    centerSubLabelSize?: number
    colors?: readonly string[]
    radius?: [string, string]
  } = {},
): Record<string, unknown> {
  const colors = options.colors ?? ['#00B0FF', '#FFC107', '#EF5350', '#66BB6A', '#AB47BC', '#26A69A']
  const showLegend = options.showLegend ?? true
  const hasCenter = Boolean(options.centerLabel)
  const labelSize = options.centerLabelSize ?? 22
  const subLabelSize = options.centerSubLabelSize ?? 11
  // 饼图 series 的 center 需要具体比例；graphic 的 top 用 'middle' 表示居中。
  const seriesCenterY = showLegend ? '42%' : '50%'
  const graphicTop = showLegend ? '42%' : 'middle'

  return {
    animation: false,
    aria: { enabled: true },
    tooltip: {
      ...TOOLTIP_BASE,
      trigger: 'item' as const,
      formatter: '{b}: {c} ({d}%)',
    },
    legend: {
      show: showLegend,
      bottom: 0,
      type: 'scroll' as const,
      itemWidth: 10,
      itemHeight: 10,
      textStyle: { color: options.legendColor ?? AXIS_LABEL_STYLE.color, fontSize: 11 },
    },
    series: [
      {
        type: 'pie' as const,
        radius: options.radius ?? ['52%', '74%'],
        center: ['50%', seriesCenterY],
        avoidLabelOverlap: true,
        padAngle: 1,
        itemStyle: { borderRadius: 3 },
        label: { show: false },
        labelLine: { show: false },
        data: items.map((item, index) => ({
          name: item.name,
          value: item.value,
          itemStyle: { color: item.color ? resolveCssColor(item.color) : colors[index % colors.length] },
        })),
      },
    ],
    // 中心文案用 graphic 的「以容器百分比定位 + 通过 top 抵消块高」写法，
    // 具体的垂直补偿值由 buildCenterTextGraphic 统一计算。
    graphic: hasCenter ? [buildCenterTextGraphic({
      value: String(options.centerLabel ?? ''),
      subLabel: options.centerSubLabel,
      valueSize: labelSize,
      subLabelSize,
      valueColor: options.centerLabelColor ?? DEFAULT_TEXT_COLOR,
      subLabelColor: options.centerSubLabelColor ?? DEFAULT_MUTED_TEXT_COLOR,
      centerY: graphicTop,
    })] : undefined,
  }
}

/**
 * 构造环形图/仪表盘的中心富文本。
 *
 * 主数值与说明放在同一个 text 的富文本块里，行距由 ECharts 统一排版，
 * 避免两个独立 graphic 元素在同一位置重叠。
 *
 * 垂直方向按「块自身总高度」做半高补偿：`top` 在 graphic 里是块顶边位置，
 * 直接用百分比会把两行文案整体压到圆心下方。
 *
 * @param params 文案与样式。
 * @returns ECharts graphic text 元素。
 */
function buildCenterTextGraphic(params: {
  value: string
  subLabel?: string
  valueSize: number
  subLabelSize: number
  valueColor: string
  subLabelColor: string
  centerY: string
}): Record<string, unknown> {
  const hasSubLabel = Boolean(params.subLabel)
  const valueLineHeight = params.valueSize + 4
  const subLineHeight = params.subLabelSize + 4

  return {
    type: 'text' as const,
    left: 'center',
    // `top: centerY` 让元素顶部落在该比例处；再用 `verticalAlign: 'middle'`
    // 让整块以自身中心对齐，从而不受块高变化影响。
    top: params.centerY,
    style: {
      text: hasSubLabel ? `{value|${params.value}}\n{sub|${params.subLabel}}` : `{value|${params.value}}`,
      rich: {
        value: {
          fontSize: params.valueSize,
          fontWeight: 700,
          fill: params.valueColor,
          lineHeight: valueLineHeight,
          align: 'center',
          padding: 0,
        },
        sub: {
          fontSize: params.subLabelSize,
          fill: params.subLabelColor,
          lineHeight: subLineHeight,
          align: 'center',
          padding: [2, 0, 0, 0],
        },
      },
      align: 'center',
      textAlign: 'center',
      // zrender 文本的垂直对齐方式，作用于整块富文本。
      verticalAlign: 'middle',
    },
  }
}

/**
 * 构造仪表盘 gauge option，用于单一比率（0-100%）。
 *
 * @param percent 当前百分比，调用方需保证已在 0-100 之间。
 * @param options 展示参数。
 * @param options.label 中心下方说明文案。
 * @param options.color 进度色。
 * @param options.trackColor 轨道色。
 * @param options.valueColor 中心数值颜色。
 * @param options.labelColor 说明文案颜色。
 * @param options.valueSize 中心数值字号。
 * @param options.labelSize 说明文案字号。
 * @returns ECharts option。
 */
export function buildGaugeOption(
  percent: number,
  options: {
    label?: string
    color?: string
    trackColor?: string
    valueColor?: string
    labelColor?: string
    valueSize?: number
    labelSize?: number
  } = {},
): Record<string, unknown> {
  const color = options.color ? resolveCssColor(options.color) : '#1867C0'
  const clamped = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0))
  const valueSize = options.valueSize ?? 16
  const labelSize = options.labelSize ?? 10

  return {
    animation: false,
    aria: { enabled: true },
    series: [
      {
        type: 'gauge' as const,
        startAngle: 90,
        endAngle: -270,
        radius: '88%',
        pointer: { show: false },
        progress: {
          show: true,
          overlap: false,
          roundCap: true,
          clip: false,
          itemStyle: { color },
        },
        axisLine: {
          lineStyle: {
            width: 8,
            color: [[1, options.trackColor ?? 'rgba(128, 128, 128, 0.16)']],
          },
        },
        splitLine: { show: false },
        axisTick: { show: false },
        axisLabel: { show: false },
        anchor: { show: false },
        title: { show: false },
        detail: { show: false },
        data: [{ value: clamped }],
      },
    ],
    // 数值与说明放进同一个富文本块：拆成两个 graphic 元素时 ECharts 会忽略
    // x/y 偏移而双双居中，在 82px 的小圆环里直接重叠。
    graphic: [
      buildCenterTextGraphic({
        value: `${clamped.toFixed(1)}%`,
        subLabel: options.label,
        valueSize,
        subLabelSize: labelSize,
        valueColor: options.valueColor ?? DEFAULT_TEXT_COLOR,
        subLabelColor: options.labelColor ?? DEFAULT_MUTED_TEXT_COLOR,
        centerY: 'middle',
      }),
    ],
  }
}

/** 组合图（双轴）中的柱状序列定义。 */
export interface ComboBarSeries {
  /** 序列名。 */
  label: string
  /** 数值。 */
  data: readonly number[]
  /** 颜色。 */
  color?: string
}

/** 组合图（双轴）中的折线序列定义。 */
export interface ComboLineSeries {
  /** 序列名。 */
  label: string
  /** 数值。 */
  data: readonly (number | null)[]
  /** 颜色。 */
  color?: string
  /** 数值轴显示格式。 */
  valueFormatter?: (value: number) => string
}

/**
 * 构造柱状 + 折线双轴组合图 option。
 *
 * 数量与耗时这类量纲不同的指标必须分轴，否则数量级小的指标会被压平。
 *
 * @param params 图表数据。
 * @param params.labels 类目轴标签。
 * @param params.bars 左轴柱状序列。
 * @param params.lines 右轴折线序列。
 * @param params.leftName 左轴名称。
 * @param params.rightName 右轴名称。
 * @param dark 是否暗色主题。
 * @returns ECharts option。
 */
export function buildComboOption(
  params: {
    labels: readonly string[]
    bars: readonly ComboBarSeries[]
    lines: readonly ComboLineSeries[]
    leftName?: string
    rightName?: string
  },
  dark = false,
): Record<string, unknown> {
  const barColors = dark ? ['#4FD1C5', '#FF6B6B'] : ['#20A7A5', '#D64545']
  const lineColor = dark ? '#FFC857' : '#F5A623'

  const barSeries = params.bars.map((item, index) => ({
    type: 'bar' as const,
    name: item.label,
    data: [...item.data],
    yAxisIndex: 0,
    barMaxWidth: 14,
    itemStyle: {
      color: item.color ?? barColors[index % barColors.length],
      borderRadius: [3, 3, 0, 0],
    },
  }))

  const lineSeries = params.lines.map((item, index) => ({
    type: 'line' as const,
    name: item.label,
    data: [...item.data],
    yAxisIndex: 1,
    smooth: true,
    showSymbol: true,
    symbolSize: 5,
    lineStyle: { width: 2, color: item.color ?? lineColor },
    itemStyle: { color: item.color ?? lineColor },
  }))

  return {
    animation: false,
    aria: { enabled: true },
    grid: buildGrid({ top: 10, right: 8, bottom: 34, left: 8 }),
    tooltip: {
      ...TOOLTIP_BASE,
      axisPointer: { type: 'shadow' as const },
    },
    legend: {
      show: true,
      bottom: 0,
      type: 'scroll' as const,
      itemWidth: 10,
      itemHeight: 8,
      textStyle: { ...AXIS_LABEL_STYLE, fontSize: 10 },
    },
    xAxis: {
      type: 'category' as const,
      data: [...params.labels],
      axisLabel: AXIS_LABEL_STYLE,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
    },
    yAxis: [
      {
        type: 'value' as const,
        name: params.leftName,
        nameTextStyle: { ...AXIS_LABEL_STYLE, fontSize: 9 },
        axisLabel: { ...AXIS_LABEL_STYLE, fontSize: 9 },
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: SPLIT_LINE_STYLE,
      },
      {
        type: 'value' as const,
        name: params.rightName,
        nameTextStyle: { ...AXIS_LABEL_STYLE, fontSize: 9 },
        axisLabel: {
          ...AXIS_LABEL_STYLE,
          fontSize: 9,
          formatter: (value: number) => {
            const formatter = params.lines[0]?.valueFormatter
            return formatter ? formatter(value) : String(value)
          },
        },
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
      },
    ],
    series: [...barSeries, ...lineSeries],
  }
}

/**
 * 构造迷你 sparkline 面积图 option，用于行内趋势。
 *
 * 不显示坐标轴、网格、图例与 tooltip，只保留形状，适合紧凑卡片。
 *
 * @param values 数值序列。
 * @param color 线条与面积颜色。
 * @returns ECharts option。
 */
export function buildSparklineOption(values: readonly (number | null)[], color = '#3b82f6'): Record<string, unknown> {
  const resolved = resolveCssColor(color)
  return {
    animation: false,
    aria: { enabled: false },
    // 迷你图不需要为轴标签留边，直接铺满容器。
    grid: buildGrid({ top: 2, right: 2, bottom: 2, left: 2 }, false),
    tooltip: { show: false },
    legend: { show: false },
    xAxis: { type: 'category' as const, show: false, boundaryGap: false, data: values.map((_, index) => String(index)) },
    yAxis: { type: 'value' as const, show: false, min: 0, max: 100 },
    series: [
      {
        type: 'line' as const,
        data: [...values],
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 1.5, color: resolved },
        itemStyle: { color: resolved },
        areaStyle: { color: areaGradient(resolved, 0.3, 0.02) },
      },
    ],
  }
}
