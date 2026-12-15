import { useRef, useState } from 'react'

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').trim().replace(/\/+$/, '')
const ORIGIN = API_BASE.replace(/\/api$/, '')

const W = 1080
const H = 1920
const FOOTER = 220
const PANEL_H = (H - FOOTER) / 2

function buildShareUrl(projectId) {
  return `${ORIGIN}/share/project/${projectId}`
}

function resolveImageUrl(imageUrl) {
  if (!imageUrl) return ''
  if (/^https?:\/\//i.test(imageUrl)) return imageUrl.replace(/^http:\/\//i, 'https://')
  return `${ORIGIN}/${String(imageUrl).replace(/^\//, '')}`
}

// fetch -> blob -> bitmap keeps the canvas untainted (needs CORS on the image host)
async function loadBitmap(imageUrl) {
  const res = await fetch(resolveImageUrl(imageUrl), { mode: 'cors' })
  if (!res.ok) throw new Error(`Image fetch failed: ${res.status}`)
  return createImageBitmap(await res.blob())
}

function drawCover(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height)
  const dw = img.width * scale
  const dh = img.height * scale
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
  ctx.restore()
}

function drawLabel(ctx, text, x, y) {
  ctx.font = '600 38px system-ui, sans-serif'
  const padX = 28
  const w = ctx.measureText(text).width + padX * 2
  const h = 70
  ctx.fillStyle = 'rgba(0,0,0,0.65)'
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, 12)
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x + padX, y + h / 2 + 2)
}

function truncate(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text
  let t = text
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1)
  return `${t}…`
}

function canvasToFile(canvas, name) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(new File([blob], `${name}.jpg`, { type: 'image/jpeg' })) : reject(new Error('toBlob failed'))),
      'image/jpeg',
      0.9,
    )
  })
}

async function buildShareFile({ beforeImage, afterImage, title }) {
  const safeName = (title || 'paintbyte-project').replace(/[^\w-]+/g, '-').toLowerCase()

  // No before photo: share the after photo as-is
  if (!beforeImage && afterImage) {
    const res = await fetch(resolveImageUrl(afterImage), { mode: 'cors' })
    if (!res.ok) throw new Error(`Image fetch failed: ${res.status}`)
    const blob = await res.blob()
    const ext = (blob.type.split('/')[1] || 'jpeg').replace('jpeg', 'jpg')
    return new File([blob], `${safeName}.${ext}`, { type: blob.type || 'image/jpeg' })
  }

  const [before, after] = await Promise.all([loadBitmap(beforeImage), loadBitmap(afterImage)])

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')

  ctx.fillStyle = '#111'
  ctx.fillRect(0, 0, W, H)

  drawCover(ctx, before, 0, 0, W, PANEL_H)
  drawCover(ctx, after, 0, PANEL_H, W, PANEL_H)

  // Thin divider between panels
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, PANEL_H - 3, W, 6)

  drawLabel(ctx, 'BEFORE', 40, 40)
  drawLabel(ctx, 'AFTER', 40, PANEL_H + 40)

  // Footer band
  const fy = H - FOOTER
  ctx.fillStyle = '#111'
  ctx.fillRect(0, fy, W, FOOTER)
  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'alphabetic'
  ctx.font = '700 56px system-ui, sans-serif'
  ctx.fillText(truncate(ctx, title || 'Paintbyte Project', W - 80), 40, fy + 100)
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.font = '500 40px system-ui, sans-serif'
  ctx.fillText('Paintbyte · paintbyte.com.ng', 40, fy + 165)

  before.close?.()
  after.close?.()

  return canvasToFile(canvas, `${safeName}-before-after`)
}

/**
 * variant="icon"  — small circular icon button, for overlaying on a card image
 * variant="label" — full button with text, for the project detail page
 *
 * beforeImage / afterImage — project photos; combined into one before/after image
 * title                    — used in the image footer and caption
 */
export default function ShareButton({ projectId, beforeImage, afterImage, title, variant = 'icon' }) {
  const [copied, setCopied] = useState(false)
  const filePromise = useRef(null)

  const sourceImage = afterImage || beforeImage

  // Build the image early (hover / touch) so the share sheet opens fast
  const prefetch = () => {
    if (!sourceImage || filePromise.current) return
    filePromise.current = buildShareFile({
      beforeImage: afterImage ? beforeImage : '',
      afterImage: sourceImage,
      title,
    }).catch((err) => {
      console.error('Could not build share image:', err)
      return null
    })
  }

  const handleShare = async (e) => {
    e.preventDefault()
    e.stopPropagation()

    const shareUrl = buildShareUrl(projectId)
    const caption = `${title ? `${title} — ` : ''}Paintbyte\n${shareUrl}`

    if (navigator.share) {
      try {
        prefetch()
        const file = sourceImage ? await filePromise.current : null

        if (file && navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], text: caption })
          return
        }

        await navigator.share({ url: shareUrl, title: title || 'Paintbyte project' })
        return
      } catch (err) {
        if (err?.name === 'AbortError') return
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error('Could not copy share link:', err)
    }
  }

  const handlers = {
    onClick: handleShare,
    onPointerEnter: prefetch,
    onTouchStart: prefetch,
    onFocus: prefetch,
  }

  if (variant === 'label') {
    return (
      <button type="button" {...handlers} className="btn-secondary">
        {copied ? 'Link copied' : 'Share project'}
      </button>
    )
  }

  return (
    <button
      type="button"
      {...handlers}
      aria-label="Share this project"
      className="relative z-20 flex h-9 w-9 items-center justify-center rounded-full bg-ink/80 text-canvas backdrop-blur-sm transition-colors hover:bg-brand"
    >
      {copied ? (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      ) : (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <line x1="8.6" y1="10.5" x2="15.4" y2="6.5" />
          <line x1="8.6" y1="13.5" x2="15.4" y2="17.5" />
        </svg>
      )}
    </button>
  )
}