export async function baixar(cv, nome) {
  const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.92))
  if (!blob) throw new Error('sem memória para gerar a imagem')
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.download = nome
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
