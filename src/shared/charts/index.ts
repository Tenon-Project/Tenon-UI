/**
 * 共享图表层统一出口。
 *
 * 宿主组件从 `@/shared/charts` 导入，避免各处深挖具体文件路径。
 */
export { echarts, type EChartsOption } from './echarts'
export {
  buildBarOption,
  buildComboOption,
  buildDoughnutOption,
  buildGaugeOption,
  buildLineOption,
  buildSparklineOption,
  type ChartAxisType,
  type ChartOptionInput,
  type ChartSeriesInput,
  type ComboBarSeries,
  type ComboLineSeries,
  type PieChartItem,
} from './echarts'
export {
  areaGradient,
  chartPalette,
  DARK_CHART_COLORS,
  getThemeColor,
  LIGHT_CHART_COLORS,
  paletteColor,
  resolveCssColor,
  SCREEN_AXIS_LABEL_COLOR,
  SCREEN_AXIS_SPLIT_COLOR,
  SCREEN_CHART_COLORS,
  SCREEN_TOOLTIP_BACKGROUND,
  SCREEN_TOOLTIP_BORDER,
} from './palette'
export { supportsTimeAxis, toTimePairs, trimWindow, type ValueSeries } from './series'
export {
  BYTE_UNITS,
  formatScaledByteValue,
  resolveByteScale,
  scaleByteValues,
  type ByteScale,
  type ByteUnit,
} from './units'
export { default as EChart } from './EChart.vue'
