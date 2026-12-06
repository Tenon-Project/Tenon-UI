function tarString(value: string, length: number) {
  const bytes = new TextEncoder().encode(value)
  const out = new Uint8Array(length)
  out.set(bytes.slice(0, length))
  return out
}

function tarOctal(value: number, length: number) {
  const text = value.toString(8).padStart(length - 1, '0').slice(-(length - 1)) + '\0'
  return tarString(text, length)
}

function splitTarName(name: string, pathTooLongMessage: string) {
  const normalized = name.replace(/^\/+/, '').replace(/\\/g, '/')
  if (normalized.length <= 100) return { name: normalized, prefix: '' }
  const index = normalized.lastIndexOf('/', 155)
  if (index <= 0) throw new Error(pathTooLongMessage)
  return { prefix: normalized.slice(0, index), name: normalized.slice(index + 1) }
}

function createTarHeader(name: string, size: number, pathTooLongMessage: string) {
  const header = new Uint8Array(512)
  const parts = splitTarName(name, pathTooLongMessage)
  header.set(tarString(parts.name, 100), 0)
  header.set(tarOctal(0o644, 8), 100)
  header.set(tarOctal(0, 8), 108)
  header.set(tarOctal(0, 8), 116)
  header.set(tarOctal(size, 12), 124)
  header.set(tarOctal(Math.floor(Date.now() / 1000), 12), 136)
  header.fill(0x20, 148, 156)
  header[156] = '0'.charCodeAt(0)
  header.set(tarString('ustar\0', 6), 257)
  header.set(tarString('00', 2), 263)
  if (parts.prefix) header.set(tarString(parts.prefix, 155), 345)
  let checksum = 0
  for (const byte of header) checksum += byte
  header.set(tarString(checksum.toString(8).padStart(6, '0') + '\0 ', 8), 148)
  return header
}

export async function createDirectoryTar(files: File[], pathTooLongMessage: string) {
  const chunks: BlobPart[] = []
  for (const file of files) {
    const relativePath = (file.webkitRelativePath || file.name || '').replace(/\\/g, '/')
    if (!relativePath || relativePath.split('/').includes('.git')) continue
    chunks.push(createTarHeader(relativePath, file.size, pathTooLongMessage))
    chunks.push(file)
    const padding = (512 - (file.size % 512)) % 512
    if (padding) chunks.push(new Uint8Array(padding))
  }
  chunks.push(new Uint8Array(1024))
  return new Blob(chunks, { type: 'application/x-tar' })
}
