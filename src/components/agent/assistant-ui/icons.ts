import { defineComponent, h } from 'vue'

/** 用宿主图标集提供 assistant-ui 控件图标。 */
function icon(name: string) {
  return defineComponent({
    inheritAttrs: false,
    setup(_, { attrs }) {
      return () => h('i', { ...attrs, class: ['mdi', name, 'aui-icon', attrs.class], 'aria-hidden': 'true' })
    },
  })
}

export const ArrowDownIcon = icon('mdi-arrow-down')
export const ArrowUpIcon = icon('mdi-arrow-up')
export const PaperclipIcon = icon('mdi-paperclip')
export const SquareIcon = icon('mdi-stop')
export const XIcon = icon('mdi-close')
export const CheckIcon = icon('mdi-check')
export const ChevronLeftIcon = icon('mdi-chevron-left')
export const ChevronRightIcon = icon('mdi-chevron-right')
export const ChevronDownIcon = icon('mdi-chevron-down')
export const CopyIcon = icon('mdi-content-copy')
export const PencilIcon = icon('mdi-pencil-outline')
export const RefreshCwIcon = icon('mdi-refresh')
export const BrainIcon = icon('mdi-brain')
export const AlertCircleIcon = icon('mdi-alert-circle-outline')
export const CircleMinusIcon = icon('mdi-minus-circle-outline')
export const LoaderIcon = icon('mdi-loading')
export const XCircleIcon = icon('mdi-close-circle-outline')
export const ArchiveIcon = icon('mdi-archive-outline')
export const MoreHorizontalIcon = icon('mdi-dots-horizontal')
export const PlusIcon = icon('mdi-plus')
export const SearchIcon = icon('mdi-magnify')
export const TrashIcon = icon('mdi-trash-can-outline')
