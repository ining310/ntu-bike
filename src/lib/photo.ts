// 示意照片（SVG data URI）與使用者上傳照片的縮圖處理。

const GLYPH =
  'M-30 12 a11 11 0 1 0 0.1 0 M30 12 a11 11 0 1 0 0.1 0 M-30 12 L-12 -14 H10 L30 12 M-12 -14 L-2 12 M-16 -22 H-6 M8 -14 L4 -24 H14'

export function placeholderPhoto(seed: number, label = ''): string {
  const hue = (seed * 47) % 360
  const a = `hsl(${hue} 14% 78%)`
  const b = `hsl(${(hue + 30) % 360} 16% 62%)`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="400" height="300" fill="url(#g)"/><g transform="translate(200 140) scale(2.2)" fill="none" stroke="rgba(255,255,255,.85)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${GLYPH}"/></g><text x="200" y="262" text-anchor="middle" font-family="sans-serif" font-size="16" fill="rgba(255,255,255,.9)">${label}</text></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export function fileToDataUrl(file: File, maxSide = 900, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('無法讀取照片'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('無法讀取照片'))
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
        const ctx = canvas.getContext('2d')
        if (!ctx) return reject(new Error('無法處理照片'))
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/jpeg', quality))
      }
      img.src = reader.result as string
    }
    reader.readAsDataURL(file)
  })
}
