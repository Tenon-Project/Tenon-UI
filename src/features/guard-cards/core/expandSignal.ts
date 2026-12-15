import { inject, ref, type InjectionKey, type Ref } from 'vue'

export const GUARD_EXPAND_ALL_KEY: InjectionKey<Ref<number>> = Symbol('guard-expand-all-signal')

export function useOptionalExpandSignal() {
  return inject(GUARD_EXPAND_ALL_KEY, ref(0))
}
