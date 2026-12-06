#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const root = process.cwd()
const candidates = [
  path.join(root, 'src/components/nodeControl'),
  path.join(root, 'src/layouts/Node'),
  path.join(root, 'src/modules/nodes/node-control'),
]
const reportOnly = process.argv.includes('--report-only')
const findings = []

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files
  for (const item of fs.readdirSync(dir)) {
    const full = path.join(dir, item)
    const stat = fs.statSync(full)
    if (stat.isDirectory()) walk(full, files)
    else if (/\.(vue|ts|js)$/.test(item)) files.push(full)
  }
  return files
}

for (const file of candidates.flatMap(dir => walk(dir))) {
  const rel = path.relative(root, file)
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/)
  lines.forEach((line, index) => {
    if (/\bprops\.ws\b|:ws=|\bws\.send\(|addEventListener\(['"]message|new WebSocket\(/.test(line)) {
      findings.push({ check: 'node-control-boundaries', path: rel, line: index + 1, code: 'RAW_WS_COUPLING', message: line.trim() })
    }
  })
}

console.log(JSON.stringify(findings, null, 2))
process.exit(reportOnly || findings.length === 0 ? 0 : 1)
