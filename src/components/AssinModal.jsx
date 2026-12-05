import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { renderColagem } from '../lib/render.js'
import { LAY } from '../lib/layouts.js'

const POS_PADRAO = { cx: 0.5, by: 1, w: 1 }
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

// Modal p/ posicionar, dimensionar e ajustar opacidade da assinatura.
// Antes de gerar usa um molde; depois de gerar usa a 1ª colagem como fundo.
export default function AssinModal({ assinatura, pos, alpha, prop, molde, onApply, onClose }) {
  const cvRef = useRef(null)
  const drag = useRef(null)
  const [p, setP] = useState({ ...POS_PADRAO, ...pos })
  const [a, setA] = useState(alpha)

  const [pw, ph] = prop.split(':').map(Number)
  const ar = pw / ph
  const W = ar >= 1 ? 720 : Math.round(720 * ar)
  const H = ar >= 1 ? Math.round(720 / ar) : 720
  const asp = assinatura.naturalHeight / assinatura.naturalWidth
  const ahFrac = (p.w * W * asp) / H // altura da assinatura em fração de H

  useEffect(() => {
    const cv = cvRef.current
    const ctx = cv.getContext('2d')
    const layoutObj = molde?.layoutObj || LAY[3][0]
    const slots = molde?.slots || layoutObj.c.map(() => null)
    const out = renderColagem(slots, layoutObj, { W, H, melhoria: false, rapido: true, assinatura, assinAlpha: a, assinPos: p })
    ctx.clearRect(0, 0, W, H)
    ctx.drawImage(out, 0, 0)
    if (!molde) { // molde: células cinzas p/ dar noção de escala
      ctx.save()
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = '#16161a'
      ctx.fillRect(0, 0, W, H)
      ctx.fillStyle = '#2b2b33'
      layoutObj.c.forEach((c) => ctx.fillRect(c[0] * W + 3, c[1] * H + 3, c[2] * W - 6, c[3] * H - 6))
      ctx.restore()
    }
  }, [p, a, molde, assinatura, W, H])

  const mantem = (np) => {
    const w = clamp(np.w, 0.05, 1)
    const ah = (w * W * asp) / H
    const meio = w / 2
    return {
      w,
      cx: w >= 1 ? 0.5 : clamp(np.cx, meio, 1 - meio),
      by: clamp(np.by, Math.min(ah, 1), 1),
    }
  }

  function onDown(e) {
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const r = e.currentTarget.getBoundingClientRect()
    drag.current = { x: e.clientX, y: e.clientY, p0: p, rw: r.width, rh: r.height }
  }
  function onMove(e) {
    const d = drag.current
    if (!d) return
    setP(mantem({ ...d.p0, cx: d.p0.cx + (e.clientX - d.x) / d.rw, by: d.p0.by + (e.clientY - d.y) / d.rh }))
  }
  const onUp = () => { drag.current = null }

  const setW = (w) => setP((q) => mantem({ ...q, w }))

  return createPortal(
    <div className="editor-bk" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="editor" role="dialog" aria-modal="true" aria-label="Assinatura">
        <button className="editor-x" onClick={onClose} aria-label="Fechar" title="Fechar">✕</button>
        <div className="editor-foto">
          <canvas
            ref={cvRef} className="editor-prev cur-move" width={W} height={H}
            style={{ touchAction: 'none' }}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          />
        </div>
        <div className="editor-lado">
          <div className="editor-cab">
            <b>Assinatura</b>
            <button className="btn btn-s btn-mini" onClick={() => { setP({ ...POS_PADRAO }); setA(1) }} title="Largura toda, embaixo">⟲ Padrão</button>
            <button className="btn btn-s btn-mini" onClick={onClose}>Cancelar</button>
            <button className="btn btn-p btn-mini" onClick={() => onApply(p, a)}>✓ OK</button>
          </div>
          <div className="editor-linhas">
            <label className="editor-linha">
              <span className="editor-rotulo">Tamanho</span>
              <input type="range" min="5" max="100" step="1" value={Math.round(p.w * 100)} onChange={(e) => setW(+e.target.value / 100)} />
              <span className="editor-val">{Math.round(p.w * 100)}%</span>
            </label>
            <label className="editor-linha">
              <span className="editor-rotulo">Opacidade</span>
              <input type="range" min="0" max="100" step="1" value={Math.round(a * 100)} onChange={(e) => setA(+e.target.value / 100)} />
              <span className="editor-val">{Math.round(a * 100)}%</span>
            </label>
            <label className="editor-linha">
              <span className="editor-rotulo">Horizontal</span>
              <input type="range" min="0" max="100" step="1" value={Math.round(p.cx * 100)} onChange={(e) => setP((q) => mantem({ ...q, cx: +e.target.value / 100 }))} />
              <span className="editor-val">{Math.round(p.cx * 100)}</span>
            </label>
            <label className="editor-linha">
              <span className="editor-rotulo">Vertical</span>
              <input type="range" min="0" max="100" step="1" value={Math.round((1 - p.by + ahFrac / 2) * 100)}
                onChange={(e) => setP((q) => mantem({ ...q, by: 1 - +e.target.value / 100 + ahFrac / 2 }))} />
              <span className="editor-val">{Math.round((1 - p.by + ahFrac / 2) * 100)}</span>
            </label>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
