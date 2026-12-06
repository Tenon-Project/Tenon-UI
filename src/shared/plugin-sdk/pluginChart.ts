/**
 * 插件宿主图表组件。
 *
 * 插件前端通过 `vue3-sfc-loader` 在浏览器里运行时编译，模块缓存只认精确的裸
 * 模块名，`echarts/core` 这类子路径无法解析。因此芯片图表能力由宿主以组件形式
 * 提供：插件只需 `import { PluginChart } from '@tenon/plugin-ui'`，
 * 自身不必声明前端依赖，也不必在源码里出现图表库名字。
 */
import { defineComponent, h, type PropType } from 'vue'

import EChart from '@/shared/charts/EChart.vue'
import type { EChartsOption } from '@/shared/charts/echarts'

export const PluginChart = defineComponent({
  name: 'PluginChart',
  props: {
    /** ECharts option。 */
    option: { type: Object as PropType<EChartsOption | Record<string, unknown>>, required: true },
    /** 固定高度；`fill` 为 true 时忽略。 */
    height: { type: [Number, String] as PropType<number | string>, default: 180 },
    /** 是否撑满父容器高度。 */
    fill: { type: Boolean, default: false },
    /** 暂停重绘，拖拽宿主布局时使用。 */
    paused: { type: Boolean, default: false },
    /** 数据加载中。 */
    loading: { type: Boolean, default: false },
    /** 是否为空数据。 */
    empty: { type: Boolean, default: false },
    /** 空态文案。 */
    emptyText: { type: String, default: '' },
  },
  setup(props, { slots }) {
    return () =>
      h(
        EChart,
        {
          option: props.option,
          height: props.height,
          fill: props.fill,
          paused: props.paused,
          loading: props.loading,
          empty: props.empty,
          emptyText: props.emptyText,
        },
        slots.empty ? { empty: slots.empty } : undefined,
      )
  },
})

export default PluginChart
