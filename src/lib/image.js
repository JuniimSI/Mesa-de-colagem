// Decodificação, análise e agrupamento das fotos.
import { salvarFoto, lerFotos, lerOriginal } from './db.js'

const MAX_ORIGINAL = 2600 // lado maior da imagem guardada (usada ao baixar)
const MAX_MINI = 1000     // lado maior da cópia mantida em memória (usada na tela)

export const novoId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

// desenha a imagem num canvas com no máximo `max` px no lado maior
function reduzir(img, max) {
  const w = img.width, h = img.height
  const e = Math.min(1, max / Math.max(w, h))
  const cv = document.createElement('canvas')
  cv.width = Math.max(1, Math.round(w * e))
  cv.height = Math.max(1, Math.round(h * e))
  const ctx = cv.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, cv.width, cv.height)
  return cv
}

const paraBlob = (cv, tipo, q) =>
  new Promise((ok, erro) => cv.toBlob((b) => (b ? ok(b) : erro(new Error('toBlob'))), tipo, q))

// Análise por código: luminância média, cor dominante, orientação
export function analisar(img) {
  const c = document.createElement('canvas')
  c.width = c.height = 24
  const x = c.getContext('2d')
  x.drawImage(img, 0, 0, 24, 24)
  const d = x.getImageData(0, 0, 24, 24).data
  let lum = 0, r = 0, g = 0, b = 0
  for (let i = 0; i < d.length; i += 4) {
    r += d[i]; g += d[i + 1]; b += d[i + 2]
    lum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
  }
  const n = d.length / 4
  const w = img.width || img.naturalWidth
  const h = img.height || img.naturalHeight
  return { lum: lum / n, r: r / n, g: g / n, b: b / n, vert: h > w }
}

export const dist = (a, b) =>
  Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b) + Math.abs(a.lum - b.lum) * 1.5

// rejeita se a promise não resolver no tempo dado (evita travar a fila no mobile)
function comLimite(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms)
    promise.then((v) => { clearTimeout(t); resolve(v) }, (e) => { clearTimeout(t); reject(e) })
  })
}

// fallback p/ navegadores sem createImageBitmap (ou quando ele falha).
// SEMPRE resolve: onerror + timeout evitam que a análise fique presa pra sempre.
function viaImg(f) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(f)
    const i = new Image()
    const fim = (img) => { clearTimeout(t); URL.revokeObjectURL(url); resolve(img) }
    const t = setTimeout(() => fim(null), 30000)
    i.onload = () => fim(i)
    i.onerror = () => fim(null)
    i.src = url
  })
}

async function decodificar(blob) {
  try {
    return await comLimite(createImageBitmap(blob), 30000)
  } catch {
    return viaImg(blob)
  }
}

// decodifica 1 foto e grava no aparelho; nunca trava nem lança — null se falhar.
async function processar(f, ordem) {
  try {
    const img = await decodificar(f)
    if (!img) return null
    const grande = Math.max(img.width, img.height) > MAX_ORIGINAL
    const cv = grande ? reduzir(img, MAX_ORIGINAL) : null
    const w = cv?.width || img.width, h = cv?.height || img.height
    const mini = reduzir(cv || img, MAX_MINI)
    img.close?.()
    // PNG/WEBP podem ter transparência: só foto JPEG/HEIC vira JPEG
    const tipo = /png|webp/.test(f.type) ? 'image/webp' : 'image/jpeg'
    // cópia dos bytes: o arquivo escolhido pode deixar de existir depois
    const original = cv ? await paraBlob(cv, tipo, 0.92) : new Blob([await f.arrayBuffer()], { type: f.type })
    const miniBlob = await paraBlob(mini, tipo, 0.85)
    const foto = { id: novoId(), ordem, w, h, ...analisar(mini) }
    let blob = null
    try {
      await salvarFoto({ ...foto, mini: miniBlob }, original)
    } catch {
      blob = original // sem espaço: segue só na memória
    }
    return { ...foto, blob, bmp: await createImageBitmap(mini).catch(() => mini) }
  } catch {
    return null
  }
}

// traz de volta as fotos gravadas (só as miniaturas: rápido e leve)
export async function restaurarFotos() {
  const regs = (await lerFotos()).sort((a, b) => a.ordem - b.ordem)
  const fotos = await Promise.all(regs.map(async ({ mini, ...foto }) => {
    const bmp = await decodificar(mini)
    return bmp && { ...foto, bmp }
  }))
  return fotos.filter(Boolean)
}

// imagem grande da foto, para baixar/visualizar. Quem chama fecha com close().
export async function abrirOriginal(foto) {
  const blob = foto.blob || (await lerOriginal(foto.id).catch(() => null))
  return (blob && (await decodificar(blob))) || foto.bmp
}

// Decodifica em paralelo, reduzindo p/ no máx. 2600px.
// Concorrência adaptada ao aparelho: menos decodes simultâneos no mobile
// (cada foto de 10MB ocupa centenas de MB já decodificada → OOM/trava).
// onProgress(prontas, total) é chamado a cada foto.
export async function carregarFotos(files, onProgress) {
  const lista = [...files].filter((f) => f.type.startsWith('image/'))
  const fotos = []
  let prontas = 0
  onProgress?.(0, lista.length)
  const base = Date.now()
  const fila = lista.map((f, i) => [f, base + i / 1000])
  const nucleos = navigator.hardwareConcurrency || 4
  const mem = navigator.deviceMemory || 4
  const N = Math.max(1, Math.min(nucleos, mem >= 8 ? 4 : 2))
  async function operario() {
    while (fila.length) {
      const foto = await processar(...fila.shift())
      if (foto) fotos.push(foto) // foto que falhou é pulada, não trava a fila
      onProgress?.(++prontas, lista.length)
    }
  }
  await Promise.all(Array.from({ length: N }, operario))
  return fotos.sort((a, b) => a.ordem - b.ordem)
}

// Agrupamento guloso por semelhança visual (2 a 4 fotos por colagem)
export function agrupar(fotos) {
  const resto = [...fotos]
  const grupos = []
  while (resto.length) {
    const semente = resto.shift()
    const g = [semente]
    resto.sort((a, b) => dist(a, semente) - dist(b, semente))
    while (g.length < 4 && resto.length) {
      if (resto.length && (dist(resto[0], semente) < 95 || g.length < 2)) g.push(resto.shift())
      else break
    }
    grupos.push(g)
  }
  // grupo solitário no fim? junta no anterior
  if (grupos.length > 1 && grupos.at(-1).length === 1) {
    const s = grupos.pop()[0]
    grupos.at(-1).push(s)
  }
  return grupos
}
