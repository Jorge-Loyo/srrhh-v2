// Texto UTF-8 que se leyó como Windows-1252 (el padrón trae domicilios como "AutÃ³noma"): cada par "Ã" o "Â" + el
// carácter que ocupa el lugar del segundo byte se vuelve a armar como el carácter original ("ó"). Solo toca esos
// pares, así que un texto ya correcto (o con partes correctas) no cambia. Lo que no se puede recuperar (un "?" que
// reemplazó un byte perdido) queda como está.
const CP1252: Record<string, number> = {
  '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a,
  '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97,
  '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f,
}
const PAR = /([ÂÃ])([\u0080-\u00BF€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ])/g

export function repararMojibake(s: string): string
export function repararMojibake(s: string | null): string | null
export function repararMojibake(s: string | null): string | null {
  if (!s || !/[ÂÃ]/.test(s)) return s
  // "Á" es C3 81 y 0x81 no existe en Windows-1252: llega como "Ã?" ("Ã?ngel", "Ã?lvarez").
  return s.replace(/Ã\?/g, 'Á').replace(PAR, (todo, primero: string, segundo: string) => {
    const b1 = primero === 'Â' ? 0xc2 : 0xc3
    const b2 = CP1252[segundo] ?? segundo.charCodeAt(0)
    if (b2 < 0x80 || b2 > 0xbf) return todo
    return String.fromCharCode(((b1 & 0x1f) << 6) | (b2 & 0x3f))
  })
}
