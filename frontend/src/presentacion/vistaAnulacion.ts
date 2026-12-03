import type { TarjetaResidenteVisible } from '../infraestructura/api';
import type { RegistroAnulableVisible } from '../infraestructura/api';
import type { SesionLocal } from '../infraestructura/almacenLocal';
import { NOMBRES_TURNO } from './textosRegistro';

export function mostrarAccionAnulacion(contenedor: HTMLElement, rol: SesionLocal['cuenta']['rol'],
  cargarResidentes: () => Promise<TarjetaResidenteVisible[]>, listar: (residente: string, fecha: string) => Promise<RegistroAnulableVisible[]>,
  anular: (codigo: string, motivo: string) => Promise<void>, descargar: () => Promise<void> = async () => {}): void {
  if (rol !== 'COORDINADORA') return;
  const boton = document.createElement('button'); boton.type = 'button'; boton.textContent = 'Anular registros';
  boton.addEventListener('click', () => {
    void cargarResidentes().then((residentes) => { contenedor.replaceChildren(); mostrarVistaAnulacion(contenedor, residentes, listar, anular, () => { contenedor.replaceChildren(); mostrarAccionAnulacion(contenedor, rol, cargarResidentes, listar, anular, descargar); }); })
      .catch(() => { contenedor.textContent = 'No se pudieron cargar los residentes.'; });
  });
  const botonExportar = document.createElement('button'); botonExportar.type = 'button'; botonExportar.textContent = 'Exportar mediciones';
  const avisoExportacion = document.createElement('span'); avisoExportacion.className = 'error'; avisoExportacion.setAttribute('role', 'alert');
  botonExportar.addEventListener('click', () => {
    botonExportar.disabled = true;
    avisoExportacion.textContent = '';
    void descargar().catch(() => { avisoExportacion.textContent = 'No se pudieron exportar las mediciones.'; })
      .finally(() => { botonExportar.disabled = false; });
  });
  contenedor.append(boton, botonExportar, avisoExportacion);
}

/** Pantalla en línea para la coordinadora (RF-03, RF-94, AD-07, SD-06). */
export function mostrarVistaAnulacion(contenedor: HTMLElement, residentes: TarjetaResidenteVisible[],
  listar: (residente: string, fecha: string) => Promise<RegistroAnulableVisible[]>, anular: (codigo: string, motivo: string) => Promise<void>, volverAtras: () => void = () => {}): void {
  const section = document.createElement('section'); section.className = 'vista-anulacion';
  const volver = document.createElement('button'); volver.type = 'button'; volver.textContent = 'Volver';
  volver.addEventListener('click', volverAtras);
  section.append(volver);
  const titulo = document.createElement('h2'); titulo.textContent = 'Anular registros'; section.append(titulo);
  const residente = document.createElement('select'); residente.setAttribute('aria-label', 'Residente');
  residentes.forEach((item) => { const option = document.createElement('option'); option.value = item.codigo; option.textContent = item.nombreVisible; residente.append(option); });
  const fecha = document.createElement('input'); fecha.type = 'date'; fecha.value = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date()); fecha.setAttribute('aria-label', 'Fecha');
  const lista = document.createElement('ul'); lista.className = 'lista-registros-anulacion'; section.append(residente, fecha, lista); contenedor.append(section);
  const cargar = async () => {
    lista.replaceChildren();
    if (!residente.value || !fecha.value) return;
    try {
      for (const registro of await listar(residente.value, fecha.value)) {
        const fila = document.createElement('li');
        fila.append(document.createTextNode(`${registro.actividad} · ${registro.autor} · Turno ${NOMBRES_TURNO[registro.turno] ?? registro.turno} · ${new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit' }).format(new Date(registro.fechaHora))} · `));
        if (registro.estado === 'ANULADO') { fila.append(document.createTextNode(`Anulado: ${registro.motivoAnulacion ?? ''}`)); lista.append(fila); continue; }
        fila.append(document.createTextNode(registro.estado));
        const motivo = document.createElement('input'); motivo.type = 'text'; motivo.required = true; motivo.placeholder = 'Motivo obligatorio'; motivo.setAttribute('aria-label', 'Motivo de anulación');
        const aviso = document.createElement('span'); aviso.className = 'error'; aviso.setAttribute('role', 'alert');
        const boton = document.createElement('button'); boton.type = 'button'; boton.textContent = 'Anular';
        boton.addEventListener('click', () => {
          if (!navigator.onLine) { aviso.textContent = 'La anulación necesita conexión'; return; }
          if (!motivo.value.trim()) { aviso.textContent = 'Escribe el motivo para anular'; motivo.focus(); return; }
          boton.disabled = true;
          void anular(registro.codigo, motivo.value.trim()).then(() => { fila.replaceChildren(document.createTextNode(`Anulado: ${motivo.value.trim()}`)); })
            .catch((error: unknown) => { aviso.textContent = error instanceof Error ? error.message : 'No se pudo anular'; boton.disabled = false; });
        });
        fila.append(motivo, boton, aviso); lista.append(fila);
      }
      if (!lista.childElementCount) { const vacio = document.createElement('li'); vacio.textContent = 'No hay registros para esta fecha.'; lista.append(vacio); }
    } catch { const error = document.createElement('li'); error.textContent = 'No se pudieron cargar los registros.'; lista.append(error); }
  };
  residente.addEventListener('change', () => void cargar()); fecha.addEventListener('change', () => void cargar()); void cargar();
}
