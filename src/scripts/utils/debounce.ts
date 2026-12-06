export type DebouncedFunction<T extends (...args: any[]) => unknown> = ((this: ThisParameterType<T>, ...args: Parameters<T>) => void) & {
  cancel: () => void
}

export const debounce = <T extends (...args: any[]) => unknown>(fun: T, wait: number): DebouncedFunction<T> => {
  let timer: ReturnType<typeof setTimeout> | null = null
  const debounced = function (this: ThisParameterType<T>, ...args: Parameters<T>) {
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      fun.apply(this, args)
    }, wait)
  } as DebouncedFunction<T>

  debounced.cancel = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  return debounced
}
