import QRCode from 'qrcode'

function showQR_Code(dom: HTMLCanvasElement, url: string): void {
  QRCode.toCanvas(dom, url, function (error: Error | null) {
    if (error) console.error(error)
  })
}

export default {
  showQR_Code
}
