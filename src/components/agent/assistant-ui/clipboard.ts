/** 读取粘贴事件已提供的文件，不请求剪贴板权限，也不重复添加 files/items。 */
export function clipboardFiles(data: DataTransfer | null): File[] {
  if (!data) return []
  const files = Array.from(data.files || [])
  if (files.length) return files
  return Array.from(data.items || []).flatMap((item) => {
    const file = item.kind === 'file' ? item.getAsFile() : null
    return file ? [file] : []
  })
}
