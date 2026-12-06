import { describe, expect, it } from 'vitest'
import { detectLanguageFromPath, isBuiltinLanguage, isCommandLanguage, isCustomLanguage, supportsSchemaValidation } from '@/shared/editor/languages'

describe('detectLanguageFromPath', () => {
  it('按扩展名识别语言', () => {
    expect(detectLanguageFromPath('deploy.sh')).toBe('shell')
    expect(detectLanguageFromPath('/etc/app/config.json')).toBe('json')
    expect(detectLanguageFromPath('values.yml')).toBe('yaml')
    expect(detectLanguageFromPath('train.py')).toBe('python')
    expect(detectLanguageFromPath('nginx.conf')).toBe('ini')
  })

  it('识别 Windows 脚本：bat / cmd / powershell', () => {
    expect(detectLanguageFromPath('start.bat')).toBe('bat')
    expect(detectLanguageFromPath('/srv/scripts/restart.cmd')).toBe('bat')
    expect(detectLanguageFromPath('deploy.ps1')).toBe('powershell')
    expect(detectLanguageFromPath('Module.psm1')).toBe('powershell')
    expect(detectLanguageFromPath('Config.psd1')).toBe('powershell')
  })

  it('优先匹配完整文件名', () => {
    expect(detectLanguageFromPath('Dockerfile')).toBe('dockerfile')
    expect(detectLanguageFromPath('/repo/requirements.txt')).toBe('requirements')
    expect(detectLanguageFromPath('/root/.ssh/known_hosts')).toBe('known-hosts')
    expect(detectLanguageFromPath('/etc/docker/daemon.json')).toBe('json')
    expect(detectLanguageFromPath('docker-compose.yml')).toBe('yaml')
  })

  it('文件名匹配不区分大小写', () => {
    expect(detectLanguageFromPath('dockerfile')).toBe('dockerfile')
    expect(detectLanguageFromPath('REQUIREMENTS.TXT')).toBe('requirements')
  })

  it('无扩展名的常见脚本按 Shell 处理', () => {
    expect(detectLanguageFromPath('bin/install')).toBe('shell')
    expect(detectLanguageFromPath('entrypoint')).toBe('shell')
    expect(detectLanguageFromPath('README')).toBe('plaintext')
  })

  it('未知扩展名与空路径回退明文', () => {
    expect(detectLanguageFromPath('file.unknownext')).toBe('plaintext')
    expect(detectLanguageFromPath('')).toBe('plaintext')
    expect(detectLanguageFromPath('   ')).toBe('plaintext')
    expect(detectLanguageFromPath('trailing.')).toBe('plaintext')
  })

  it('兼容 Windows 反斜杠路径', () => {
    expect(detectLanguageFromPath('C:\\app\\Dockerfile')).toBe('dockerfile')
    expect(detectLanguageFromPath('C:\\app\\run.sh')).toBe('shell')
  })
})

describe('语言分类', () => {
  it('内置语言与自定义语言不重叠', () => {
    expect(isBuiltinLanguage('json')).toBe(true)
    expect(isCustomLanguage('json')).toBe(false)
    expect(isCustomLanguage('requirements')).toBe(true)
    expect(isBuiltinLanguage('requirements')).toBe(false)
    expect(isCustomLanguage('known-hosts')).toBe(true)
    expect(isCustomLanguage('regex-list')).toBe(true)
  })

  it('只有 JSON 与 YAML 支持 Schema 校验', () => {
    expect(supportsSchemaValidation('json')).toBe(true)
    expect(supportsSchemaValidation('yaml')).toBe(true)
    expect(supportsSchemaValidation('shell')).toBe(false)
    expect(supportsSchemaValidation('python')).toBe(false)
  })

  it('三种命令行语言都被识别为命令语言', () => {
    expect(isCommandLanguage('shell')).toBe(true)
    expect(isCommandLanguage('bat')).toBe(true)
    expect(isCommandLanguage('powershell')).toBe(true)
    expect(isCommandLanguage('json')).toBe(false)
    expect(isCommandLanguage('python')).toBe(false)
    expect(isCommandLanguage('plaintext')).toBe(false)
  })

  it('Windows 脚本语言属于内置语言', () => {
    expect(isBuiltinLanguage('bat')).toBe(true)
    expect(isBuiltinLanguage('powershell')).toBe(true)
  })
})
