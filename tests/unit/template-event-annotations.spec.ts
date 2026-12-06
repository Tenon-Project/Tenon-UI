import { describe, expect, test } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

function walkVueFiles(dir: string, out: string[] = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) {
      walkVueFiles(full, out)
    } else if (stat.isFile() && full.endsWith('.vue')) {
      out.push(full)
    }
  }
  return out
}

function extractTemplate(content: string) {
  const match = content.match(/<template[\s\S]*?<\/template>/i)
  return match?.[0] ?? ''
}

describe('template event handlers', () => {
  test('do not contain TypeScript annotations or assertions', () => {
    const bad: string[] = []
    const roots = [join(process.cwd(), 'src')]
    const pattern = /@[A-Za-z0-9:-]+\s*=\s*["'][^"']*(?::\s*(?:any|unknown|number|string|boolean|void|never|object|Record|Array|Map|Set|Promise|Event|MouseEvent|KeyboardEvent|PointerEvent|InputEvent|SubmitEvent|DragEvent|CustomEvent)\b|\sas\s+)[^"']*["']/i

    for (const root of roots) {
      for (const file of walkVueFiles(root)) {
        const template = extractTemplate(readFileSync(file, 'utf8'))
        if (!template) continue
        if (pattern.test(template)) {
          bad.push(file)
        }
      }
    }

    expect(bad).toEqual([])
  })
})
