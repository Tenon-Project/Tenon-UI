import { describe, expect, it, vi } from 'vitest'
import { withYamlWorker } from './monacoYamlWorker'
import type * as MonacoApi from 'monaco-editor'

function stubMonaco() {
  const createWebWorker = vi.fn(() => ({ dispose: vi.fn() }))
  const monaco = {
    editor: { createWebWorker },
  } as unknown as typeof MonacoApi
  const worker = { postMessage: vi.fn(), terminate: vi.fn() } as unknown as Worker
  return { monaco, createWebWorker, worker }
}

describe('monaco-yaml 2.x worker manager compatibility with Monaco 0.57', () => {
  it('starts the real YAML worker with the two-message bootstrap before wrapping it', () => {
    const { monaco, createWebWorker, worker } = stubMonaco()
    const factory = vi.fn(() => worker)
    const yamlMonaco = withYamlWorker(monaco, factory)
    const createData = { validate: true, schemas: [{ uri: 'inmemory://schema' }] }
    const legacyOptions = {
      label: 'yaml',
      moduleId: 'monaco-yaml/yaml.worker',
      createData,
    } as unknown as MonacoApi.editor.IInternalWebWorkerOptions

    yamlMonaco.editor.createWebWorker(legacyOptions)

    expect(factory).toHaveBeenCalledOnce()
    expect(worker.postMessage).toHaveBeenNthCalledWith(1, 'ignore')
    expect(worker.postMessage).toHaveBeenNthCalledWith(2, createData)
    expect(createWebWorker).toHaveBeenCalledWith({ worker, host: undefined, keepIdleModels: undefined })
    expect(monaco.editor.createWebWorker).toBe(createWebWorker)
  })

  it('does not interfere with already-modern worker options', () => {
    const { monaco, createWebWorker, worker } = stubMonaco()
    const factory = vi.fn(() => worker)
    const options = { worker, keepIdleModels: true }
    withYamlWorker(monaco, factory).editor.createWebWorker(options)
    expect(factory).not.toHaveBeenCalled()
    expect(createWebWorker).toHaveBeenCalledWith(options)
  })

  it('cleans up if the YAML bootstrap fails', () => {
    const { monaco, worker } = stubMonaco()
    vi.mocked(worker.postMessage).mockImplementationOnce(() => { throw new Error('cannot post') })
    expect(() => withYamlWorker(monaco, () => worker).editor.createWebWorker({
      label: 'yaml', createData: {},
    } as unknown as MonacoApi.editor.IInternalWebWorkerOptions)).toThrow('cannot post')
    expect(worker.terminate).toHaveBeenCalledOnce()
  })
})
