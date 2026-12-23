import type * as MonacoApi from 'monaco-editor'

interface LegacyYamlWorkerOptions {
  label: string
  moduleId: string
  createData: unknown
  host?: MonacoApi.editor.IInternalWebWorkerOptions['host']
  keepIdleModels?: boolean
}

/**
 * monaco-worker-manager 2.x uses the pre-0.57 createWebWorker options.
 * Monaco 0.57 expects the actual Worker, already supplied with its init data.
 * Adapt only the Monaco instance passed to monaco-yaml; leave JSON and other
 * editor workers on their native paths.
 */
export function withYamlWorker(
  monaco: typeof MonacoApi,
  createWorker: () => Worker,
): typeof MonacoApi {
  return {
    ...monaco,
    editor: {
      ...monaco.editor,
      createWebWorker<T extends object>(
        options: MonacoApi.editor.IInternalWebWorkerOptions | LegacyYamlWorkerOptions,
      ): MonacoApi.editor.MonacoWebWorker<T> {
        if ('worker' in options) return monaco.editor.createWebWorker<T>(options)
        if (options.label !== 'yaml') {
          throw new Error(`Unexpected legacy YAML worker label: ${options.label}`)
        }
        const worker = createWorker()
        try {
          // Match Monaco 0.57's createWebWorker helper in internal/common/workers:
          // the legacy worker-manager consumes the first message to initialize,
          // and the actual language-worker creation data arrives second.
          worker.postMessage('ignore')
          worker.postMessage(options.createData)
          return monaco.editor.createWebWorker<T>({
            worker,
            host: options.host,
            keepIdleModels: options.keepIdleModels,
          })
        } catch (error) {
          worker.terminate()
          throw error
        }
      },
    },
  }
}
