import { cerrarSesion, contarPendientes, declararTurno, enviarRegistroPendiente, enviarTurnoPendiente, ErrorApi, ErrorAutenticacion, ErrorRed, iniciarSesion, obtenerDatosTurno, obtenerFundamentoResidente, obtenerResidentes, obtenerTurnoVigente, listarRegistrosDia, anularRegistro, descargarMediciones } from '../infraestructura/api';
import { AlmacenLocal, type DatosTurnoLocal, type SesionLocal, type TurnoLocal } from '../infraestructura/almacenLocal';
import { TurnoDeclarado, type TipoTurno } from '../dominio/turno';
import { recuperarTurnoAlAbrir } from './flujoApertura';
import { MotorEnvio } from '../aplicacion/motorEnvio';
import { resumenEnvio } from '../aplicacion/resumenEnvio';
import { mostrarVistaRegistro } from './vistaRegistro';
import { mostrarVistaResidentes } from './vistaResidentes';
import { mostrarAccionAnulacion } from './vistaAnulacion';
import './estilos.css';

const app = document.querySelector<HTMLElement>('#app');
const almacen = new AlmacenLocal();
const TIPOS: TipoTurno[] = ['M', 'T', 'MT', 'GC', 'GD', 'N', 'GN', 'D'];
const motorEnvio = new MotorEnvio(almacen, { enviarTurno: enviarTurnoPendiente, obtenerDatos: obtenerDatosTurno, enviarRegistro: enviarRegistroPendiente });
let temporizadorEnvio: number | undefined;
let turnoMostrado: TurnoLocal | undefined;
let sesionMostrada: SesionLocal | undefined;
let estadoEnvio: HTMLButtonElement | undefined;
let registrando = false;

async function procesarPendientes(): Promise<void> {
  try { await motorEnvio.enviarPendientes(); }
  catch (error) {
    if (error instanceof ErrorAutenticacion) {
      if (registrando) {
        await actualizarEstadoEnvio();
        if (estadoEnvio?.isConnected) estadoEnvio.textContent = 'Debes ingresar de nuevo para enviar lo pendiente';
        return;
      }
      if (sesionMostrada) renderizarFinal(sesionMostrada, turnoMostrado ?? { tipo: 'D', inicioVentana: new Date().toISOString(), finVentana: new Date().toISOString() },
        await almacen.obtenerDatosTurno(), true, 'Debes ingresar de nuevo para enviar lo pendiente');
      await actualizarEstadoEnvio();
      return;
    }
    await actualizarEstadoEnvio();
    if (estadoEnvio?.isConnected) estadoEnvio.textContent = 'No se pudo enviar; se reintentará';
    programarSiguienteEnvio();
    return;
  }
  await actualizarEstadoEnvio();
  if (registrando) { programarSiguienteEnvio(); return; }
  if (turnoMostrado && sesionMostrada) {
    const actualizado = await almacen.obtenerTurno(turnoMostrado.codigo);
    if (actualizado && turnoMostrado.pendiente && !actualizado.pendiente) {
      const t = actualizado;
      turnoMostrado = t;
      renderizarFinal(sesionMostrada, t, await almacen.obtenerDatosTurno(), false,
        t.rechazado ? 'El servidor no aceptó el turno. Si ya declaraste uno en este horario, vuelve a abrir la aplicación.' : '');
    }
    programarSiguienteEnvio();
  }
}

function programarSiguienteEnvio(): void {
  if (temporizadorEnvio !== undefined) window.clearTimeout(temporizadorEnvio);
  void Promise.all([almacen.obtenerTurnosPendientes(), almacen.obtenerPendientes()]).then(([turnos, registros]) => {
    if (turnos.length || registros.length) temporizadorEnvio = window.setTimeout(() => void procesarPendientes(), 60_000);
  });
}

window.addEventListener('online', () => void procesarPendientes());
window.addEventListener('offline', () => void actualizarEstadoEnvio());

if (app) void iniciarAplicacion();

async function iniciarAplicacion(): Promise<void> {
  try {
    const sesion = await almacen.obtenerSesion();
    if (sesion) await abrirConSesion(sesion);
    else mostrarIngreso();
  } catch {
    mostrarIngreso('No se pudo abrir el almacenamiento local del teléfono.');
  }
}

async function abrirConSesion(sesion: SesionLocal): Promise<void> {
  if (sesion.cuenta.rol === 'COORDINADORA') {
    sesionMostrada = sesion;
    mostrarTableroCoordinadora(sesion);
    return;
  }
  try {
    await motorEnvio.enviarPendientes();
  } catch (error) {
    if (error instanceof ErrorAutenticacion) {
      mostrarIngreso('Debes ingresar de nuevo');
      return;
    }
    if (!(error instanceof ErrorRed)) throw error;
  }
  const turno = await recuperarTurnoAlAbrir(sesion, almacen, navigator.onLine,
    obtenerTurnoVigente, obtenerDatosTurno);
  if (turno) { turnoMostrado = turno; sesionMostrada = sesion; renderizarFinal(sesion, turno, await almacen.obtenerDatosTurno(), turno.pendiente,
    turno.rechazado ? 'El servidor no aceptó el turno. Si ya declaraste uno en este horario, vuelve a abrir la aplicación.' : ''); programarSiguienteEnvio(); }
  else await mostrarDeclaracion(sesion);
}

function mostrarIngreso(error = '', aviso = ''): void {
  if (!app) return;
  app.replaceChildren();
  const encabezado = crear('header', '');
  encabezado.append(crear('h1', 'Hogar'), crear('p', 'Ingresa para declarar tu turno.', 'subtitulo'));
  const tarjeta = crear('section', '', 'tarjeta');
  const formulario = crear('form');
  const usuario = crear('input');
  usuario.name = 'usuario'; usuario.autocomplete = 'username'; usuario.required = true;
  const contrasena = crear('input');
  contrasena.name = 'contrasena'; contrasena.type = 'password'; contrasena.autocomplete = 'current-password'; contrasena.required = true;
  formulario.append(campo('Usuario', usuario), campo('Contraseña', contrasena));
  const boton = crear('button', 'Ingresar'); boton.type = 'submit'; formulario.append(boton);
  formulario.addEventListener('submit', (evento) => {
    evento.preventDefault();
    void (async () => {
      boton.disabled = true;
      borrarMensaje(tarjeta);
      try {
        const sesion = await iniciarSesion(usuario.value.trim(), contrasena.value);
        await abrirConSesion(sesion);
      } catch (fallo) {
        mensaje(tarjeta, 'error', fallo instanceof ErrorRed ? 'No hay conexión con el servidor.'
          : 'Usuario o contraseña incorrectos');
        contrasena.value = '';
      } finally { boton.disabled = false; }
    })();
  });
  tarjeta.append(formulario);
  if (aviso) mostrarAlerta(tarjeta, aviso);
  if (error) mensaje(tarjeta, 'error', error);
  app.append(encabezado, tarjeta);
}

async function mostrarDeclaracion(sesion: SesionLocal): Promise<void> {
  if (!app) return;
  app.replaceChildren();
  const encabezado = crear('header', '');
  encabezado.append(crear('h1', 'Hogar'), crear('p', `Hola, ${sesion.cuenta.nombreCompleto}. Declara tu turno para continuar.`, 'subtitulo'));
  const tarjeta = crear('section', '', 'tarjeta');
  const formulario = crear('form');
  const sugerido = TurnoDeclarado.sugerirTipo(new Date());
  const tipo = crear('select'); tipo.name = 'tipo';
  for (const valor of TIPOS) {
    const opcion = crear('option', valor); opcion.value = valor; opcion.selected = valor === sugerido; tipo.append(opcion);
  }
  formulario.append(campo(`Tipo de turno · sugerido ${sugerido}`, tipo));

  const ahora = new Date();
  const vigente = await almacen.obtenerTurnoVigente(ahora);
  const encadenar = crear('input'); encadenar.type = 'checkbox'; encadenar.name = 'encadenar';
  const siguienteTipo = crear('select');
  const contiguos = vigente ? tiposContiguos(vigente) : [];
  const grupo = crear('fieldset', '', 'opciones');
  const leyenda = crear('legend', 'Encadenar con un turno contiguo'); grupo.append(leyenda);
  const etiquetaCadena = crear('label'); etiquetaCadena.append(encadenar, crear('span', 'Extender el turno vigente'));
  grupo.append(etiquetaCadena);
  for (const valor of contiguos) { const opcion = crear('option', valor); opcion.value = valor; siguienteTipo.append(opcion); }
  const campoSiguiente = campo('Siguiente turno', siguienteTipo);
  campoSiguiente.hidden = true;
  grupo.append(campoSiguiente);
  grupo.hidden = contiguos.length === 0;
  encadenar.addEventListener('change', () => { campoSiguiente.hidden = !encadenar.checked; tipo.disabled = encadenar.checked; });
  formulario.append(grupo);

  const boton = crear('button', 'Declarar turno'); boton.type = 'submit'; formulario.append(boton);
  formulario.addEventListener('submit', (evento) => {
    evento.preventDefault();
    void enviarDeclaracion({ sesion, tarjeta, boton, tipo: tipo.value as TipoTurno,
      encadenar: encadenar.checked, siguiente: siguienteTipo.value as TipoTurno, vigente });
  });
  tarjeta.append(formulario);
  app.append(encabezado, tarjeta);
}

async function enviarDeclaracion(datos: {
  sesion: SesionLocal; tarjeta: HTMLElement; boton: HTMLButtonElement; tipo: TipoTurno;
  encadenar: boolean; siguiente: TipoTurno; vigente?: TurnoLocal;
}): Promise<void> {
  const { sesion, tarjeta, boton, vigente } = datos;
  boton.disabled = true;
  borrarMensaje(tarjeta);
  try {
    if (datos.tipo === 'D') {
      renderizarFinal(sesion, { tipo: 'D', inicioVentana: new Date().toISOString(), finVentana: new Date().toISOString() }, await almacen.obtenerDatosTurno(), false);
      return;
    }

    const encadenado = datos.encadenar && vigente !== undefined;
    const tipo = encadenado ? vigente.tipo : datos.tipo;
    const declaradoEn = encadenado ? new Date(vigente.declaradoEn) : new Date();
    const encadenados = encadenado ? [...vigente.encadenados, datos.siguiente] : [];
    const turnoReglas = new TurnoDeclarado(encadenado ? vigente.codigo : crypto.randomUUID(), tipo, declaradoEn);
    for (const previo of encadenados) turnoReglas.encadenar(previo);
    const turnoLocal: TurnoLocal = {
      codigo: turnoReglas.codigo, cuenta: sesion.cuenta.codigo, tipo, declaradoEn: declaradoEn.toISOString(), encadenados,
      inicioVentana: turnoReglas.inicioVentana.toISOString(), finVentana: turnoReglas.finVentana.toISOString(),
      pendiente: false,
    };
    turnoMostrado = turnoLocal; sesionMostrada = sesion;
    await almacen.guardarTurno(turnoLocal);

    try {
      const respuesta = await declararTurno(tipo, declaradoEn, encadenados, turnoReglas.codigo);
      if (respuesta.resultado !== 'ACEPTADO' && respuesta.resultado !== 'DUPLICADO') {
        renderizarFinal(sesion, turnoLocal, await almacen.obtenerDatosTurno(), true,
          'El servidor no aceptó el turno. Si ya declaraste uno en este horario, vuelve a abrir la aplicación.');
        return;
      }
      const datosTurno = await obtenerDatosTurno(respuesta.codigo);
      await almacen.guardarDatosTurno(datosTurno);
      renderizarFinal(sesion, turnoLocal, datosTurno, false);
    } catch (error) {
      if (error instanceof ErrorAutenticacion) {
        await almacen.borrarSesion();
        mostrarIngreso('Usuario o contraseña incorrectos');
        return;
      }
      if (!(error instanceof ErrorRed)) throw error;
      await almacen.marcarTurnoPendiente(turnoLocal.codigo);
      const datosPrevios = await almacen.obtenerDatosTurno();
      const turnoPendiente = { ...turnoLocal, pendiente: true };
      renderizarFinal(sesion, turnoPendiente, datosPrevios, true);
    }
  } catch (error) {
    mensaje(tarjeta, 'error', error instanceof Error ? error.message : 'No se pudo declarar el turno.');
  } finally { boton.disabled = false; }
}

function tiposContiguos(turno: TurnoLocal): TipoTurno[] {
  return TIPOS.filter((tipo) => tipo !== 'D' && puedeEncadenar(turno, tipo));
}

function puedeEncadenar(turno: TurnoLocal, tipo: TipoTurno): boolean {
  try {
    const dominio = TurnoDeclarado.desdeLocal(turno);
    dominio.encadenar(tipo);
    return true;
  } catch { return false; }
}

function renderizarFinal(sesion: SesionLocal, turno: Pick<TurnoLocal, 'tipo' | 'inicioVentana' | 'finVentana'>,
                         datos: DatosTurnoLocal | undefined, sinActualizar: boolean, avisoServidor = ''): void {
  if (!app) return;
  app.replaceChildren();
  const encabezado = crear('header', '');
  encabezado.append(crear('h1', 'Hogar'), crear('p', 'Turno declarado', 'subtitulo'));
  const resumen = crear('section', '', 'tarjeta cabecera-resumen');
  resumen.append(crear('h2', sesion.cuenta.nombreCompleto));
  resumen.append(crear('p', `Turno ${turno.tipo}`));
  if (turno.tipo === 'D') mensaje(resumen, 'aviso', 'Descanso: sin registro');
  resumen.append(crear('p', `${formatoHora(turno.inicioVentana)} – ${formatoHora(turno.finVentana)}`));
  if (sinActualizar) mensaje(resumen, 'aviso', 'Datos sin actualizar');
  if (avisoServidor) mensaje(resumen, 'error', avisoServidor);
  const estado = crear('button', ''); estado.type = 'button'; estado.className = 'estado-envio';
  estado.setAttribute('role', 'status');
  estado.addEventListener('click', () => void mostrarMotivosRechazo());
  estadoEnvio = estado; resumen.append(estado); void actualizarEstadoEnvio();
  const listaRechazos = crear('ul', '', 'lista-rechazos'); listaRechazos.hidden = true; resumen.append(listaRechazos);
  const residentes = crear('section', '', 'tablero-contenedor');
  if (!navigator.onLine) mostrarNombresLocales(residentes, datos, 'Sin conexión: los estados requieren conexión.');
  const acciones = crear('section', '', 'acciones');
  if (datos && turno.tipo !== 'D') {
    const registrar = crear('button', 'Registrar');
    registrar.addEventListener('click', () => {
      const local = turnoMostrado;
      if (!local || !TurnoDeclarado.desdeLocal(local).contieneMomento(new Date())) {
        mensaje(resumen, 'error', 'La ventana del turno está cerrada'); return;
      }
      mostrarVistaRegistro(app!, local, datos, almacen, procesarPendientes, async () => {
        registrando = false;
        renderizarFinal(sesion, local, await almacen.obtenerDatosTurno(), false);
      });
      registrando = true;
    });
    acciones.append(registrar);
  }
  const boton = crear('button', 'Cerrar sesión', 'secundario');
  boton.addEventListener('click', () => void cerrarSesionDesdePantalla(boton, resumen));
  acciones.append(boton);
  app.append(encabezado, resumen, residentes, acciones);
  if (navigator.onLine) void cargarTablero(residentes);
  void actualizarEstadoEnvio();
}

async function cargarTablero(contenedor: HTMLElement): Promise<void> {
  contenedor.replaceChildren(crear('p', 'Cargando residentes…', 'cargando'));
  try {
    const residentes = await obtenerResidentes();
    if (!contenedor.isConnected) return;
    contenedor.replaceChildren();
    mostrarVistaResidentes(contenedor, residentes, obtenerFundamentoResidente);
  } catch (error) {
    if (!contenedor.isConnected) return;
    if (error instanceof ErrorAutenticacion) {
      await almacen.borrarSesion();
      mostrarIngreso('Debes ingresar de nuevo');
      return;
    }
    contenedor.replaceChildren();
    mostrarNombresLocales(contenedor, await almacen.obtenerDatosTurno(),
      error instanceof ErrorRed ? 'Sin conexión: los estados requieren conexión.' : 'No se pudo cargar el avance. Intenta de nuevo.');
    const reintentar = crear('button', 'Actualizar avance', 'secundario');
    reintentar.addEventListener('click', () => void cargarTablero(contenedor));
    contenedor.append(reintentar);
  }
}

function mostrarNombresLocales(contenedor: HTMLElement, datos: DatosTurnoLocal | undefined, aviso: string): void {
  const seccion = crear('section', '', 'tablero-residentes');
  seccion.append(crear('h2', 'Residentes'), crear('p', aviso, 'aviso'));
  const lista = crear('ul', '', 'lista-residentes');
  for (const residente of datos?.expedientes ?? []) {
    const fila = crear('li', '', 'residente');
    const insignia = crear('span', residente.iniciales, 'iniciales');
    insignia.style.backgroundColor = residente.color;
    insignia.setAttribute('aria-label', `Color ${residente.color}`);
    fila.append(insignia, crear('span', residente.nombreVisible, 'nombre'));
    lista.append(fila);
  }
  if (!datos?.expedientes.length) lista.append(crear('li', 'No hay datos visibles guardados en este teléfono.', 'residente'));
  seccion.append(lista); contenedor.append(seccion);
}

function mostrarTableroCoordinadora(sesion: SesionLocal): void {
  if (!app) return;
  app.replaceChildren();
  const encabezado = crear('header');
  encabezado.append(crear('h1', 'Hogar'), crear('p', `Hola, ${sesion.cuenta.nombreCompleto}.`, 'subtitulo'));
  const tablero = crear('div', '', 'tablero-contenedor');
  const acciones = crear('section', '', 'acciones');
  mostrarAccionAnulacion(acciones, sesion.cuenta.rol, obtenerResidentes, listarRegistrosDia, anularRegistro, descargarMediciones);
  const salir = crear('button', 'Cerrar sesión', 'secundario');
  salir.addEventListener('click', () => void cerrarSesionDesdePantalla(salir, acciones));
  acciones.append(salir); app.append(encabezado, tablero, acciones);
  void cargarTablero(tablero);
}

async function actualizarEstadoEnvio(): Promise<void> {
  const elemento = estadoEnvio;
  if (!elemento?.isConnected) return;
  const [pendientes, rechazados] = await Promise.all([almacen.obtenerPendientes(), almacen.obtenerRegistrosRechazados()]);
  if (!elemento.isConnected) return;
  elemento.textContent = resumenEnvio(pendientes.length, rechazados.length);
  elemento.disabled = rechazados.length === 0;
}

async function mostrarMotivosRechazo(): Promise<void> {
  const rechazados = await almacen.obtenerRegistrosRechazados();
  const lista = document.querySelector<HTMLElement>('.lista-rechazos');
  if (!lista) return;
  lista.replaceChildren();
  const datos = await almacen.obtenerDatosTurno();
  for (const registro of rechazados) {
    const actividad = (datos?.actividades as Array<{ codigo: string; nombre: string }> | undefined)?.find((item) => item.codigo === registro.actividad)?.nombre ?? registro.actividad;
    const residente = datos?.expedientes.find((item) => item.codigo === registro.expediente)?.nombreVisible ?? registro.expediente;
    const causa = registro.rechazado === 'RECHAZADO_FUERA_DE_VENTANA' ? 'Fuera del horario del turno'
      : registro.rechazado === 'RECHAZADO_VALIDACION' ? 'Datos incompletos o inválidos'
        : registro.rechazado === 'TURNO_RECHAZADO' ? 'El turno no fue aceptado' : 'Motivo no disponible';
    lista.append(crear('li', `${actividad} · ${residente} · ${causa}`));
  }
  lista.hidden = rechazados.length === 0 || !lista.hidden;
}

function formatoHora(iso: string): string {
  return new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
}

function campo(etiqueta: string, control: HTMLElement): HTMLLabelElement {
  const label = crear('label'); label.append(crear('span', etiqueta), control); return label;
}

function crear<K extends keyof HTMLElementTagNameMap>(tag: K, texto = '', clase = ''): HTMLElementTagNameMap[K] {
  const elemento = document.createElement(tag);
  if (texto) elemento.textContent = texto;
  if (clase) elemento.className = clase;
  return elemento;
}

function mensaje(contenedor: HTMLElement, clase: 'aviso' | 'error', texto: string): void {
  borrarMensaje(contenedor);
  const alerta = crear('p', texto, clase); alerta.setAttribute('role', 'status'); contenedor.append(alerta);
}

async function cerrarSesionDesdePantalla(boton: HTMLButtonElement, contenedor: HTMLElement): Promise<void> {
  boton.disabled = true;
  let aviso = '';
  try {
    const pendientes = await contarPendientes();
    const partes: string[] = [];
    if (pendientes.registros === 1) partes.push('Tienes 1 registro sin enviar; se enviará cuando vuelvas a entrar con tu usuario');
    else if (pendientes.registros > 1) partes.push(`Tienes ${pendientes.registros} registros sin enviar; se enviarán cuando vuelvas a entrar con tu usuario`);
    if (pendientes.turnos === 1) partes.push('Tu declaración de turno no se ha enviado; se enviará cuando vuelvas a entrar con tu usuario');
    else if (pendientes.turnos > 1) partes.push(`Tus ${pendientes.turnos} declaraciones de turno no se han enviado; se enviarán cuando vuelvas a entrar con tu usuario`);
    aviso = partes.join(' ');
  } catch { /* Un fallo al contar no impide cerrar la sesión. */ }
  if (aviso) mostrarAlerta(contenedor, aviso);
  try {
    const revocada = await cerrarSesion();
    mostrarIngreso(revocada ? '' : 'La sesión se cerró solo en este teléfono.', aviso);
  } catch (error) {
    if (error instanceof ErrorRed) {
      try {
        await almacen.borrarSesion();
        mostrarIngreso('La sesión se cerró solo en este teléfono.', aviso);
      } catch {
        boton.disabled = false;
        mostrarAlerta(contenedor, 'No se pudo cerrar sesión en este teléfono.');
      }
      return;
    }
    boton.disabled = false;
    mostrarAlerta(contenedor, 'No se pudo cerrar sesión.');
  }
}

function mostrarAlerta(contenedor: HTMLElement, texto: string): void {
  contenedor.querySelector('[data-aviso-pendientes]')?.remove();
  const alerta = crear('p', texto, 'aviso');
  alerta.setAttribute('role', 'alert');
  alerta.dataset.avisoPendientes = 'true';
  contenedor.append(alerta);
}

function borrarMensaje(contenedor: HTMLElement): void {
  contenedor.querySelectorAll('.aviso, .error').forEach((elemento) => elemento.remove());
}
