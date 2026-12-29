// Renderização das colagens no canvas (corte, zoom/pan, vibrância, grão, assinatura).
import { escolherLayout } from './layouts.js'
import { abrirOriginal, novoId } from './image.js'

// Calcula o retângulo-fonte (na foto original) para preencher uma célula.
// zoom>=1 fecha o enquadramento; ox/oy em [0,1] posicionam a janela na folga.
// Padrão zoom=1, ox=.5, oy=.3 reproduz o corte antigo (centro-X, viés 30% do topo).
export function fonteRecorte(foto, alvo, zoom = 1, ox = 0.5, oy = 0.3) {
  const sw = foto.w, sh = foto.h, src = sw / sh
  let bw, bh // janela base (cover, zoom 1)
  if (src > alvo) { bh = sh; bw = sh * alvo } else { bw = sw; bh = sw / alvo }
  const ww = bw / zoom, hh = bh / zoom
  const slackX = sw - ww, slackY = sh - hh
  const sx = slackX * clamp01(ox), sy = slackY * clamp01(oy)
  return { sx, sy, sw: ww, sh: hh, slackX, slackY }
}
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)

// Desenha um recorte dado em pixels da foto original usando uma cópia de outro tamanho.
export function desenharFoto(ctx, img, foto, sx, sy, sw, sh, dx, dy, dw, dh) {
  const kx = img.width / foto.w, ky = img.height / foto.h
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, sx * kx, sy * ky, sw * kx, sh * ky, dx, dy, dw, dh)
}

// Ajustes por foto (todos em -100..100; textura 0..100). Ausente = sem ajuste.
export const ADJ_PADRAO = { exp: 0, bri: 0, con: 0, real: 0, som: 0, sat: 0, vib: 0, tex: 0 }

// desenha uma célula a partir do slot { foto, zoom, ox, oy, adj }
function desenharCelula(ctx, slot, cx, cy, cw, ch, melhoria, rapido, img = slot.foto.bmp) {
  const foto = slot.foto
  const adj = slot.adj || ADJ_PADRAO
  const { sx, sy, sw, sh } = fonteRecorte(foto, cw / ch, slot.zoom, slot.ox, slot.oy)
  const f = []
  if (melhoria) {
    f.push(foto.lum < 95
      ? 'brightness(1.2) contrast(1.05) saturate(1.05)'
      : 'brightness(1.1) contrast(1.03) saturate(1.04)')
  }
  if (adj.exp) f.push(`brightness(${Math.pow(2, adj.exp / 100).toFixed(3)})`)
  if (adj.bri) f.push(`brightness(${(1 + adj.bri / 200).toFixed(3)})`)
  if (adj.con) f.push(`contrast(${(1 + adj.con / 100).toFixed(3)})`)
  if (adj.sat) f.push(`saturate(${(1 + adj.sat / 100).toFixed(3)})`)
  ctx.filter = f.length ? f.join(' ') : 'none'
  desenharFoto(ctx, img, foto, sx, sy, sw, sh, cx, cy, cw, ch)
  ctx.filter = 'none'
  if (!rapido) {
    const vibBase = melhoria ? 0.4 : 0
    ajustesPixel(ctx, cx, cy, cw, ch, adj, vibBase)
    if (adj.tex) texturaCelula(ctx, cx, cy, cw, ch, adj.tex)
  }
}

// passe por pixel: vibrância (melhoria + ajuste), realces e sombras.
// vibrância satura cores fracas, preserva fortes e protege pele.
function ajustesPixel(ctx, cx, cy, cw, ch, adj, vibBase) {
  const vib = vibBase + adj.vib / 100
  const real = adj.real / 100, som = adj.som / 100
  if (!vib && !real && !som) return
  cx = Math.round(cx); cy = Math.round(cy); cw = Math.round(cw); ch = Math.round(ch)
  const im = ctx.getImageData(cx, cy, cw, ch), d = im.data
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i + 1], b = d[i + 2]
    const mean = (r + g + b) / 3
    if (som) { const w = som * Math.pow(1 - mean / 255, 2) * 70; r += w; g += w; b += w }
    if (real) { const w = real * Math.pow(mean / 255, 2) * 70; r += w; g += w; b += w }
    if (vib) {
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = (mx - mn) / (mx + 1e-6)
      const skin = r > 95 && r > g && g > b && r - b < 120
      const boost = (1 - sat) * vib * (skin ? 0.3 : 1)
      const m2 = (r + g + b) / 3
      r = m2 + (r - m2) * (1 + boost)
      g = m2 + (g - m2) * (1 + boost)
      b = m2 + (b - m2) * (1 + boost)
    }
    d[i] = r < 0 ? 0 : r > 255 ? 255 : r
    d[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g
    d[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b
  }
  ctx.putImageData(im, cx, cy)
}

// grão extra restrito à célula (ajuste "textura")
function texturaCelula(ctx, cx, cy, cw, ch, tex) {
  if (!grao) grao = fazerGrao()
  ctx.save()
  ctx.beginPath()
  ctx.rect(cx, cy, cw, ch)
  ctx.clip()
  ctx.globalAlpha = (tex / 100) * 0.28
  ctx.globalCompositeOperation = 'overlay'
  for (let y = Math.floor(cy / 256) * 256; y < cy + ch; y += 256)
    for (let x = Math.floor(cx / 256) * 256; x < cx + cw; x += 256) ctx.drawImage(grao, x, y)
  ctx.restore()
}

// textura: grão fino tileado (gerado uma vez e reaproveitado)
let grao = null
function fazerGrao() {
  const g = document.createElement('canvas')
  g.width = g.height = 256
  const x = g.getContext('2d')
  const id = x.createImageData(256, 256)
  for (let i = 0; i < id.data.length; i += 4) {
    const v = 128 + (Math.random() - 0.5) * 70
    id.data[i] = id.data[i + 1] = id.data[i + 2] = v
    id.data[i + 3] = 255
  }
  x.putImageData(id, 0, 0)
  return g
}

// Preview de um único slot (foto + enquadramento + ajustes) num canvas w×h.
export function renderFotoAjustada(slot, w, h, melhoria = false) {
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  const ctx = cv.getContext('2d', { willReadFrequently: true })
  desenharCelula(ctx, slot, 0, 0, w, h, melhoria, false)
  return cv
}

// Cria os slots de um grupo para um layout (verticais primeiro, transformes padrão).
export function montarSlots(grupo, layoutObj) {
  const fs = [...grupo].sort((a, b) => (b.vert ? 1 : 0) - (a.vert ? 1 : 0))
  return layoutObj.c.map((_, i) => (fs[i] ? { foto: fs[i], zoom: 1, ox: 0.5, oy: 0.3 } : null))
}

// Renderiza um canvas (W×H) a partir de slots + layout. rapido pula vibrância/grão.
export function renderColagem(slots, layoutObj, { W, H, melhoria, assinatura, assinAlpha = 1, assinPos, rapido = false, imagens }) {
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const ctx = cv.getContext('2d', { willReadFrequently: true })
  ctx.fillStyle = '#16161a' // fundo visível nas células vazias
  ctx.fillRect(0, 0, W, H)
  layoutObj.c.forEach((c, i) => {
    const s = slots[i]
    if (s && s.foto) desenharCelula(ctx, s, c[0] * W, c[1] * H, c[2] * W, c[3] * H, melhoria, rapido, imagens?.[i] || s.foto.bmp)
  })
  if (melhoria && !rapido) {
    if (!grao) grao = fazerGrao()
    ctx.globalAlpha = 0.06
    ctx.globalCompositeOperation = 'overlay'
    for (let y = 0; y < H; y += 256) for (let x = 0; x < W; x += 256) ctx.drawImage(grao, x, y)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }
  if (assinatura && assinAlpha > 0) {
    // assinPos: cx = centro (fração de W), by = borda inferior (fração de H), w = largura (fração de W)
    const { cx = 0.5, by = 1, w = 1 } = assinPos || {}
    const aw = W * w, ah = aw * assinatura.naturalHeight / assinatura.naturalWidth
    ctx.globalAlpha = assinAlpha
    ctx.shadowColor = 'rgba(0,0,0,.45)'
    ctx.shadowBlur = 18
    ctx.drawImage(assinatura, cx * W - aw / 2, by * H - ah, aw, ah)
    ctx.shadowBlur = 0
    ctx.globalAlpha = 1
  }
  return cv
}

// Colagem em tamanho final: abre as imagens grandes só durante o desenho.
export async function renderFinal(colagem, opts) {
  const imagens = await Promise.all(colagem.slots.map((s) => (s ? abrirOriginal(s.foto) : null)))
  try {
    return renderColagem(colagem.slots, colagem.layoutObj, { ...opts, imagens })
  } finally {
    imagens.forEach((im, i) => { if (im && im !== colagem.slots[i].foto.bmp) im.close?.() })
  }
}

// Monta uma colagem do zero (a tela desenha a prévia a partir dos slots).
export function montar(grupo, idxLayout, estilo) {
  const layoutObj = escolherLayout(grupo.length, idxLayout, estilo)
  const slots = montarSlots(grupo, layoutObj)
  return { id: novoId(), lay: layoutObj.nome, layoutObj, slots, varia: idxLayout }
}
