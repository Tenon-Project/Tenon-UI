import type { InjectionKey, Ref } from 'vue'

/** Loading for navigation inside the already mounted cluster workspace shell. */
export const WORKSPACE_ROUTE_LOADING: InjectionKey<Readonly<Ref<boolean>>> = Symbol('workspace-route-loading')
