/**
 * Shell 命令编辑器的补全与本地诊断。
 *
 * 补全覆盖两类内容：
 *   1. Playbook / 命令模板里的 `${param}` 占位符
 *   2. 常用的命令与片段
 *
 * 本地诊断只做括号与引号配对的明显错误提示，语义安全由后端
 * `command-legal` 接口判定。
 */
import type { EditorDiagnostic } from '../types'

/** 常用命令补全项。 */
const COMMAND_SNIPPETS: readonly { label: string; detail: string; insertText: string }[] = Object.freeze([
  { label: 'ls', detail: '列出目录内容', insertText: 'ls -al' },
  { label: 'cat', detail: '查看文件内容', insertText: 'cat ' },
  { label: 'grep', detail: '文本检索', insertText: 'grep -rn "" .' },
  { label: 'systemctl', detail: '服务管理', insertText: 'systemctl status ' },
  { label: 'journalctl', detail: '系统日志', insertText: 'journalctl -u  --no-pager -n 100' },
  { label: 'docker', detail: '容器管理', insertText: 'docker ps -a' },
  { label: 'df', detail: '磁盘占用', insertText: 'df -h' },
  { label: 'du', detail: '目录占用', insertText: 'du -sh ' },
  { label: 'ps', detail: '进程列表', insertText: 'ps aux' },
  { label: 'free', detail: '内存占用', insertText: 'free -h' },
  { label: 'uptime', detail: '系统负载', insertText: 'uptime' },
  { label: 'tar', detail: '归档', insertText: 'tar -czf  ' },
  { label: 'chmod', detail: '修改权限', insertText: 'chmod 644 ' },
  { label: 'chown', detail: '修改属主', insertText: 'chown : ' },
  { label: 'sed', detail: '流式编辑', insertText: "sed -i 's///g' " },
  { label: 'awk', detail: '文本处理', insertText: "awk '{print $1}' " },
])

/** Shell 关键字与控制结构。 */
const SHELL_KEYWORDS: readonly string[] = Object.freeze([
  'if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'do', 'done', 'case', 'esac', 'function', 'export', 'local',
])

/** 补全项的候选结构，与 Monaco 补全项字段一致。 */
export interface ShellCompletionCandidate {
  label: string
  kind: 'command' | 'keyword' | 'variable'
  detail: string
  insertText: string
}

/** CMD / 批处理常用命令与关键字。 */
const CMD_SNIPPETS: readonly { label: string; detail: string; insertText: string }[] = Object.freeze([
  { label: 'dir', detail: '列出目录内容', insertText: 'dir' },
  { label: 'cd', detail: '切换目录', insertText: 'cd /d ' },
  { label: 'type', detail: '查看文件内容', insertText: 'type ' },
  { label: 'copy', detail: '复制文件', insertText: 'copy  ' },
  { label: 'move', detail: '移动文件', insertText: 'move  ' },
  { label: 'del', detail: '删除文件', insertText: 'del ' },
  { label: 'if', detail: '条件分支', insertText: 'if exist  (\r\n  \r\n)' },
  { label: 'for', detail: '循环', insertText: 'for %%i in (*) do echo %%i' },
  { label: 'sc', detail: '服务控制', insertText: 'sc query ' },
  { label: 'net', detail: '网络与服务', insertText: 'net start ' },
  { label: 'tasklist', detail: '进程列表', insertText: 'tasklist' },
  { label: 'taskkill', detail: '结束进程', insertText: 'taskkill /PID  /F' },
  { label: 'ipconfig', detail: '网络配置', insertText: 'ipconfig /all' },
  { label: 'systeminfo', detail: '系统信息', insertText: 'systeminfo' },
])

/** CMD 关键字。 */
const CMD_KEYWORDS: readonly string[] = Object.freeze([
  'set', 'setlocal', 'endlocal', 'echo', 'call', 'goto', 'rem', 'exit', 'pause', 'start',
])

/** PowerShell 常用命令与关键字。 */
const POWERSHELL_SNIPPETS: readonly { label: string; detail: string; insertText: string }[] = Object.freeze([
  { label: 'Get-ChildItem', detail: '列出目录内容', insertText: 'Get-ChildItem -Force' },
  { label: 'Get-Content', detail: '查看文件内容', insertText: 'Get-Content ' },
  { label: 'Set-Content', detail: '写入文件', insertText: 'Set-Content -Path  -Value ' },
  { label: 'Get-Service', detail: '查询服务', insertText: 'Get-Service -Name ' },
  { label: 'Restart-Service', detail: '重启服务', insertText: 'Restart-Service -Name ' },
  { label: 'Get-Process', detail: '进程列表', insertText: 'Get-Process' },
  { label: 'Stop-Process', detail: '结束进程', insertText: 'Stop-Process -Id  -Force' },
  { label: 'Get-CimInstance', detail: '查询系统信息', insertText: 'Get-CimInstance -ClassName ' },
  { label: 'Test-Path', detail: '判断路径存在', insertText: 'Test-Path -Path ' },
  { label: 'Where-Object', detail: '筛选管道对象', insertText: 'Where-Object { $_. }' },
  { label: 'Select-Object', detail: '选择属性', insertText: 'Select-Object -Property ' },
])

/** PowerShell 关键字与常见参数。 */
const POWERSHELL_KEYWORDS: readonly string[] = Object.freeze([
  'if', 'else', 'elseif', 'foreach', 'while', 'switch', 'try', 'catch', 'finally', 'function', 'param', 'return',
  '-Path', '-Name', '-Force', '-Recurse', '-ErrorAction',
])

/**
 * 按命令语言构造补全候选。
 *
 * POSIX shell、CMD 与 PowerShell 的命令集互不通用，因此按语言返回各自
 * 的候选；`${param}` 模板占位符对三者都适用。
 *
 * @param language 命令语言（shell / bat / powershell）。
 * @param availableParams 可用的模板参数名列表。
 * @returns 补全候选项。
 */
export function buildCommandCompletions(
  language: 'shell' | 'bat' | 'powershell',
  availableParams: readonly string[] = [],
): ShellCompletionCandidate[] {
  const base = language === 'bat'
    ? { snippets: CMD_SNIPPETS, keywords: CMD_KEYWORDS }
    : language === 'powershell'
      ? { snippets: POWERSHELL_SNIPPETS, keywords: POWERSHELL_KEYWORDS }
      : { snippets: COMMAND_SNIPPETS, keywords: SHELL_KEYWORDS }

  const candidates: ShellCompletionCandidate[] = []
  for (const snippet of base.snippets) {
    candidates.push({ label: snippet.label, kind: 'command', detail: snippet.detail, insertText: snippet.insertText })
  }
  for (const keyword of base.keywords) {
    candidates.push({ label: keyword, kind: 'keyword', detail: '关键字', insertText: keyword })
  }
  for (const param of availableParams) {
    const name = String(param || '').trim()
    if (!name) continue
    candidates.push({
      label: `\${${name}}`,
      kind: 'variable',
      detail: '模板参数占位符',
      insertText: `\${${name}}`,
    })
  }
  return candidates
}

/**
 * 构造 POSIX Shell 的补全候选。
 *
 * 保留该入口以兼容既有调用点，实现委托给按语言分派的
 * {@link buildCommandCompletions}。
 *
 * @param availableParams 可用的模板参数名列表，用于 `${param}` 补全。
 * @returns 补全候选项。
 */
export function buildShellCompletions(availableParams: readonly string[] = []): ShellCompletionCandidate[] {
  return buildCommandCompletions('shell', availableParams)
}

/** 需要配对检查的括号对。 */
const BRACKET_PAIRS: readonly [string, string][] = Object.freeze([
  ['(', ')'],
  ['{', '}'],
  ['[', ']'],
])

/**
 * 检查括号与引号配对，返回明显不配对的诊断。
 *
 * 只统计不在单引号内的出现次数（单引号内不做转义解析），
 * 双引号内的括号同样忽略，避免 `echo "("` 这类正常写法被误报。
 *
 * @param value Shell 文本。
 * @returns 诊断列表。
 */
export function validateShellPairs(value: string): EditorDiagnostic[] {
  const text = String(value ?? '')
  const diagnostics: EditorDiagnostic[] = []
  const counts = new Map<string, number>()
  for (const [open, close] of BRACKET_PAIRS) {
    counts.set(open, 0)
    counts.set(close, 0)
  }

  let inSingle = false
  let inDouble = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (char === '\\') {
      index += 1
      continue
    }
    if (!inDouble && char === "'") {
      inSingle = !inSingle
      continue
    }
    if (!inSingle && char === '"') {
      inDouble = !inDouble
      continue
    }
    if (inSingle || inDouble) continue
    const current = counts.get(char)
    if (current === undefined) continue
    counts.set(char, current + 1)
  }

  for (const [open, close] of BRACKET_PAIRS) {
    const openCount = counts.get(open) ?? 0
    const closeCount = counts.get(close) ?? 0
    if (openCount !== closeCount) {
      diagnostics.push({
        startLineNumber: 1,
        startColumn: 1,
        endLineNumber: 1,
        endColumn: 1,
        message: `括号不配对：${open} 出现 ${openCount} 次，${close} 出现 ${closeCount} 次`,
        severity: 'warning',
      })
    }
  }

  if (inSingle || inDouble) {
    diagnostics.push({
      startLineNumber: 1,
      startColumn: 1,
      endLineNumber: 1,
      endColumn: 1,
      message: inSingle ? '存在未闭合的单引号' : '存在未闭合的双引号',
      severity: 'warning',
    })
  }

  return diagnostics
}
