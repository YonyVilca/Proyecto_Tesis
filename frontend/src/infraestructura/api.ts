import type { TipoTurno } from '../dominio/turno';
import type { RegistroDatos } from '../dominio/registro';
import { AlmacenLocal, type DatosTurnoLocal, type SesionLocal, type TurnoLocal } from './almacenLocal';

const almacen = new AlmacenLocal();

export class ErrorAutenticacion extends Error {
  constructor() { super('Usuario o contraseña incorrectos'); this.name = 'ErrorAutenticacion'; }
}

export class ErrorRed extends Error {
  constructor() { super('No hay conexión con el servidor'); this.name = 'ErrorRed'; }
}

export class ErrorApi extends Error {
  constructor(readonly estado: number, mensaje: string) { super(mensaje); this.name = 'ErrorApi'; }
}

interface SesionRespuesta extends SesionLocal { }
interface CuentaRespuesta { codigo: string; nombreCompleto: string; rol: string }
interface DatosRespuesta {
  expedientes: DatosTurnoLocal['expedientes'];
  actividadesResidente: DatosTurnoLocal['actividadesResidente'];
  actividades: unknown[];
  escala: unknown;
  ultimosRegistros: unknown[];
}

export type EstadoActividadVisible = 'SIN_OPORTUNIDAD' | 'SIN_DATOS' | 'DOMINA' | 'RETROCEDE' | 'ESTANCADA' | 'EN_TRABAJO';
export interface ActividadResidenteVisible { codigo: string; nombre: string; estado: EstadoActividadVisible; negativas: number }
export interface TarjetaResidenteVisible {
  codigo: string; nombreVisible: string; iniciales: string; color: string; actividades: ActividadResidenteVisible[];
}
export interface RegistroOrigenVisible {
  fechaHora: string; oportunidad: string; motivoSinOportunidad: string | null; noQuiso: boolean;
  nivelApoyo: string | null; participo: boolean | null; pasos: Array<{ orden: number; cumplido: boolean }>;
}
export interface FundamentoVisible {
  actividad: string; nombreActividad: string; regla: string; umbral: number | null; texto: string;
  registrosOrigen: RegistroOrigenVisible[];
}
export interface RegistroAnulableVisible { codigo: string; actividad: string; autor: string; turno: string; fechaHora: string; estado: string; motivoAnulacion: string | null }

/** Lista registros del día y anula en línea; RF-94. */
export async function listarRegistrosDia(expediente: string, fecha: string): Promise<RegistroAnulableVisible[]> {
  const sesion = await sesionActiva();
  return await (await fetchConToken(`/api/residentes/${encodeURIComponent(expediente)}/registros?fecha=${encodeURIComponent(fecha)}`, sesion.token)).json() as RegistroAnulableVisible[];
}

export async function anularRegistro(codigo: string, motivo: string): Promise<void> {
  if (!navigator.onLine) throw new Error('La anulación necesita conexión');
  const sesion = await sesionActiva();
  await fetchConToken(`/api/registros/${encodeURIComponent(codigo)}/anulacion`, sesion.token, {
    method: 'POST', headers: { ...bearer(sesion.token), 'Content-Type': 'application/json' }, body: JSON.stringify({ motivo }),
  });
}


/** Descarga las mediciones de captura como CSV (RF-98). */
export async function descargarMediciones(): Promise<void> {
  const sesion = await sesionActiva();
  const respuesta = await fetchConToken('/api/mediciones.csv', sesion.token);
  const archivo = await respuesta.blob();
  const enlace = document.createElement('a');
  const url = URL.createObjectURL(archivo);
  const nombre = respuesta.headers.get('Content-Disposition')?.match(/filename="?([^";]+)"?/i)?.[1]
    ?? 'mediciones.csv';
  enlace.href = url;
  enlace.download = nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Inicia sesión y guarda el token Bearer en el almacén del teléfono (RF-01, RF-02, DC-06). */
export async function iniciarSesion(usuario: string, contrasena: string): Promise<SesionLocal> {
  let respuesta: Response;
  try {
    respuesta = await fetch('/api/sesiones', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario, contrasena }),
    });
  } catch { throw new ErrorRed(); }
  if (respuesta.status === 401) throw new ErrorAutenticacion();
  if (!respuesta.ok) throw new ErrorApi(respuesta.status, 'No se pudo iniciar sesión');
  const cuerpo = await respuesta.json() as { token: string; cuenta: CuentaRespuesta };
  const sesion: SesionRespuesta = { token: cuerpo.token, cuenta: cuerpo.cuenta };
  await almacen.guardarSesion(sesion);
  return sesion;
}

/** Cuenta los envíos locales pendientes de la cuenta activa (RF-13, RF-28). */
export async function contarPendientes(): Promise<{ registros: number; turnos: number }> {
  const [registros, turnos] = await Promise.all([almacen.obtenerPendientes(), almacen.obtenerTurnosPendientes()]);
  return { registros: registros.length, turnos: turnos.length };
}

/** Revoca la sesión en el servidor y elimina el token local (RF-01, RF-02). */
export async function cerrarSesion(): Promise<boolean> {
  const sesion = await sesionActiva();
  if (!navigator.onLine) { await almacen.borrarSesion(); return false; }
  let respuesta: Response;
  try {
    respuesta = await fetch('/api/sesiones/actual', { method: 'DELETE', headers: bearer(sesion.token) });
  } catch { throw new ErrorRed(); }
  if (respuesta.status === 401 || respuesta.status === 204 || respuesta.ok) {
    await almacen.borrarSesion();
    return true;
  }
  throw new ErrorApi(respuesta.status, 'No se pudo cerrar sesión');
}

/** Consulta el turno vigente asociado a la sesión (RF-02, RF-90, DD-56). */
export async function obtenerTurnoVigente(): Promise<TurnoLocal | undefined> {
  const sesion = await sesionActiva();
  const respuesta = await fetchConToken('/api/turnos/vigente', sesion.token);
  if (respuesta.status === 204) return undefined;
  const cuerpo = await respuesta.json() as Omit<TurnoLocal, 'pendiente'>;
  return { ...cuerpo, cuenta: sesion.cuenta.codigo, pendiente: false };
}

/** Declara el turno con identificador único y manda la hora civil de Lima (RF-12, RF-90, D-66). */
export async function declararTurno(tipo: TipoTurno, declaradoEn: Date, encadenados: TipoTurno[] = [], codigo: string = crypto.randomUUID()): Promise<{ codigo: string; resultado: string }> {
  const sesion = await sesionActiva();
  const fechaLima = aFechaLima(declaradoEn);
  const respuesta = await fetchConToken(`/api/turnos/${codigo}`, sesion.token, {
    method: 'PUT', headers: { ...bearer(sesion.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ tipo, declaradoEn: fechaLima, encadenados }),
  });
  const cuerpo = await respuesta.json() as { resultado: string };
  return { codigo, resultado: cuerpo.resultado };
}

/** Reenvía una declaración pendiente de forma idempotente (RF-29, RF-32, D-66). */
export async function enviarTurnoPendiente(turno: TurnoLocal): Promise<string> {
  const sesion = await sesionActiva();
  const respuesta = await fetchConToken(`/api/turnos/${turno.codigo}`, sesion.token, {
    method: 'PUT', headers: { ...bearer(sesion.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ tipo: turno.tipo, declaradoEn: turno.declaradoEn, encadenados: turno.encadenados }),
  });
  return (await respuesta.json() as { resultado: string }).resultado;
}

/** Envía una captura confirmada con su código estable para tolerar reintentos (RF-29, RF-32, D-66). */
export async function enviarRegistroPendiente(registro: RegistroDatos): Promise<string> {
  const sesion = await sesionActiva();
  const { codigo: _codigo, cuenta: _cuenta, pendiente: _pendiente, rechazado: _rechazado, finCaptura, ...datos } = registro;
  const respuesta = await fetchConToken(`/api/registros/${registro.codigo}`, sesion.token, {
    method: 'PUT', headers: { ...bearer(sesion.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...datos, finCaptura }),
  });
  return (await respuesta.json() as { resultado: string }).resultado;
}

/** Descarga la configuración operativa asociada al turno declarado (RF-101, DD-43). */
export async function obtenerDatosTurno(codigo: string): Promise<DatosTurnoLocal> {
  const sesion = await sesionActiva();
  const respuesta = await fetchConToken(`/api/turnos/${codigo}/datos`, sesion.token);
  const cuerpo = await respuesta.json() as DatosRespuesta;
  return cuerpo;
}

/** Consulta el tablero de avance visible para ambos roles autorizados (RF-53, RF-99, RF-100). */
export async function obtenerResidentes(): Promise<TarjetaResidenteVisible[]> {
  const sesion = await sesionActiva();
  return await (await fetchConToken('/api/residentes', sesion.token)).json() as TarjetaResidenteVisible[];
}

/** Obtiene el fundamento y los registros de origen de una actividad (RF-53, RF-99). */
export async function obtenerFundamentoResidente(codigo: string, actividad: string): Promise<FundamentoVisible> {
  const sesion = await sesionActiva();
  const url = `/api/residentes/${encodeURIComponent(codigo)}/actividades/${encodeURIComponent(actividad)}/fundamento`;
  return await (await fetchConToken(url, sesion.token)).json() as FundamentoVisible;
}

async function sesionActiva(): Promise<SesionLocal> {
  const sesion = await almacen.obtenerSesion();
  if (!sesion) throw new ErrorAutenticacion();
  return sesion;
}

async function fetchConToken(url: string, token: string, init: RequestInit = {}): Promise<Response> {
  let respuesta: Response;
  try {
    respuesta = await fetch(url, { ...init, headers: { ...bearer(token), ...init.headers } });
  } catch { throw new ErrorRed(); }
  if (respuesta.status === 401) throw new ErrorAutenticacion();
  if (!respuesta.ok) throw new ErrorApi(respuesta.status, 'No se pudieron cargar los datos del turno');
  return respuesta;
}

function bearer(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

/** Serializa un instante para que el servidor reciba hora civil y offset de Lima (D-66). */
function aFechaLima(instante: Date): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(instante);
  const valor = (tipo: Intl.DateTimeFormatPartTypes) => partes.find((parte) => parte.type === tipo)?.value ?? '00';
  return `${valor('year')}-${valor('month')}-${valor('day')}T${valor('hour')}:${valor('minute')}:${valor('second')}-05:00`;
}
