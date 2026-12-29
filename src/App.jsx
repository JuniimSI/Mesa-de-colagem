import { useEffect, useMemo, useRef, useState } from 'react'
import Header from './components/Header.jsx'
import Controls from './components/Controls.jsx'
import Mesa from './components/Mesa.jsx'
import Lightbox from './components/Lightbox.jsx'
import AssinModal from './components/AssinModal.jsx'
import Seletor from './components/Seletor.jsx'
import { carregarFotos, restaurarFotos, abrirOriginal, agrupar, novoId } from './lib/image.js'
import { montar, renderFinal } from './lib/render.js'
import { escolherLayout } from './lib/layouts.js'
import { distribuir, encaixar, fotosLivres, refazer, restaurar, serializar, slotDe } from './lib/montagens.js'
import { apagarFoto, lerEstado, limparTrabalho, salvarEstado } from './lib/db.js'
import { baixar } from './lib/download.js'
import { pintar } from './lib/util.js'

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`

export default function App() {
  const [pronto, setPronto] = useState(false) // já trouxe de volta o que estava gravado?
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
  const [busy, setBusy] = useState(new Set())
  const [status, setStatus] = useState('')
  const [dropTarget, setDropTarget] = useState(null) // célula-alvo da troca em destaque
  const [analisando, setAnalisando] = useState(0)
  const [preview, setPreview] = useState(null)
  const [escolha, setEscolha] = useState(null) // { ci, si } — montagem que vai receber uma foto
  const [baixando, setBaixando] = useState('')

  const livres = useMemo(() => fotosLivres(fotos, colagens), [fotos, colagens])
  const previewOpts = useMemo(
    () => ({ melhoria, assinatura, assinAlpha, assinPos }),
    [melhoria, assinatura, assinAlpha, assinPos],
  )
  const [pw, ph] = prop.split(':').map(Number)
  const prevW = 300, prevH = Math.round(300 * ph / pw)
  const optsFinal = () => ({ W: 2160, H: Math.round(2160 * ph / pw), ...previewOpts })

  // ---------- gravação automática ----------

  // ao abrir: recupera fotos, montagens e opções da última vez
  useEffect(() => {
    let vivo = true
    ;(async () => {
      try {
        const [fs, s, assin] = await Promise.all([restaurarFotos(), lerEstado('sessao'), lerEstado('assinatura')])
        if (!vivo) return
        setFotos(fs)
        if (s) {
          setProp(s.prop)
          setEstilo(s.estilo)
          setMelhoria(s.melhoria)
          setAssinAlpha(s.assinAlpha)
          setAssinPos(s.assinPos)
          setColagens(restaurar(s.colagens, fs, s.estilo))
        }
        if (assin) usarAssin(assin.blob, assin.nome)
        if (fs.length) setStatus(`${plural(fs.length, 'foto recuperada', 'fotos recuperadas')}.`)
      } catch {
        if (vivo) setStatus('Este navegador não deixou gravar: o trabalho some ao fechar.')
      }
      if (vivo) setPronto(true)
    })()
    return () => { vivo = false }
  }, [])

  // grava logo após cada mudança e, sem esperar, quando o app sai da tela
  const gravar = useRef(null)
  useEffect(() => {
    if (!pronto) return
    const fazer = () => {
      gravar.current = null
      salvarEstado('sessao', { prop, estilo, melhoria, assinAlpha, assinPos, colagens: serializar(colagens) }).catch(() => {})
    }
    gravar.current = fazer
    const t = setTimeout(fazer, 300)
    return () => clearTimeout(t)
  }, [pronto, prop, estilo, melhoria, assinAlpha, assinPos, colagens])

  useEffect(() => {
    const agora = () => { if (document.visibilityState === 'hidden') gravar.current?.() }
    document.addEventListener('visibilitychange', agora)
    return () => document.removeEventListener('visibilitychange', agora)
  }, [])

  // ---------- fotos ----------

  // adiciona às fotos já carregadas (não substitui)
  async function onFiles(files) {
    const qtd = [...files].filter((f) => f.type.startsWith('image/')).length
    if (!qtd) return
    navigator.storage?.persist?.().catch(() => {}) // pede pro navegador não apagar sozinho
    setAnalisando(qtd)
    setStatus('Analisando…')
    const novas = await carregarFotos(files, (done, t) => setStatus(`Analisando ${done}/${t}…`))
    setAnalisando(0)
    setFotos((prev) => [...prev, ...novas])
    const falhas = qtd - novas.length
    setStatus([
      colagens.length
        ? `${plural(novas.length, 'foto nova', 'fotos novas')} fora das montagens.`
        : `${plural(fotos.length + novas.length, 'foto pronta', 'fotos prontas')} para agrupar.`,
      falhas && `${plural(falhas, 'não abriu', 'não abriram')}.`,
      novas.some((f) => f.blob) && 'Sem espaço para gravar tudo: baixe antes de fechar.',
    ].filter(Boolean).join(' '))
  }

  // tira a foto da lista e das montagens em que ela estiver
  function removerFoto(i) {
    const { id } = fotos[i]
    const resta = fotos.length - 1
    setFotos(fotos.filter((f) => f.id !== id))
    setColagens((p) => p.flatMap((c) => {
      if (!c.slots.some((s) => s?.foto.id === id)) return [c]
      const slots = c.slots.map((s) => (s?.foto.id === id ? null : s))
      return slots.some(Boolean) ? [refazer({ ...c, slots }, estilo)] : []
    }))
    apagarFoto(id).catch(() => {})
    setStatus(resta ? `${plural(resta, 'foto', 'fotos')} na mesa.` : '')
  }

  function limpar() {
    if (!window.confirm('Apagar todas as fotos e montagens deste aparelho?')) return
    setFotos([])
    setColagens([])
    setStatus('')
    limparTrabalho().catch(() => {})
  }

  // ---------- assinatura ----------

  function usarAssin(blob, nome) {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      setAssinatura(img)
      setAssinSrc((prev) => { if (prev) URL.revokeObjectURL(prev); return url })
      setAssinNome(nome + ' · largura toda')
    }
    img.onerror = () => URL.revokeObjectURL(url)
    img.src = url
  }

  async function onAssin(f) {
    if (!f) return
    const blob = new Blob([await f.arrayBuffer()], { type: f.type })
    usarAssin(blob, f.name)
    salvarEstado('assinatura', { blob, nome: f.name }).catch(() => {})
  }

  function aplicarAssin(pos, alpha) {
    setAssinModal(false)
    setAssinPos(pos)
    setAssinAlpha(alpha)
  }

  // ---------- montagens ----------

  function gerar() {
    if (fotos.length < 2) return
    if (colagens.length && !window.confirm('Refazer tudo do zero? As montagens atuais e os ajustes delas se perdem.')) return
    const novas = agrupar(fotos).map((g, i) => montar(g, i, estilo))
    setColagens(novas)
    setStatus(`${plural(novas.length, 'colagem montada', 'colagens montadas')} a partir de ${fotos.length} fotos.`)
  }

  // troca o layout de uma carta (variante seguinte), mantendo fotos e ajustes
  const reLayout = (i) =>
    setColagens((p) => p.map((c, k) => (k === i ? refazer(c, estilo, c.varia + 1) : c)))

  // põe as fotos novas nas montagens, sem mexer no que já está pronto
  function colocarLivres() {
    setColagens((p) => distribuir(p, livres, estilo))
    setStatus(`${plural(livres.length, 'foto entrou', 'fotos entraram')} nas montagens.`)
  }

  // reembaralha: inclui as fotos novas e troca o layout de todas
  const reembaralhar = () =>
    setColagens((p) => distribuir(p, fotosLivres(fotos, p), estilo).map((c) => refazer(c, estilo, c.varia + 1)))

  // commit de zoom/posição/ajustes de um slot
  const onEdit = (i, slots) =>
    setColagens((p) => p.map((c, k) => (k === i && c.slots !== slots ? { ...c, slots } : c)))

  // troca a foto entre dois slots (mesma colagem ou entre colagens).
  // O enquadramento reseta, mas os ajustes de cor viajam junto com a foto.
  function onSwap(ci, si, cj, sj) {
    if (ci === cj && si === sj) return
    setColagens((p) => {
      const next = p.map((x) => ({ ...x, slots: [...x.slots] }))
      const a = next[ci]?.slots[si], b = next[cj]?.slots[sj]
      if (!a) return p
      next[ci].slots[si] = b ? { ...slotDe(b.foto), adj: b.adj } : null
      next[cj].slots[sj] = { ...slotDe(a.foto), adj: a.adj }
      // a origem ficou sem foto (destino vazio): refaz a montagem com o total atual
      if (!b) next[ci] = refazer(next[ci], estilo)
      return next
    })
  }

  // adiciona uma montagem vazia (3 células) no fim
  function novaMontagem() {
    const layoutObj = escolherLayout(3, 0, estilo)
    setColagens((p) => [...p, { id: novoId(), lay: layoutObj.nome, layoutObj, slots: layoutObj.c.map(() => null), varia: 0 }])
  }

  const removerMontagem = (i) => setColagens((p) => p.filter((_, k) => k !== i))

  function usarFoto(foto) {
    const { ci, si } = escolha
    setEscolha(null)
    setColagens((p) => p.map((c, k) => (k === ci ? encaixar(c, foto, si, estilo) : c)))
  }

  // ---------- visualizar e baixar (tamanho final gerado só aqui) ----------

  async function verFoto(foto) {
    setPreview(await abrirOriginal(foto))
  }

  async function comOcupado(i, fn) {
    setBusy((p) => new Set(p).add(i))
    await pintar()
    try {
      await fn(await renderFinal(colagens[i], optsFinal()))
    } catch {
      setStatus(`Não deu para gerar a colagem ${i + 1}. Feche outros apps e tente de novo.`)
    }
    setBusy((p) => { const n = new Set(p); n.delete(i); return n })
  }

  const baixarUma = (i) => comOcupado(i, (cv) => baixar(cv, `colagem_${i + 1}.jpg`))

  async function baixarTudo() {
    for (let i = 0; i < colagens.length; i++) {
      if (!colagens[i].slots.some(Boolean)) continue
      setBaixando(`Baixando ${i + 1}/${colagens.length}…`)
      await baixarUma(i)
      await new Promise((r) => setTimeout(r, 400)) // downloads colados são bloqueados
    }
    setBaixando('')
  }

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
            onView={verFoto}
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
            podeGerar={fotos.length >= 2 && !analisando}
            temColagens={colagens.length > 0}
            onGerar={gerar}
            status={pronto ? status : 'Recuperando seu trabalho…'}
            pronto={pronto}
          />
        </div>
        <div className="col-mesa">
          <Mesa
            colagens={colagens}
            livres={livres}
            pronto={pronto}
            prevW={prevW}
            prevH={prevH}
            busy={busy}
            previewOpts={previewOpts}
            dropTarget={dropTarget}
            onDropTarget={setDropTarget}
            onView={(i) => comOcupado(i, setPreview)}
            onRelayout={reLayout}
            onEdit={onEdit}
            onSwap={onSwap}
            onEscolher={(ci, si) => setEscolha({ ci, si })}
            onDistribuir={colocarLivres}
            onNova={novaMontagem}
            onRemover={removerMontagem}
            onBaixar={baixarUma}
          />
        </div>
      </main>

      {pronto && !colagens.length && (
        <div className="barra-gerar">
          <button className="btn btn-p btn-bloco" disabled={fotos.length < 2 || analisando > 0} onClick={gerar}>
            Montar colagens
          </button>
        </div>
      )}

      {colagens.length > 0 && (
        <div className="barra-acao">
          <div className="barra-inner">
            <span className="resumo">
              <b>{colagens.length}</b> colagens · <b>{fotos.length}</b> fotos
            </span>
            {assinatura && <button className="btn btn-s btn-mini" onClick={() => setAssinModal(true)}>✍ Assinatura</button>}
            <button className="btn btn-s btn-mini" onClick={novaMontagem}>＋ Montagem</button>
            <button className="btn btn-s btn-mini" onClick={reembaralhar}>↻ Reembaralhar</button>
            <button className="btn btn-p btn-mini baixar-todas" onClick={baixarTudo} disabled={!!baixando}>{baixando || '⬇ Baixar todas'}</button>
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
      {escolha && (
        <Seletor
          fotos={fotos}
          livres={livres}
          analisando={analisando}
          onEscolher={usarFoto}
          onFiles={onFiles}
          onClose={() => setEscolha(null)}
        />
      )}
      <Lightbox src={preview} onClose={() => setPreview(null)} />
    </>
  )
}
