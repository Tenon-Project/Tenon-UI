import { defineComponent, h, ref, watch } from 'vue'

export const PluginSheetHandle = defineComponent({
  name: 'PluginSheetHandle',
  props: { label: { type: String, required: true } },
  emits: ['close'],
  setup(props, { emit }) {
    let start: number | null = null
    let pointerId: number | null = null
    let distance = 0
    let surface: HTMLElement | null = null
    let dragged = false
    function finish(cancelled: boolean): void {
      const threshold = Math.min(120, (surface?.clientHeight || 480) * .25)
      if (surface) surface.style.transform = ''
      if (!cancelled && distance >= threshold) emit('close')
      start = null
      pointerId = null
      distance = 0
      surface = null
    }
    return () => h('button', {
      type: 'button', class: 'sm-sheet-handle', 'aria-label': props.label, title: props.label,
      onPointerdown: (event: PointerEvent) => {
        if (!event.isPrimary || event.button !== 0) return
        if (start !== null) return
        const button = event.currentTarget as HTMLElement
        surface = button.closest<HTMLElement>('.sm-bottom-sheet__surface')
        start = event.clientY
        pointerId = event.pointerId
        distance = 0
        dragged = false
        button.setPointerCapture(event.pointerId)
      },
      onPointermove: (event: PointerEvent) => {
        if (start === null || event.pointerId !== pointerId) return
        distance = Math.max(0, event.clientY - start)
        dragged ||= distance > 5
        if (surface) surface.style.transform = `translateY(${distance}px)`
      },
      onPointerup: (event: PointerEvent) => { if (event.pointerId === pointerId) finish(false) },
      onPointercancel: (event: PointerEvent) => { if (event.pointerId === pointerId) finish(true) },
      onLostpointercapture: (event: PointerEvent) => { if (start !== null && event.pointerId === pointerId) finish(true) },
      onClick: () => { if (!dragged) emit('close'); dragged = false },
    }, h('span', { 'aria-hidden': 'true' }))
  },
})

export const PluginExpandableTitle = defineComponent({
  name: 'PluginExpandableTitle',
  props: {
    title: { type: String, required: true },
    expandLabel: { type: String, required: true },
    collapseLabel: { type: String, required: true },
    collapsible: { type: Boolean, default: true },
    resetKey: { type: String, default: '' },
    pageTitle: { type: Boolean, default: false },
  },
  setup(props) {
    const expanded = ref(false)
    watch(() => [props.title, props.resetKey], () => { expanded.value = false })
    return () => h(props.pageTitle ? 'h1' : 'h2', {
      class: props.pageTitle ? 'sm-page-header__title' : 'sm-detail-panel__title text-h6',
      'aria-label': props.title,
    }, props.collapsible
      ? h('button', {
        type: 'button', class: ['sm-sheet-title', { 'sm-sheet-title--expanded': expanded.value }],
        'aria-expanded': expanded.value, 'aria-label': expanded.value ? props.collapseLabel : props.expandLabel,
        title: props.title, onClick: () => { expanded.value = !expanded.value },
      }, props.title) : props.title)
  },
})
