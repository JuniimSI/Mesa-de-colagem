// Gravação local (IndexedDB): fotos, montagens e assinatura sobrevivem a fechar o app.
// fotos     → miniatura + análise (o que a tela usa; volta rápido)
// originais → imagem grande, lida só na hora de baixar/visualizar
// estado    → 'sessao' (montagens e opções) e 'assinatura'
let aberto = null

function abrir() {
  aberto ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('mesa-de-colagem', 1)
    r.onupgradeneeded = () => {
      r.result.createObjectStore('fotos', { keyPath: 'id' })
      r.result.createObjectStore('originais')
      r.result.createObjectStore('estado')
    }
    r.onsuccess = () => {
      // o navegador pode fechar a conexão em segundo plano: reabre na próxima chamada
      r.result.onclose = () => { aberto = null }
      resolve(r.result)
    }
    r.onerror = () => { aberto = null; reject(r.error) }
  })
  return aberto
}

async function tx(stores, modo, fn) {
  const db = await abrir()
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, modo)
    const req = fn(t)
    t.oncomplete = () => resolve(req?.result)
    t.onerror = t.onabort = () => reject(t.error)
  })
}

export const salvarFoto = (registro, original) =>
  tx(['fotos', 'originais'], 'readwrite', (t) => {
    t.objectStore('fotos').put(registro)
    t.objectStore('originais').put(original, registro.id)
  })

export const apagarFoto = (id) =>
  tx(['fotos', 'originais'], 'readwrite', (t) => {
    t.objectStore('fotos').delete(id)
    t.objectStore('originais').delete(id)
  })

export const lerFotos = () => tx(['fotos'], 'readonly', (t) => t.objectStore('fotos').getAll())
export const lerOriginal = (id) => tx(['originais'], 'readonly', (t) => t.objectStore('originais').get(id))
export const lerEstado = (k) => tx(['estado'], 'readonly', (t) => t.objectStore('estado').get(k))
export const salvarEstado = (k, v) => tx(['estado'], 'readwrite', (t) => t.objectStore('estado').put(v, k))

// apaga fotos e montagens; a assinatura fica
export const limparTrabalho = () =>
  tx(['fotos', 'originais', 'estado'], 'readwrite', (t) => {
    t.objectStore('fotos').clear()
    t.objectStore('originais').clear()
    t.objectStore('estado').delete('sessao')
  })
