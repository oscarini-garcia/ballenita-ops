// Tu enlace para un asistente (SPECS §14.83): se pega como conector en Claude u
// otro cliente de MCP y desde ahí se consulta y se apunta el viaje.
//
// La dirección se enseña **una sola vez**, al crearla: el servidor guarda su
// huella y no puede volver a decirla. Crear otra anula la anterior.

import { useEffect, useState } from 'react'
import { haySesion } from '../auth/sesion.js'
import { gestionarEnlaceMcp, leerEnlaceMcp } from '../sync/api.js'
import { tap } from '../lib/native.js'

export default function EnlaceMcp() {
  const conSesion = haySesion()
  const [estado, setEstado] = useState(null)
  const [url, setUrl] = useState(null)
  const [copiado, setCopiado] = useState(false)
  const [fallo, setFallo] = useState(null)
  const [pidiendo, setPidiendo] = useState(false)

  useEffect(() => {
    if (!conSesion) return undefined
    let vivo = true
    leerEnlaceMcp()
      .then((e) => vivo && setEstado(e))
      .catch((e) => vivo && setFallo(String(e?.message ?? e)))
    return () => { vivo = false }
  }, [conSesion])

  // Sin sesión —libreta local, demostración— no hay a quién darle un enlace.
  if (!conSesion) return null

  async function pedir(accion) {
    tap()
    setPidiendo(true)
    setFallo(null)
    setCopiado(false)
    try {
      const respuesta = await gestionarEnlaceMcp(accion)
      setEstado(respuesta)
      setUrl(respuesta.url ?? null)
    } catch (e) {
      setFallo(String(e?.message ?? e))
    } finally {
      setPidiendo(false)
    }
  }

  async function copiar() {
    tap()
    try {
      await navigator.clipboard.writeText(url)
      setCopiado(true)
    } catch {
      setFallo('No se ha podido copiar: selecciona la dirección y cópiala a mano.')
    }
  }

  return (
    <>
      <div className="sec-h">Tu asistente</div>
      <div className="note">
        Un enlace personal para consultar y apuntar el viaje desde Claude u otro asistente, como
        conector. <b>Quien lo tenga actúa como tú</b>: no lo compartas.
      </div>
      {url && (
        <>
          <pre className="traza bien">{url}</pre>
          <button className="btn block" onClick={copiar}>{copiado ? '✓ Copiado' : 'Copiar el enlace'}</button>
          <div className="note">Cópialo ahora: no se vuelve a enseñar.</div>
        </>
      )}
      {estado && (
        <button className="btn block ghost" disabled={pidiendo} onClick={() => pedir('crear')}>
          {estado.activo ? 'Crear otro (anula el anterior)' : 'Crear mi enlace'}
        </button>
      )}
      {estado?.activo && (
        <button className="btn sm ghost" disabled={pidiendo} onClick={() => pedir('quitar')}>Quitar mi enlace</button>
      )}
      {fallo && <pre className="traza mal" role="status">{fallo}</pre>}
    </>
  )
}
