import { useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import axios from 'axios'
import { FORMULARIOS } from '../definiciones/supervisionConcursos2026'
import { OPCION_OTRO, SUFIJO_OTRO, type Pregunta } from '../definiciones/tipos'
import { respuestasParaEnviar, validarFormulario, type Respuestas } from '../lib/respuestas'

// Cliente sin sesión: esta página se abre con el link (slug + token), sin login.
const publico = axios.create({ baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:3000' })

const MAX_ARCHIVO = 10 * 1024 * 1024
const ACEPTA = '.pdf,.png,.jpg,.jpeg,.xlsx,.xls,.docx,.doc'

type Estado = 'cargando' | 'listo' | 'invalido' | 'cerrado' | 'enviado'

function hoyIso() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function leerBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result).split(',')[1] ?? '')
    fr.onerror = () => reject(fr.error)
    fr.readAsDataURL(file)
  })
}

const inputCls = 'w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary text-sm'

function Campo({ p, r, set, error }: { p: Pregunta; r: Respuestas; set: (k: string, v: string) => void; error?: string }) {
  return (
    <div className="space-y-2">
      <label className="block text-sm font-semibold text-gray-800">
        {p.texto} {p.obligatoria && <span className="text-danger">*</span>}
      </label>
      {p.ayuda && <p className="text-xs text-gray-500 whitespace-pre-line">{p.ayuda}</p>}
      {p.tipo === 'corto' && (
        <input className={inputCls} value={r[p.id] ?? ''} maxLength={2000} onChange={(e) => set(p.id, e.target.value)} />
      )}
      {p.tipo === 'parrafo' && (
        <textarea className={inputCls} rows={4} value={r[p.id] ?? ''} maxLength={10000} onChange={(e) => set(p.id, e.target.value)} />
      )}
      {p.tipo === 'opcion' && (
        <div className="space-y-1.5">
          {[...p.opciones, ...(p.otro ? [OPCION_OTRO] : [])].map((o) => (
            <label key={o} className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer">
              <input type="radio" name={p.id} className="mt-0.5" checked={r[p.id] === o} onChange={() => set(p.id, o)} />
              <span>{o === OPCION_OTRO ? 'Otro:' : o}</span>
            </label>
          ))}
          {p.otro && r[p.id] === OPCION_OTRO && (
            <input className={inputCls} placeholder="Especificar" value={r[p.id + SUFIJO_OTRO] ?? ''} maxLength={5000}
              onChange={(e) => set(p.id + SUFIJO_OTRO, e.target.value)} />
          )}
          {r[p.id] && (
            <button type="button" className="text-xs text-gray-500 underline" onClick={() => set(p.id, '')}>Borrar selección</button>
          )}
        </div>
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  )
}

export function FormularioPublicoPage() {
  const { slug = '' } = useParams<{ slug: string }>()
  const [params] = useSearchParams()
  const token = params.get('t') ?? ''
  const def = FORMULARIOS[slug]

  const [estado, setEstado] = useState<Estado>('cargando')
  const [nombre, setNombre] = useState('')
  const [fecha, setFecha] = useState(hoyIso())
  const [r, setR] = useState<Respuestas>({})
  const [archivo, setArchivo] = useState<File | null>(null)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    if (!def || !token) { setEstado('invalido'); return }
    publico.get(`/api/v1/formularios/publico/${encodeURIComponent(slug)}`, { params: { t: token } })
      .then((res) => setEstado(res.data.data.activo ? 'listo' : 'cerrado'))
      .catch(() => setEstado('invalido'))
  }, [def, slug, token])

  const set = (k: string, v: string) => setR((prev) => ({ ...prev, [k]: v }))

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    if (!def) return
    setErrorEnvio(null)
    const errs = validarFormulario(def, { nombre, fechaRespuesta: fecha }, r)
    if (archivo && archivo.size > MAX_ARCHIVO) errs.archivo = 'El archivo supera los 10 MB'
    setErrores(errs)
    if (Object.keys(errs).length > 0) {
      setErrorEnvio('Revisá los campos marcados.')
      return
    }
    setEnviando(true)
    try {
      const body = {
        nombre: nombre.trim(),
        fechaRespuesta: fecha,
        respuestas: respuestasParaEnviar(def, r),
        ...(archivo ? { archivo: { nombre: archivo.name, tipo: archivo.type, datos: await leerBase64(archivo) } } : {}),
      }
      await publico.post(`/api/v1/formularios/publico/${encodeURIComponent(slug)}`, body, { params: { t: token } })
      setEstado('enviado')
      window.scrollTo(0, 0)
    } catch (err) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.error?.message ?? err.response?.data?.message : null
      setErrorEnvio(msg ?? 'No se pudo enviar. Probá de nuevo en unos minutos.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <header className="bg-white border-b border-gray-200 px-6 py-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-primary rounded flex items-center justify-center font-primary font-bold text-sm">BA</div>
          <span className="font-primary font-bold text-gray-800">Gobierno de la Ciudad de Buenos Aires · DGAYDRH</span>
        </div>
      </header>
      <main className="flex-1 w-full max-w-3xl mx-auto p-4 sm:p-6">
        {estado === 'cargando' && <p className="text-sm text-gray-500">Cargando…</p>}
        {estado === 'invalido' && (
          <div className="bg-white rounded-lg shadow p-6 text-sm text-gray-700">El link no es válido. Pedí el link actualizado a quien te lo envió.</div>
        )}
        {estado === 'cerrado' && (
          <div className="bg-white rounded-lg shadow p-6 text-sm text-gray-700">Este formulario ya no recibe respuestas.</div>
        )}
        {estado === 'enviado' && (
          <div className="bg-white rounded-lg shadow p-6 space-y-2">
            <h1 className="font-primary text-xl font-bold text-gray-900">¡Gracias!</h1>
            <p className="text-sm text-gray-700">Recibimos las respuestas. Si necesitás corregir algo, podés enviar el formulario de nuevo.</p>
          </div>
        )}
        {estado === 'listo' && def && (
          <form onSubmit={enviar} className="space-y-5" noValidate>
            <div className="bg-white rounded-lg shadow border-t-4 border-secondary p-6 space-y-2">
              <h1 className="font-primary text-2xl font-bold text-gray-900">{def.titulo}</h1>
              <p className="text-sm text-gray-700">{def.descripcion}</p>
              <p className="text-xs text-gray-500"><span className="text-danger">*</span> Obligatorio</p>
            </div>

            <section className="bg-white rounded-lg shadow p-6 space-y-4">
              <h2 className="font-primary text-lg font-bold text-gray-900">Identificación</h2>
              <div className="space-y-2">
                <label className="block text-sm font-semibold text-gray-800">Nombre y apellido / Equipo que responde <span className="text-danger">*</span></label>
                <input className={inputCls} value={nombre} maxLength={200} onChange={(e) => setNombre(e.target.value)} />
                {errores.nombre && <p className="text-xs text-danger">{errores.nombre}</p>}
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-semibold text-gray-800">Fecha de respuesta <span className="text-danger">*</span></label>
                <input type="date" className={`${inputCls} max-w-xs`} value={fecha} onChange={(e) => setFecha(e.target.value)} />
                {errores.fechaRespuesta && <p className="text-xs text-danger">{errores.fechaRespuesta}</p>}
              </div>
            </section>

            {def.secciones.map((s) => (
              <section key={s.titulo} className="bg-white rounded-lg shadow p-6 space-y-5">
                <div>
                  <h2 className="font-primary text-lg font-bold text-gray-900">{s.titulo}</h2>
                  {s.descripcion && <p className="text-sm text-gray-600 mt-1">{s.descripcion}</p>}
                </div>
                {s.preguntas.map((p) => <Campo key={p.id} p={p} r={r} set={set} error={errores[p.id]} />)}
                {s.archivo && (
                  <div className="space-y-2">
                    <label className="block text-sm font-semibold text-gray-800">{s.archivo.texto}</label>
                    <input type="file" accept={ACEPTA} className="text-sm" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
                    {errores.archivo && <p className="text-xs text-danger">{errores.archivo}</p>}
                  </div>
                )}
              </section>
            ))}

            {errorEnvio && <p className="text-sm text-danger">{errorEnvio}</p>}
            <div className="flex justify-end pb-10">
              <button type="submit" disabled={enviando}
                className="px-6 h-10 bg-secondary text-white text-sm font-semibold rounded hover:opacity-90 disabled:opacity-50">
                {enviando ? 'Enviando…' : 'Enviar respuestas'}
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  )
}
