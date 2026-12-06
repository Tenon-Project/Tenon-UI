#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const root = process.cwd()
const tests = []
function walk(dir) {
  if (!fs.existsSync(dir)) return
  for (const item of fs.readdirSync(dir)) {
    if (item === 'node_modules' || item === 'dist') continue
    const full = path.join(dir, item)
    const stat = fs.statSync(full)
    if (stat.isDirectory()) walk(full)
    else if (/\.(test|spec)\.(ts|js|mjs)$/.test(item)) tests.push(path.relative(root, full))
  }
}
walk(path.join(root, 'src'))
walk(path.join(root, 'tests'))
console.log(JSON.stringify({ tests, mode: 'report-only until module gates complete' }, null, 2))

