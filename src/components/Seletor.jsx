import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Thumb } from './Thumbs.jsx'

// Escolhe qual foto entra numa montagem. As que ainda não foram usadas vêm primeiro.
export default function Seletor({ fotos, livres, analisando, onEscolher, onFiles, onClose }) {
  const ids = new Set(livres.map((f) => f.id))
  const usadas = fotos.filter((f) => !ids.has(f.id))

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const grade = (lista) => (
    <div className="seletor-grade">
      {lista.map((f) => (
        <button key={f.id} type="button" onClick={() => onEscolher(f)} aria-label="Usar esta foto"><Thumb foto={f} /></button>
      ))}
    </div>
  )

  return createPortal(
    <div className="seletor-bk" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="seletor" role="dialog" aria-modal="true" aria-label="Escolher foto">
        <div className="editor-cab">
          <b>Escolher foto</b>
          <button className="btn btn-s btn-mini" onClick={onClose}>Cancelar</button>
        </div>
        <div className="seletor-lista">
          <label className="btn btn-s btn-bloco">
            {analisando > 0 ? <><span className="btn-spin" /> Carregando…</> : '＋ Fotos do aparelho'}
            <input
              type="file" accept="image/*" multiple hidden disabled={analisando > 0}
              onChange={(e) => { const fs = [...e.target.files]; e.target.value = ''; onFiles(fs) }}
            />
          </label>
          {livres.length > 0 && <><span className="rotulo">Fora das montagens</span>{grade(livres)}</>}
          {usadas.length > 0 && <><span className="rotulo">Já usadas</span>{grade(usadas)}</>}
        </div>
      </div>
    </div>,
    document.body
  )
}
