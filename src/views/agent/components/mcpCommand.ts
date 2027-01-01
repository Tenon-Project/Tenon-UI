export function formatCommand(command: unknown): string {
  if (!Array.isArray(command)) return ''
  return command.map(String).map(arg => /[\s'"\\]/.test(arg) ? "'" + arg.replaceAll("'", "'\\''") + "'" : arg).join(' ')
}

export function parseCommand(text: string): string[] | null {
  const args: string[] = []
  let quote = ''
  let value = ''
  let started = false
  for (let index = 0; index < text.length; index++) {
    const char = text.charAt(index)
    if (!quote && /\s/.test(char)) {
      if (started) args.push(value)
      started = false
      value = ''
      continue
    }
    started = true
    if (char === quote) {
      quote = ''
    } else if (!quote && (char === "'" || char === '"')) {
      quote = char
    } else if (char === '\\' && quote !== "'" && (quote ? /["\\]/ : /[\s"'\\]/).test(text.charAt(index + 1))) {
      value += text.charAt(++index)
    } else {
      value += char
    }
  }
  if (started) args.push(value)
  return quote || !args.length || args.includes('') ? null : args
}
