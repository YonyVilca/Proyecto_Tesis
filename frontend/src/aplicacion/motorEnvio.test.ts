import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AlmacenLocal, type TurnoLocal } from '../infraestructura/almacenLocal';
import type { RegistroDatos } from '../dominio/registro';
import { MotorEnvio } from './motorEnvio';
import { ErrorAutenticacion } from '../infraestructura/api';

const turno: TurnoLocal = { codigo: 'turno-sintetico', cuenta: 'CUI-01', tipo: 'M', declaradoEn: '2026-03-02T08:30:00-05:00', encadenados: [],
  inicioVentana: '2026-03-02T07:00:00-05:00', finVentana: '2026-03-02T13:00:00-05:00', pendiente: true };

describe('MotorEnvio (AD-05, RF-29, RF-32)', () => {
  let almacen: AlmacenLocal;
  let numeroDb = 0;
  beforeEach(async () => {
    almacen = new AlmacenLocal(`motor-test-${numeroDb++}`);
    await almacen.guardarSesion({ token: 'token-1', cuenta: { codigo: 'CUI-01', nombreCompleto: 'Cuidador Uno', rol: 'CUIDADOR' } });
    await almacen.guardarTurno(turno);
  });

  it('conserva el turno pendiente cuando no hay red y lo reenvía una sola vez al volver', async () => {
    const enviarTurno = vi.fn().mockRejectedValueOnce(new Error('sin red')).mockResolvedValueOnce('ACEPTADO');
    const datos = { expedientes: [], actividadesResidente: [], actividades: [], escala: {}, ultimosRegistros: [] };
    const obtenerDatos = vi.fn().mockResolvedValue(datos);
    const motor = new MotorEnvio(almacen, { enviarTurno, obtenerDatos });
    await motor.enviarPendientes();
    expect(await almacen.obtenerTurnosPendientes()).toHaveLength(1);
    await Promise.all([motor.enviarPendientes(), motor.enviarPendientes()]);
    expect(enviarTurno).toHaveBeenCalledTimes(2);
    expect(obtenerDatos).toHaveBeenCalledOnce();
    expect(await almacen.obtenerTurnosPendientes()).toHaveLength(0);
    expect(await almacen.obtenerDatosTurno()).toEqual(datos);
  });

  it('espera al turno y marca enviado un reintento DUPLICADO', async () => {
    const registro: RegistroDatos = { codigo: 'registro-sintetico', cuenta: 'CUI-01', turno: turno.codigo, expediente: 'exp-sintetico', actividad: 'ACT-1', versionPlantilla: 1,
      inicioCaptura: '2026-03-02T09:00:00-05:00', finCaptura: '2026-03-02T09:01:00-05:00', origen: 'TACTIL', oportunidad: true,
      noQuiso: false, nivel: 'NIVEL-1', pasos: [{ orden: 1, cumplido: true }], camposModificados: [], pendiente: true };
    await almacen.guardarRegistro(registro);
    const enviarRegistro = vi.fn().mockResolvedValue('DUPLICADO');
    const enviarTurno = vi.fn().mockRejectedValueOnce(new Error('sin red')).mockResolvedValueOnce('ACEPTADO');
    const motor = new MotorEnvio(almacen, { enviarTurno,
      obtenerDatos: vi.fn().mockResolvedValue({ expedientes: [], actividadesResidente: [], actividades: [], escala: {}, ultimosRegistros: [] }), enviarRegistro });
    await motor.enviarPendientes();
    expect(enviarRegistro).not.toHaveBeenCalled();
    expect(await almacen.obtenerPendientes()).toHaveLength(1);
    await motor.enviarPendientes();
    expect(enviarRegistro).toHaveBeenCalledOnce();
    expect(await almacen.obtenerPendientes()).toHaveLength(0);
  });

  it('conserva el registro ante un corte de red y acepta DUPLICADO al reintentar', async () => {
    const registro: RegistroDatos = { codigo: 'registro-sintetico-2', cuenta: 'CUI-01', turno: turno.codigo, expediente: 'exp-sintetico', actividad: 'ACT-1', versionPlantilla: 1,
      inicioCaptura: '2026-03-02T09:00:00-05:00', finCaptura: '2026-03-02T09:01:00-05:00', origen: 'TACTIL', oportunidad: true,
      noQuiso: false, nivel: 'NIVEL-1', pasos: [{ orden: 1, cumplido: true }], camposModificados: [], pendiente: true };
    await almacen.marcarTurnoEnviado(turno.codigo);
    await almacen.guardarRegistro(registro);
    const enviarRegistro = vi.fn().mockRejectedValueOnce(new Error('corte de red')).mockResolvedValueOnce('DUPLICADO');
    const motor = new MotorEnvio(almacen, { enviarTurno: vi.fn(), obtenerDatos: vi.fn(), enviarRegistro });
    await motor.enviarPendientes();
    expect(await almacen.obtenerPendientes()).toHaveLength(1);
    await motor.enviarPendientes();
    expect(enviarRegistro).toHaveBeenCalledTimes(2);
    expect(await almacen.obtenerPendientes()).toHaveLength(0);
  });

  it('envía registros por inicio de captura y deja visible el rechazo terminal', async () => {
    await almacen.marcarTurnoEnviado(turno.codigo);
    const registro = (codigo: string, inicioCaptura: string): RegistroDatos => ({ codigo, cuenta: 'CUI-01', turno: turno.codigo, expediente: 'exp-sintetico', actividad: 'ACT-1', versionPlantilla: 1,
      inicioCaptura, finCaptura: inicioCaptura, origen: 'TACTIL', oportunidad: true, noQuiso: false, nivel: 'NIVEL-1',
      pasos: [{ orden: 1, cumplido: true }], camposModificados: [], pendiente: true });
    const segundo = registro('registro-segundo', '2026-03-02T09:02:00-05:00');
    const primero = registro('registro-primero', '2026-03-02T09:01:00-05:00');
    await almacen.guardarRegistro(segundo); await almacen.guardarRegistro(primero);
    const enviarRegistro = vi.fn().mockResolvedValueOnce('RECHAZADO_FUERA_DE_VENTANA').mockResolvedValueOnce('ACEPTADO');
    const motor = new MotorEnvio(almacen, { enviarTurno: vi.fn(), obtenerDatos: vi.fn(), enviarRegistro });
    await motor.enviarPendientes();
    expect(enviarRegistro.mock.calls.map(([r]) => r.codigo)).toEqual([primero.codigo, segundo.codigo]);
    expect(await almacen.obtenerPendientes()).toHaveLength(0);
    expect((await almacen.obtenerRegistrosRechazados())[0]).toMatchObject({ codigo: primero.codigo, rechazado: 'RECHAZADO_FUERA_DE_VENTANA' });
  });

  it('ante RECHAZADO_SIN_TURNO reenvía el turno y luego el registro', async () => {
    await almacen.marcarTurnoEnviado(turno.codigo);
    const registro: RegistroDatos = { codigo:'registro-sin-turno',cuenta:'CUI-01',turno:turno.codigo,expediente:'exp-sintetico',actividad:'ACT-1',versionPlantilla:1,
      inicioCaptura:'2026-03-02T09:00:00-05:00',finCaptura:'2026-03-02T09:01:00-05:00',origen:'TACTIL',oportunidad:true,noQuiso:false,nivel:'NIVEL-1',pasos:[{orden:1,cumplido:true}],camposModificados:[],pendiente:true };
    await almacen.guardarRegistro(registro);
    const enviarTurno=vi.fn().mockResolvedValue('ACEPTADO'); const enviarRegistro=vi.fn().mockResolvedValueOnce('RECHAZADO_SIN_TURNO').mockResolvedValueOnce('ACEPTADO');
    const motor=new MotorEnvio(almacen,{enviarTurno,obtenerDatos:vi.fn().mockResolvedValue({expedientes:[],actividadesResidente:[],actividades:[],escala:{},ultimosRegistros:[]}),enviarRegistro});
    await motor.enviarPendientes(); expect(await almacen.obtenerPendientes()).toHaveLength(1);
    await motor.enviarPendientes(); expect(enviarTurno).toHaveBeenCalledOnce(); expect(await almacen.obtenerPendientes()).toHaveLength(0);
  });

  it('mueve los registros a rechazados cuando el turno se rechaza', async () => {
    const registro: RegistroDatos = { codigo:'registro-turno-rechazado',cuenta:'CUI-01',turno:turno.codigo,expediente:'exp-sintetico',actividad:'ACT-1',versionPlantilla:1,
      inicioCaptura:'2026-03-02T09:00:00-05:00',finCaptura:'2026-03-02T09:01:00-05:00',origen:'TACTIL',oportunidad:false,motivoSinOportunidad:'FALTAN_RECURSOS',noQuiso:false,pasos:[],camposModificados:[],pendiente:true };
    await almacen.guardarRegistro(registro);
    const motor=new MotorEnvio(almacen,{enviarTurno:vi.fn().mockResolvedValue('RECHAZADO_VALIDACION'),obtenerDatos:vi.fn(),enviarRegistro:vi.fn()});
    await motor.enviarPendientes(); expect((await almacen.obtenerRegistrosRechazados())[0]).toMatchObject({codigo:registro.codigo,rechazado:'TURNO_RECHAZADO'});
  });

  it('detiene la pasada al expirar la sesión y conserva los pendientes', async () => {
    const enviarTurno=vi.fn().mockRejectedValue(new ErrorAutenticacion());
    const motor=new MotorEnvio(almacen,{enviarTurno,obtenerDatos:vi.fn()});
    await expect(motor.enviarPendientes()).rejects.toBeInstanceOf(ErrorAutenticacion);
    expect(await almacen.obtenerTurnosPendientes()).toHaveLength(1);
  });

  it('no envía pendientes de la primera cuenta bajo la sesión de la segunda y los recupera al volver', async () => {
    const registro: RegistroDatos = { codigo: 'registro-cambio-cuenta', cuenta: 'CUI-01', turno: turno.codigo,
      expediente: 'exp-sintetico', actividad: 'ACT-1', versionPlantilla: 1, inicioCaptura: '2026-03-02T09:00:00-05:00',
      finCaptura: '2026-03-02T09:01:00-05:00', origen: 'TACTIL', oportunidad: true, noQuiso: false,
      nivel: 'NIVEL-1', pasos: [{ orden: 1, cumplido: true }], camposModificados: [], pendiente: true };
    await almacen.marcarTurnoEnviado(turno.codigo);
    await almacen.guardarRegistro(registro);
    await almacen.borrarSesion();
    await almacen.guardarSesion({ token: 'token-2', cuenta: { codigo: 'CUI-02', nombreCompleto: 'Cuidador Dos', rol: 'CUIDADOR' } });
    expect(await almacen.obtenerTurnoVigente(new Date('2026-03-02T10:00:00-05:00'))).toBeUndefined();
    const enviarTurno = vi.fn().mockResolvedValue('ACEPTADO');
    const enviarRegistro = vi.fn().mockResolvedValue('ACEPTADO');
    const motor = new MotorEnvio(almacen, { enviarTurno, enviarRegistro, obtenerDatos: vi.fn() });
    await motor.enviarPendientes();
    expect(enviarTurno).not.toHaveBeenCalled();
    expect(enviarRegistro).not.toHaveBeenCalled();
    await almacen.borrarSesion();
    await almacen.guardarSesion({ token: 'token-1', cuenta: { codigo: 'CUI-01', nombreCompleto: 'Cuidador Uno', rol: 'CUIDADOR' } });
    expect(await almacen.obtenerTurnoVigente(new Date('2026-03-02T10:00:00-05:00'))).toMatchObject({ ...turno, pendiente: false });
    await motor.enviarPendientes();
    expect(enviarRegistro).toHaveBeenCalledOnce();
    expect(enviarRegistro).toHaveBeenCalledWith(expect.objectContaining({ cuenta: 'CUI-01' }));
  });
});
