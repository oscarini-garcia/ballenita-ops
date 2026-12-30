import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('../auth/sesion.js', () => ({ haySesion: vi.fn(() => true) }))
vi.mock('../sync/api.js', () => ({ leerEnlaceMcp: vi.fn(), gestionarEnlaceMcp: vi.fn() }))

import EnlaceMcp from './EnlaceMcp.jsx'
import { haySesion } from '../auth/sesion.js'
import { gestionarEnlaceMcp, leerEnlaceMcp } from '../sync/api.js'

describe('tu enlace para un asistente', () => {
  beforeEach(() => {
    haySesion.mockReturnValue(true)
    leerEnlaceMcp.mockResolvedValue({ activo: false, creado: null })
    gestionarEnlaceMcp.mockReset()
  })

  it('sin sesión no sale nada', () => {
    haySesion.mockReturnValue(false)
    const { container } = render(<EnlaceMcp />)
    expect(container).toBeEmptyDOMElement()
  })

  it('crea el enlace, lo enseña y deja quitarlo', async () => {
    gestionarEnlaceMcp.mockResolvedValue({ activo: true, url: 'https://api.test/mcp/bm_x' })
    render(<EnlaceMcp />)
    fireEvent.click(await screen.findByText('Crear mi enlace'))
    expect(await screen.findByText('https://api.test/mcp/bm_x')).toBeTruthy()
    expect(gestionarEnlaceMcp).toHaveBeenCalledWith('crear')
    expect(screen.getByText('Quitar mi enlace')).toBeTruthy()
  })

  it('si el servidor falla, lo dice', async () => {
    leerEnlaceMcp.mockRejectedValue(new Error('la API respondió 500'))
    render(<EnlaceMcp />)
    expect((await screen.findByRole('status')).textContent).toMatch('500')
  })
})
