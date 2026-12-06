import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import wabtInit from 'wabt'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '../..')
const wasmDir = path.join(repoRoot, 'plugins/training-core/frontend/wasm')
const watPath = path.join(wasmDir, 'sha256_compress.wat')
const wasmPath = path.join(wasmDir, 'sha256_compress.wasm')

const wabt = await wabtInit()
const source = fs.readFileSync(watPath, 'utf8')
const module = wabt.parseWat(watPath, source)
module.resolveNames()
module.validate()
const { buffer } = module.toBinary({
  canonicalize_lebs: true,
  write_debug_names: false,
})

fs.writeFileSync(wasmPath, Buffer.from(buffer))
console.log(`Wrote ${path.relative(repoRoot, wasmPath)} (${buffer.length} bytes)`)
