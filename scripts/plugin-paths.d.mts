export const repositoryRoot: string
export function frontendPath(directory: string, name?: string): string
export function pluginRoot(directory: string): string
export function pluginAliases(roots: string[]): {
  resolveId(this: { resolve: (id: string) => Promise<{ id: string }> }, source: string, importer: string): Promise<{ id: string } | null>
}
