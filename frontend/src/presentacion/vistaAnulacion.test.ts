// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { RegistroAnulableVisible, TarjetaResidenteVisible } from '../infraestructura/api';
import { mostrarAccionAnulacion, mostrarVistaAnulacion } from './vistaAnulacion';

const residentes: TarjetaResidenteVisible[] = [{ codigo: 'exp-sintetico', nombreVisible: 'Residente Ficticia', iniciales: 'RF', color: '#abcdef', actividades: [] }];
const registros: RegistroAnulableVisible[] = [{ codigo: '00000000-0000-0000-0000-000000000011', actividad: 'Vestirse', autor: 'Cuidador Uno', turno: 'N', fechaHora: '2026-12-01T09:30:00-05:00', estado: 'CONFIRMADO', motivoAnulacion: null }];

describe('vista de anulación (RF-03, RF-94)', () => {
  it('lista los registros del día y exige motivo con aviso junto al botón', async () => {
    document.body.innerHTML = '<main></main>';
    const listar = vi.fn().mockResolvedValue(registros);
    mostrarVistaAnulacion(document.querySelector('main')!, residentes, listar, vi.fn());
    await vi.waitFor(() => expect(document.querySelector('.lista-registros-anulacion')?.textContent).toContain('Vestirse'));
    expect(listar).toHaveBeenCalledWith('exp-sintetico', expect.any(String));
    document.querySelector<HTMLButtonElement>('.lista-registros-anulacion button')!.click();
    const fila = document.querySelector('li')!;
    expect(fila.querySelector('[role="alert"]')?.textContent).toContain('motivo');
    expect(fila.querySelector('button')?.textContent).toBe('Anular');
  });

  it('al confirmar muestra «Anulado» con el motivo', async () => {
    document.body.innerHTML = '<main></main>';
    const anular = vi.fn().mockResolvedValue(undefined);
    mostrarVistaAnulacion(document.querySelector('main')!, residentes, vi.fn().mockResolvedValue(registros), anular);
    await vi.waitFor(() => expect(document.querySelector('.lista-registros-anulacion')?.textContent).toContain('Vestirse'));
    document.querySelector<HTMLInputElement>('input[aria-label="Motivo de anulación"]')!.value = 'Captura duplicada';
    document.querySelector<HTMLButtonElement>('.lista-registros-anulacion button')!.click();
    await vi.waitFor(() => expect(document.querySelector('.lista-registros-anulacion')?.textContent).toContain('Anulado: Captura duplicada'));
    expect(anular).toHaveBeenCalledWith(registros[0].codigo, 'Captura duplicada');
  });

  it('solo muestra el botón «Anular registros» a la coordinadora', () => {
    document.body.innerHTML = '<main></main>';
    const contenedor = document.querySelector('main')!;
    const cargar = vi.fn().mockResolvedValue(residentes);
    mostrarAccionAnulacion(contenedor, 'CUIDADOR', cargar, vi.fn(), vi.fn());
    expect(contenedor.textContent).not.toContain('Anular registros');
    mostrarAccionAnulacion(contenedor, 'COORDINADORA', cargar, vi.fn(), vi.fn());
    expect(contenedor.textContent).toContain('Anular registros');
  });
});


describe('navegación y presentación del turno', () => {
  it('vuelve a la pantalla con el botón «Anular registros»', async () => {
    document.body.innerHTML = '<main></main>';
    const contenedor = document.querySelector('main')!;
    mostrarAccionAnulacion(contenedor, 'COORDINADORA', vi.fn().mockResolvedValue(residentes), vi.fn().mockResolvedValue(registros), vi.fn());
    contenedor.querySelector('button')!.click();
    await vi.waitFor(() => expect(contenedor.querySelector('.vista-anulacion')).not.toBeNull());
    contenedor.querySelector<HTMLButtonElement>('.vista-anulacion > button')!.click();
    expect(contenedor.textContent).toContain('Anular registros');
    expect(contenedor.querySelector('.vista-anulacion')).toBeNull();
  });

  it('muestra N como «Noche»', async () => {
    document.body.innerHTML = '<main></main>';
    mostrarVistaAnulacion(document.querySelector('main')!, residentes, vi.fn().mockResolvedValue(registros), vi.fn());
    await vi.waitFor(() => expect(document.querySelector('.lista-registros-anulacion')?.textContent).toContain('Turno Noche'));
  });
});


describe('exportación de mediciones (RF-98)', () => {
  it('muestra «Exportar mediciones» solo a la coordinadora', () => {
    document.body.innerHTML = '<main></main>';
    const contenedor = document.querySelector('main')!;
    const descargar = vi.fn().mockResolvedValue(undefined);
    mostrarAccionAnulacion(contenedor, 'CUIDADOR', vi.fn(), vi.fn(), vi.fn(), descargar);
    expect(contenedor.textContent).not.toContain('Exportar mediciones');
    mostrarAccionAnulacion(contenedor, 'COORDINADORA', vi.fn(), vi.fn(), vi.fn(), descargar);
    expect(contenedor.textContent).toContain('Exportar mediciones');
  });

  it('muestra un aviso en el panel cuando falla la descarga', async () => {
    document.body.innerHTML = '<main></main>';
    const contenedor = document.querySelector('main')!;
    mostrarAccionAnulacion(contenedor, 'COORDINADORA', vi.fn(), vi.fn(), vi.fn(), vi.fn().mockRejectedValue(new Error('Fallo')));
    contenedor.querySelector<HTMLButtonElement>('button:nth-of-type(2)')!.click();
    await vi.waitFor(() => expect(contenedor.querySelector('[role="alert"]')?.textContent).toContain('No se pudieron exportar'));
  });
});
