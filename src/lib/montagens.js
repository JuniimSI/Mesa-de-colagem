// Operações sobre as montagens: refazer layout, encaixar fotos novas, gravar e restaurar.
import { agrupar, dist } from './image.js'
import { LAY, escolherLayout } from './layouts.js'
import { montar } from './render.js'

export const MAX_FOTOS = 4
export const slotDe = (foto) => ({ foto, zoom: 1, ox: 0.5, oy: 0.3 })
export const cheias = (c) => c.slots.filter(Boolean)

// fotos que ainda não estão em nenhuma montagem
export function fotosLivres(fotos, colagens) {
  const usadas = new Set(colagens.flatMap((c) => cheias(c).map((s) => s.foto.id)))
  return fotos.filter((f) => !usadas.has(f.id))
}

// refaz a montagem com a quantidade atual de fotos: compacta (sem buracos)
// e escolhe um layout para esse total. Montagem vazia fica como está.
export function refazer(c, estilo, varia = c.varia) {
  const cheios = cheias(c)
  if (!cheios.length) return c
  const layoutObj = escolherLayout(cheios.length, varia, estilo)
  return { ...c, layoutObj, lay: layoutObj.nome, slots: layoutObj.c.map((_, i) => cheios[i] || null), varia }
}

// põe a foto na célula indicada (troca a que estiver lá) ou, sem célula,
// na primeira vazia; se não houver vazia, a montagem ganha mais uma célula.
export function encaixar(c, foto, si, estilo) {
  const alvo = si ?? c.slots.findIndex((s) => !s)
  if (alvo >= 0) return { ...c, slots: c.slots.map((s, k) => (k === alvo ? slotDe(foto) : s)) }
  if (cheias(c).length >= MAX_FOTOS) return c
  return refazer({ ...c, slots: [...c.slots, slotDe(foto)] }, estilo)
}

// encaixa as fotos livres: primeiro nas células vazias, o resto em montagens novas.
// Uma foto que sobra sozinha entra na montagem mais parecida que tiver lugar.
export function distribuir(colagens, livres, estilo) {
  const resto = [...livres]
  const out = colagens.map((c) =>
    c.slots.every(Boolean) ? c : { ...c, slots: c.slots.map((s) => s || (resto.length ? slotDe(resto.shift()) : null)) })
  if (resto.length === 1) {
    const f = resto[0]
    const perto = (c) => Math.min(...cheias(c).map((s) => dist(s.foto, f)))
    const cabe = out.filter((c) => cheias(c).length < MAX_FOTOS).sort((a, b) => perto(a) - perto(b))[0]
    if (cabe) return out.map((c) => (c === cabe ? encaixar(c, f, null, estilo) : c))
  }
  if (resto.length) agrupar(resto).forEach((g) => out.push(montar(g, out.length, estilo)))
  return out
}

// formato gravado: só ids e números, nada de imagem
export const serializar = (colagens) =>
  colagens.map((c) => ({
    id: c.id, lay: c.lay, varia: c.varia,
    slots: c.slots.map((s) => s && { ...s, foto: s.foto.id }),
  }))

export function restaurar(salvas, fotos, estilo) {
  const porId = new Map(fotos.map((f) => [f.id, f]))
  return (salvas || []).map((c) => {
    const layoutObj = LAY[c.slots.length]?.find((l) => l.nome === c.lay)
    const slots = c.slots.map((s) => {
      const foto = s && porId.get(s.foto)
      return foto ? { ...s, foto } : null
    })
    return layoutObj ? { ...c, layoutObj, slots } : refazer({ ...c, slots }, estilo)
  }).filter((c) => c.layoutObj)
}
