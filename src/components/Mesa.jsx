import Carta from './Carta.jsx'
import { Thumb } from './Thumbs.jsx'

export default function Mesa({ colagens, livres, pronto, prevW, prevH, busy, previewOpts, dropTarget, onDropTarget, onView, onRelayout, onEdit, onSwap, onEscolher, onDistribuir, onNova, onRemover, onBaixar }) {
  if (!pronto) return null

  if (!colagens.length) {
    return (
      <div className="mesa-vazia">
        <div className="v-ico">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" width="26" height="26">
            <rect x="3" y="3" width="8" height="11" rx="1.5" />
            <rect x="13" y="3" width="8" height="6" rx="1.5" />
            <rect x="13" y="11" width="8" height="6" rx="1.5" />
            <rect x="3" y="16" width="18" height="5" rx="1.5" />
          </svg>
        </div>
        <b>Suas colagens aparecem aqui</b>
        <span>Escolha as fotos ao lado e toque em “Montar colagens”. Tudo é processado no seu aparelho.</span>
      </div>
    )
  }

  return (
    <>
    {livres.length > 0 && (
      <div className="livres">
        <div className="livres-info">
          <b>{livres.length === 1 ? '1 foto fora das montagens' : `${livres.length} fotos fora das montagens`}</b>
          <span>Toque em ＋ Foto numa montagem para escolher onde ela entra, ou:</span>
        </div>
        <div className="tiras">
          {livres.map((f) => <div className="thumb-wrap" key={f.id}><Thumb foto={f} /></div>)}
        </div>
        <button className="btn btn-p btn-mini" onClick={onDistribuir}>Colocar nas montagens</button>
      </div>
    )}
    <section id="mesa">
      {colagens.map((c, i) => (
        <Carta
          key={c.id}
          index={i}
          colagem={c}
          prevW={prevW}
          prevH={prevH}
          busy={busy.has(i)}
          previewOpts={previewOpts}
          dropTarget={dropTarget}
          onDropTarget={onDropTarget}
          onView={() => onView(i)}
          onEscolher={(si) => onEscolher(i, si)}
          onRelayout={() => onRelayout(i)}
          onEdit={onEdit}
          onSwap={onSwap}
          onRemover={() => onRemover(i)}
          onBaixar={() => onBaixar(i)}
        />
      ))}
      <button className="carta-nova" onClick={onNova} aria-label="Adicionar montagem">
        <span>＋</span>
        Nova montagem
      </button>
    </section>
    </>
  )
}
