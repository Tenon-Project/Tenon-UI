#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const root = process.cwd()
const src = path.join(root, 'src')
const reportOnly = process.argv.includes('--report-only')

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files
  for (const item of fs.readdirSync(dir)) {
    if (item === 'node_modules' || item === 'dist' || item === '.git') continue
    const full = path.join(dir, item)
    const stat = fs.statSync(full)
    if (stat.isDirectory()) walk(full, files)
    else if (/\.(vue|ts|js|mjs)$/.test(item)) files.push(full)
  }
  return files
}

const findings = []
if (!fs.existsSync(path.join(src, 'app'))) {
  findings.push({
    check: 'frontend-boundaries',
    path: 'src/app',
    line: 0,
    code: 'MISSING_APP_LAYER',
    message: 'src/app must contain the router, guards, and module-registry entrypoints',
  })
}
if (fs.existsSync(path.join(src, 'scripts', 'apis'))) {
  findings.push({
    check: 'frontend-boundaries',
    path: 'src/scripts/apis',
    line: 0,
    code: 'LEGACY_API_DIRECTORY',
    message: 'legacy API modules must live under src/shared/api',
  })
}
for (const file of walk(src)) {
  const rel = path.relative(root, file)
  const text = fs.readFileSync(file, 'utf8')
  const isSharedApi = rel.includes('src/shared/api/')
  const isRealtime = rel.includes('src/shared/realtime/')
  const isLegacyApiModule = rel.includes('src/scripts/apis/')
  const isViteConfig = rel.endsWith('vite.config.js')
  const lines = text.split(/\r?\n/)
  lines.forEach((line, index) => {
    const lineNo = index + 1
    if (!isLegacyApiModule && /from\s+['"]@\/scripts\/apis(?:\/[^'"]*)?['"]|import\(['"]@\/scripts\/apis(?:\/[^'"]*)?['"]\)/.test(line)) {
      findings.push({ check: 'frontend-boundaries', path: rel, line: lineNo, code: 'LEGACY_API_IMPORT', message: line.trim() })
    }
    if (!isSharedApi && /\bfrom ['"]axios['"]|require\(['"]axios['"]\)/.test(line)) {
      findings.push({ check: 'frontend-boundaries', path: rel, line: lineNo, code: 'AXIOS_IMPORT', message: line.trim() })
    }
    if (!isSharedApi && !isViteConfig && /['"`]\/api\//.test(line)) {
      findings.push({ check: 'frontend-boundaries', path: rel, line: lineNo, code: 'HARDCODED_API_PATH', message: line.trim() })
    }
    if (!isRealtime && !isViteConfig && /new WebSocket\(/.test(line)) {
      findings.push({ check: 'frontend-boundaries', path: rel, line: lineNo, code: 'RAW_WEBSOCKET', message: line.trim() })
    }
    if (!isRealtime && !isViteConfig && /['"`]\/ws\//.test(line)) {
      findings.push({ check: 'frontend-boundaries', path: rel, line: lineNo, code: 'HARDCODED_WS_PATH', message: line.trim() })
    }
    if (/\$user\.check_user_permission|\(window as any\)\.\$user/.test(line)) {
      findings.push({ check: 'frontend-boundaries', path: rel, line: lineNo, code: 'GLOBAL_USER_PERMISSION', message: line.trim() })
    }
    if (isSharedApi && /vuetify|dialog|toast|notify/i.test(line)) {
      findings.push({ check: 'frontend-boundaries', path: rel, line: lineNo, code: 'API_UI_COUPLING', message: line.trim() })
    }
  })
}

console.log(JSON.stringify(findings, null, 2))
process.exit(reportOnly || findings.length === 0 ? 0 : 1)
