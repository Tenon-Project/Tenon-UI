import CryptoJS from 'crypto-js';

function sha256HexFromBuffer(buffer: ArrayBuffer): string {
  return CryptoJS.SHA256(CryptoJS.lib.WordArray.create(buffer)).toString(CryptoJS.enc.Hex)
}

async function calculateSha256(dataUrl: string): Promise<string> {
  const base64Content = dataUrl.split(',')[1];
  const bytes = Uint8Array.from(atob(base64Content), c => c.charCodeAt(0));
  return sha256HexFromBuffer(bytes.buffer)
}

async function calculateBlobSha256(blob: Blob): Promise<string> {
  return await new Promise((resolve, reject) => {
    const fileReader = new FileReader()
    fileReader.onload = () => {
      resolve(sha256HexFromBuffer(fileReader.result as ArrayBuffer))
    }
    fileReader.onerror = () => reject(fileReader.error)
    fileReader.readAsArrayBuffer(blob)
  })
}

const create_chunks = (file: File, chunk_size: number): Blob[] => {
  const numChunks = Math.ceil(file.size / chunk_size)
  return Array.from({length: numChunks}, (_, i) => file.slice(i * chunk_size, (i + 1) * chunk_size))
}

interface ChunkTask {
  chunk: Blob
  index: number
}

const calculateChunkHash = async (task: ChunkTask | Blob): Promise<{hash: string, index: number}> => {
  let chunk: Blob
  let index: number
  if (task instanceof Blob) {
    chunk = task
    index = 0
  } else {
    chunk = task.chunk
    index = task.index
  }
  return await new Promise((resolve, reject) => {
    const fileReader = new FileReader()
    fileReader.onload = () => resolve({
      hash: CryptoJS.SHA256(CryptoJS.lib.WordArray.create(fileReader.result as ArrayBuffer)).toString(CryptoJS.enc.Hex),
      index: index
    })
    fileReader.onerror = () => reject(fileReader.error)
    fileReader.readAsArrayBuffer(chunk)
  })
}

interface FileHashTask {
  index: number
  file: File
  chunk_size: number
}

const calculateFileSha256 = async (file: File, chunk_size = 4 * 1024 * 1024, progress_callback: ((progress: number) => void) | null = null): Promise<string> => {
  const chunks = create_chunks(file, chunk_size)
  const sha256 = CryptoJS.algo.SHA256.create()
  let loaded = 0

  for (const chunk of chunks) {
    const wordArray = await new Promise<CryptoJS.lib.WordArray>((resolve, reject) => {
      const fileReader = new FileReader()
      fileReader.onload = () => resolve(CryptoJS.lib.WordArray.create(fileReader.result as ArrayBuffer))
      fileReader.onerror = () => reject(fileReader.error)
      fileReader.readAsArrayBuffer(chunk)
    })
    sha256.update(wordArray)
    loaded += chunk.size
    if (progress_callback) {
      progress_callback(Math.min(loaded / file.size, 1))
    }
  }

  return sha256.finalize().toString(CryptoJS.enc.Hex)
}

const calculateFileHashes = async (task: FileHashTask) => {
  const {index, file, chunk_size} = task

  const chunks = Math.ceil(file.size / chunk_size)
  const chunkHashes: {hash: string, index: number}[] = []

  for (let i = 0; i < chunks; i++) {
    const start = i * chunk_size
    const end = Math.min(start + chunk_size, file.size)
    const chunk = file.slice(start, end)

    chunkHashes.push(await calculateChunkHash({chunk, index: i}))
  }

  const fileHash = CryptoJS.SHA256(chunkHashes.join('')).toString(CryptoJS.enc.Hex)


  return {
    index,
    fileHash,
    chunkHashes
  }
}

export default {calculateSha256, calculateBlobSha256, calculateFileHashes, calculateFileSha256, calculateChunkHash, create_chunks};
