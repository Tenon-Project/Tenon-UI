import type { PluginLifecycleDependency } from "@/types/plugin"

export function getHardBlockingDependencies(dependencies: PluginLifecycleDependency[] = []): PluginLifecycleDependency[] {
  return dependencies.filter(dependency => {
    if (dependency?.optional) return false
    if (typeof dependency?.hard_blocking === 'boolean') return dependency.hard_blocking
    return !dependency?.installed
      || !dependency?.version_satisfied
      || dependency?.status === 'uninstalling'
  })
}

export function getAutoEnableDependencies(dependencies: PluginLifecycleDependency[] = []): PluginLifecycleDependency[] {
  return dependencies.filter(dependency => {
    if (dependency?.optional) return false
    if (typeof dependency?.auto_enable_available === 'boolean') {
      return dependency.auto_enable_available
    }
    return dependency?.installed
      && dependency?.version_satisfied
      && !dependency?.enabled
      && dependency?.status !== 'uninstalling'
  })
}
