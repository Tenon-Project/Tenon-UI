import { describe, expect, it } from 'vitest'
import { validateRequirements } from '@/shared/editor/monarch/requirements'

describe('validateRequirements', () => {
  it('接受常见依赖写法', () => {
    const text = [
      'torch==2.2.2',
      'transformers>=4.41.2',
      'numpy~=1.26.0',
      'accelerate!=0.20.0',
      'requests[security]==2.31.0',
      'flash-attn==2.5.6; python_version >= "3.10"',
      'pkg @ https://example.com/pkg-1.0.whl',
    ].join('\n')
    expect(validateRequirements(text)).toEqual([])
  })

  it('接受 pip 选项行与注释', () => {
    const text = [
      '# 基础依赖',
      '-r base.txt',
      '--index-url https://pypi.example.com/simple',
      '--extra-index-url https://mirror.example.com',
      '',
      'torch==2.2.2  # 训练主框架',
    ].join('\n')
    expect(validateRequirements(text)).toEqual([])
  })

  it('标记无法识别的行', () => {
    const diagnostics = validateRequirements('torch==2.2.2\n???broken???')
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0].startLineNumber).toBe(2)
    expect(diagnostics[0].severity).toBe('warning')
  })

  it('包名后跟非法约束时给出提示', () => {
    const diagnostics = validateRequirements('torch version two')
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0].message).toContain('版本约束')
  })

  it('空文本返回无诊断', () => {
    expect(validateRequirements('')).toEqual([])
    expect(validateRequirements('\n\n# only comments\n')).toEqual([])
  })

  it('诊断行号与原始行对应', () => {
    const text = ['torch==2.2.2', '', '# 注释', '!!!']
    const diagnostics = validateRequirements(text.join('\n'))
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0].startLineNumber).toBe(4)
  })
})
