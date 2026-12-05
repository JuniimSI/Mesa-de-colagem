import { useState } from 'react'
import Header from './components/Header.jsx'
import Controls from './components/Controls.jsx'
import Mesa from './components/Mesa.jsx'
import Lightbox from './components/Lightbox.jsx'
import AssinModal from './components/AssinModal.jsx'
import { carregarFotos, agrupar } from './lib/image.js'
import { montar, renderColagem } from './lib/render.js'
import { escolherLayout } from './lib/layouts.js'
import { baixar } from './lib/download.js'
import { pintar } from './lib/util.js'

export default function App() {
  const [fotos, setFotos] = useState([])
  const [assinatura, setAssinatura] = useState(null)
  const [assinSrc, setAssinSrc] = useState(null)
  const [assinNome, setAssinNome] = useState('nenhuma · ocupará a largura toda')
  const [assinAlpha, setAssinAlpha] = useState(1)
  const [assinPos, setAssinPos] = useState({ cx: 0.5, by: 1, w: 1 })
  const [assinModal, setAssinModal] = useState(false)
  const [prop, setProp] = useState('4:5')
  const [estilo, setEstilo] = useState('misto')
  const [melhoria, setMelhoria] = useState(true)
  const [colagens, setColagens] = useState([])
  const [pending, setPending] = useState(0)
  const [busy, setBusy] = useState(new Set())
  const [status, setStatus] = useState('')
  const [dropTarget, setDropTarget] = useState(null) // célula-alvo da troca em destaque
  const [gerando, setGerando] = useState(false)
  const [rodape, setRodape] = useState(false)
  const [analisando, setAnalisando] = useState(0)
  const [preview, setPreview] = useState(null)

  // dimensões derivadas da proporção escolhida
  const dims = () => {
    const [pw, ph] = prop.split(':').map(Number)
    return { W: 2160, H: Math.round(2160 * ph / pw), prevW: 300, prevH: Math.round(300 * ph / pw) }
  }
  const opts = () => {
    const { W, H } = dims()
    return { W, H, estilo, melhoria, assinatura, assinAlpha, assinPos }
  }

  // adiciona às fotos já carregadas (não substitui)
  async function onFiles(files) {
    const qtd = [...files].filter((f) => f.type.startsWith('image/')).length
    setAnalisando(qtd)
    setStatus('Analisando…')
    const novas = await carregarFotos(files, (done, t) => setStatus(`Analisando ${done}/${t}…`))
    setAnalisando(0)
    const total = fotos.length + novas.length
    setFotos((prev) => [...prev, ...novas])
    setStatus(`${total} fotos prontas para agrupar.`)
  }

  function removerFoto(i) {
    const next = fotos.filter((_, k) => k !== i)
    try { fotos[i]?.bmp?.close?.() } catch { /* noop */ }
    setFotos(next)
    setStatus(next.length ? `${next.length} fotos prontas para agrupar.` : '')
  }

  function limpar() {
    fotos.forEach((f) => { try { f.bmp?.close?.() } catch { /* noop */ } })
    setFotos([])
    setColagens([])
    setPending(0)
    setRodape(false)
    setStatus('')
  }

  function onAssin(f) {
    if (!f) return
    const url = URL.createObjectURL(f)
    const img = new Image()
    img.onload = () => {
      setAssinatura(img)
      setAssinSrc((prev) => { if (prev) URL.revokeObjectURL(prev); return url })
      setAssinNome(f.name + ' · largura toda')
    }
    img.onerror = () => URL.revokeObjectURL(url)
    img.src = url
  }

  async function gerar() {
    if (fotos.length < 2) return
    setGerando(true)
    setStatus('Montando…')
    const o = opts()
    const grupos = agrupar(fotos)
    setColagens([])
    setPending(grupos.length)
    setRodape(false)
    await pintar() // deixa o skeleton aparecer de verdade
    const novas = []
    for (let i = 0; i < grupos.length; i++) {
      await pintar() // garante o frame antes do trabalho pesado
      const m = montar(grupos[i], i, o)
      novas.push({ ...m, grupo: grupos[i] })
      setColagens([...novas])
    }
    setPending(0)
    setRodape(true)
    setGerando(false)
    setStatus(`${grupos.length} colagens montadas a partir de ${fotos.length} fotos.`)
  }

  // refaz a montagem com a quantidade atual de fotos: compacta (sem buracos)
  // e escolhe um layout para esse total. Montagem vazia fica como está.
  function refazer(c, o, varia = c.varia) {
    const fotos = c.slots.filter(Boolean)
    if (!fotos.length) return c
    const layoutObj = escolherLayout(fotos.length, varia, o.estilo)
    const slots = layoutObj.c.map((_, i) => (fotos[i] ? { ...fotos[i] } : null))
    return { ...c, layoutObj, lay: layoutObj.nome, slots, varia }
  }

  // troca o layout de uma carta (variante seguinte). Mantém as fotos/ajustes
  // de cada slot (por índice) e só remonta a geometria das células.
  async function reLayout(i) {
    setBusy((p) => new Set(p).add(i))
    await pintar()
    const o = opts()
    const c = colagens[i]
    const nova = refazer(c, o, c.varia + 1)
    const cv = renderColagem(nova.slots, nova.layoutObj, o)
    setColagens((p) => p.map((x, k) => (k === i ? { ...nova, cv } : x)))
    setBusy((p) => {
      const n = new Set(p)
      n.delete(i)
      return n
    })
  }

  // reembaralha: spinner em todas as cartas, depois troca o layout de cada uma
  async function reembaralhar() {
    if (!colagens.length) return
    setBusy(new Set(colagens.map((_, i) => i)))
    await pintar()
    const o = opts()
    const novas = colagens.map((c) => {
      const nova = refazer(c, o, c.varia + 1)
      return { ...nova, cv: renderColagem(nova.slots, nova.layoutObj, o) }
    })
    setColagens(novas)
    setBusy(new Set())
  }

  // commit de zoom/posição de um slot: spinner + re-renderiza a colagem em full-res
  async function onEdit(i, slots) {
    setBusy((p) => new Set(p).add(i))
    await pintar()
    const o = opts()
    setColagens((p) =>
      p.map((x, k) => (k === i ? { ...x, slots, cv: renderColagem(slots, x.layoutObj, o) } : x))
    )
    setBusy((p) => { const n = new Set(p); n.delete(i); return n })
  }

  // troca a foto entre dois slots (mesma colagem ou entre colagens).
  // Mostra skeleton nas duas montagens, reseta o enquadramento e re-renderiza.
  async function onSwap(ci, si, cj, sj) {
    if (ci === cj && si === sj) return
    setBusy((p) => new Set(p).add(ci).add(cj))
    await pintar()
    const o = opts()
    setColagens((p) => {
      const next = p.map((x) => ({ ...x, slots: [...x.slots] }))
      const a = next[ci]?.slots[si], b = next[cj]?.slots[sj]
      if (!a) return p
      // enquadramento reseta, mas os ajustes de cor viajam junto com a foto
      next[ci].slots[si] = b ? { foto: b.foto, zoom: 1, ox: 0.5, oy: 0.3, adj: b.adj } : null
      next[cj].slots[sj] = { foto: a.foto, zoom: 1, ox: 0.5, oy: 0.3, adj: a.adj }
      // a origem ficou sem foto (destino vazio): refaz a montagem com o total atual
      if (!b) next[ci] = refazer(next[ci], o)
      next[ci].cv = renderColagem(next[ci].slots, next[ci].layoutObj, o)
      if (cj !== ci) next[cj].cv = renderColagem(next[cj].slots, next[cj].layoutObj, o)
      return next
    })
    setBusy((p) => { const n = new Set(p); n.delete(ci); n.delete(cj); return n })
  }

  // adiciona uma montagem vazia (3 células) no fim; as fotos entram arrastando de outras
  function novaMontagem() {
    const o = opts()
    const layoutObj = escolherLayout(3, 0, o.estilo)
    const slots = layoutObj.c.map(() => null)
    const cv = renderColagem(slots, layoutObj, o)
    setColagens((p) => [...p, { cv, lay: layoutObj.nome, layoutObj, slots, varia: 0, grupo: [] }])
    setRodape(true)
  }

  function removerMontagem(i) {
    setColagens((p) => p.filter((_, k) => k !== i))
    setBusy(new Set())
  }

  // aplica posição/tamanho/opacidade da assinatura; re-renderiza as colagens já montadas
  async function aplicarAssin(pos, alpha) {
    setAssinModal(false)
    setAssinPos(pos)
    setAssinAlpha(alpha)
    if (!colagens.length) return
    setBusy(new Set(colagens.map((_, i) => i)))
    await pintar()
    const o = { ...opts(), assinPos: pos, assinAlpha: alpha }
    setColagens((p) => p.map((c) => ({ ...c, cv: renderColagem(c.slots, c.layoutObj, o) })))
    setBusy(new Set())
  }

  function baixarTudo() {
    colagens.forEach((c, i) => setTimeout(() => baixar(c.cv, `colagem_${i + 1}.jpg`), i * 400))
  }

  const { prevW, prevH } = dims()

  return (
    <>
      <div className="bg-fx" aria-hidden="true" />
      <Header />
      <main className="layout">
        <div className="col-controles">
          <Controls
            fotos={fotos}
            onFiles={onFiles}
            onRemove={removerFoto}
            onClear={limpar}
            onAssin={onAssin}
            onView={setPreview}
            analisando={analisando}
            assinNome={assinNome}
            assinSrc={assinSrc}
            temAssin={!!assinatura}
            assinAlpha={assinAlpha}
            setAssinAlpha={setAssinAlpha}
            onAssinModal={() => setAssinModal(true)}
            prop={prop}
            setProp={setProp}
            estilo={estilo}
            setEstilo={setEstilo}
            melhoria={melhoria}
            setMelhoria={setMelhoria}
            podeGerar={fotos.length >= 2}
            gerando={gerando}
            onGerar={gerar}
            status={status}
          />
        </div>
        <div className="col-mesa">
          <Mesa
            colagens={colagens}
            pending={pending}
            prevW={prevW}
            prevH={prevH}
            busy={busy}
            previewOpts={{ melhoria, assinatura, assinAlpha, assinPos }}
            dropTarget={dropTarget}
            onDropTarget={setDropTarget}
            onView={setPreview}
            onRelayout={reLayout}
            onEdit={onEdit}
            onSwap={onSwap}
            onNova={novaMontagem}
            onRemover={removerMontagem}
            onBaixar={(i) => baixar(colagens[i].cv, `colagem_${i + 1}.jpg`)}
          />
        </div>
      </main>

      {!rodape && (
        <div className="barra-gerar">
          <button className="btn btn-p btn-bloco" disabled={fotos.length < 2 || gerando} onClick={gerar}>
            {gerando ? (<><span className="btn-spin" /> Montando…</>) : 'Montar colagens'}
          </button>
        </div>
      )}

      {rodape && colagens.length > 0 && (
        <div className="barra-acao">
          <div className="barra-inner">
            <span className="resumo">
              <b>{colagens.length}</b> colagens · <b>{fotos.length}</b> fotos
            </span>
            {assinatura && <button className="btn btn-s btn-mini" onClick={() => setAssinModal(true)}>✍ Assinatura</button>}
            <button className="btn btn-s btn-mini" onClick={novaMontagem}>＋ Montagem</button>
            <button className="btn btn-s btn-mini" onClick={reembaralhar}>↻ Reembaralhar</button>
            <button className="btn btn-p btn-mini" onClick={baixarTudo}>⬇ Baixar todas</button>
          </div>
        </div>
      )}

      {assinModal && assinatura && (
        <AssinModal
          assinatura={assinatura}
          pos={assinPos}
          alpha={assinAlpha}
          prop={prop}
          molde={colagens[0] || null}
          onApply={aplicarAssin}
          onClose={() => setAssinModal(false)}
        />
      )}
      <Lightbox src={preview} onClose={() => setPreview(null)} />
    </>
  )
}
