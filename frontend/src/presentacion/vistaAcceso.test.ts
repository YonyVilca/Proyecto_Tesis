// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AlmacenLocal } from '../infraestructura/almacenLocal';

const apiMocks = vi.hoisted(() => ({
  contarPendientes: vi.fn(),
  cerrarSesion: vi.fn(),
  obtenerResidentes: vi.fn(),
}));

vi.mock('../infraestructura/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('../infraestructura/api')>();
  return { ...original, ...apiMocks };
});

const sesion = { token: 'token-sintetico', cuenta: { codigo: 'CUI-01', nombreCompleto: 'Cuidador Uno', rol: 'COORDINADORA' } };

describe('aviso de pendientes al cerrar sesión (RF-02, RF-13, RF-28)', () => {
  let almacen: AlmacenLocal;

  beforeEach(async () => {
    vi.resetModules();
    document.body.innerHTML = '<div id="app"></div>';
    almacen = new AlmacenLocal();
    await almacen.borrarSesion();
    await almacen.guardarSesion(sesion);
    apiMocks.contarPendientes.mockReset();
    apiMocks.cerrarSesion.mockReset().mockImplementation(async () => {
      await almacen.borrarSesion();
      return true;
    });
    apiMocks.obtenerResidentes.mockReset().mockResolvedValue([]);
  });

  async function abrirVistaYCerrar(): Promise<void> {
    await import('./vistaAcceso');
    const boton = await vi.waitFor(() => {
      const encontrado = [...document.querySelectorAll('button')].find((item) => item.textContent === 'Cerrar sesión');
      expect(encontrado).toBeTruthy();
      return encontrado as HTMLButtonElement;
    });
    boton.click();
  }

  it('muestra el registro pendiente y cierra la sesión', async () => {
    apiMocks.contarPendientes.mockResolvedValue({ registros: 1, turnos: 0 });
    await abrirVistaYCerrar();

    await vi.waitFor(() => expect(document.querySelector('[role="alert"]')?.textContent)
      .toBe('Tienes 1 registro sin enviar; se enviará cuando vuelvas a entrar con tu usuario'));
    await vi.waitFor(async () => expect(await almacen.obtenerSesion()).toBeUndefined());
    expect(apiMocks.cerrarSesion).toHaveBeenCalledOnce();
  });

  it('avisa de la declaración pendiente cuando no quedan registros', async () => {
    apiMocks.contarPendientes.mockResolvedValue({ registros: 0, turnos: 1 });
    await abrirVistaYCerrar();

    await vi.waitFor(() => expect(document.querySelector('[role="alert"]')?.textContent)
      .toBe('Tu declaración de turno no se ha enviado; se enviará cuando vuelvas a entrar con tu usuario'));
    await vi.waitFor(async () => expect(await almacen.obtenerSesion()).toBeUndefined());
    expect(document.querySelector('[role="alert"]')?.textContent).not.toContain('registro');
    expect(apiMocks.cerrarSesion).toHaveBeenCalledOnce();
  });

  it('usa plural para varios registros y varias declaraciones', async () => {
    apiMocks.contarPendientes.mockResolvedValue({ registros: 2, turnos: 2 });
    await abrirVistaYCerrar();

    await vi.waitFor(() => expect(document.querySelector('[role="alert"]')?.textContent)
      .toBe('Tienes 2 registros sin enviar; se enviarán cuando vuelvas a entrar con tu usuario Tus 2 declaraciones de turno no se han enviado; se enviarán cuando vuelvas a entrar con tu usuario'));
  });
});
