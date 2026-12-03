package pe.hogar.integracion;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.junit.jupiter.api.Assertions.assertFalse;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDateTime;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import pe.hogar.dominio.registro.TipoTurno;
import pe.hogar.dominio.registro.TurnoDeclarado;
import pe.hogar.dominio.residentes.CuentaAcceso;
import pe.hogar.dominio.residentes.Rol;

/** Verifica tarjetas privadas, roles autorizados y consulta del fundamento (RF-53, RF-99, RF-100). */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
@Transactional
@Import(ResidentesTest.RelojFijo.class)
class ResidentesTest {
    private static final ZoneId LIMA = ZoneId.of("America/Lima");
    private static final LocalDate FECHA_CORTE = LocalDate.of(2026, 11, 15);
    private static final UUID TURNO_SINTETICO = UUID.fromString("00000000-0000-0000-0000-000000000401");
    private static final UUID REGISTRO_SINTETICO = UUID.fromString("00000000-0000-0000-0000-000000000301");
    private static final CuentaAcceso CUENTA_SINTETICA = new CuentaAcceso("CUI-01", "Cuidador Uno", "cuidador1",
            "hash-sintetico", Rol.CUIDADOR, true);
    @Container @ServiceConnection
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    private final ObjectMapper json = new ObjectMapper();

    @BeforeEach
    void prepararParametrosSinteticos() {
        jdbc.update("DELETE FROM registro.registro WHERE id=?", REGISTRO_SINTETICO);
        jdbc.update("DELETE FROM registro.turno_declarado WHERE id=?", TURNO_SINTETICO);
        insertarParametro("analisis.ventana_n", 10);
        insertarParametro("analisis.minimo_registros", 5);
        insertarParametro("analisis.criterio_dominio", 3);
        insertarParametro("analisis.umbral_cobertura", 0.6);
        insertarParametro("analisis.sin_oportunidad_minimo", 3);
        insertarParametro("analisis.sin_oportunidad_proporcion", 0.3);
        insertarParametro("analisis.ventana_negativas_dias", 7);
    }

    @Test
    void requiereSesionYPermiteConsultarConAmbosRolesSinAtributosRestringidos() throws Exception {
        mvc.perform(get("/api/residentes")).andExpect(status().isUnauthorized());

        String cuidador = iniciar("cuidador1");
        String respuesta = mvc.perform(get("/api/residentes").header("Authorization", "Bearer " + cuidador))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].nombreVisible").value("Ernesto Quispe"))
                .andExpect(jsonPath("$[0].iniciales").exists()).andExpect(jsonPath("$[0].color").exists())
                .andReturn().getResponse().getContentAsString();
        assertFalse(respuesta.contains("diagnostico"));
        assertFalse(respuesta.contains("dni"));
        assertFalse(respuesta.contains("telefono"));

        String coordinadora = iniciar("coordinadora");
        mvc.perform(get("/api/residentes").header("Authorization", "Bearer " + coordinadora))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].nombreVisible").value("Ernesto Quispe"));
    }

    @Test
    void cuidadorAutenticadoRecibeLasTarjetasDeLosTresResidentesSinteticos() throws Exception {
        String token = iniciar("cuidador1");

        mvc.perform(get("/api/residentes").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].codigo").value("00000000-0000-0000-0000-000000000001"))
                .andExpect(jsonPath("$[1].codigo").value("00000000-0000-0000-0000-000000000002"))
                .andExpect(jsonPath("$[2].codigo").value("00000000-0000-0000-0000-000000000003"))
                .andExpect(jsonPath("$.length()").value(3));
    }

    @Test
    void devuelveFundamentoYRegistrosOrigenParaLaActividadSeleccionada() throws Exception {
        String token = iniciar("cuidador1");
        JsonNode tarjetas = json.readTree(mvc.perform(get("/api/residentes")
                .header("Authorization", "Bearer " + token)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        JsonNode residente = tarjetas.get(0);
        JsonNode actividad = residente.get("actividades").get(0);

        mvc.perform(get("/api/residentes/{codigo}/actividades/{actividad}/fundamento",
                        residente.get("codigo").asText(), actividad.get("codigo").asText())
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andExpect(jsonPath("$.regla").value("RB-08 datos suficientes"))
                .andExpect(jsonPath("$.umbral").value(0.6)).andExpect(jsonPath("$.texto").isNotEmpty())
                .andExpect(jsonPath("$.registrosOrigen").isArray());
    }

    @Test
    void reconstruyeRegistroConfirmadoYSusPasosComoOrigenDelFundamento() throws Exception {
        insertarRegistroConPasos();
        String token = iniciar("cuidador1");

        mvc.perform(get("/api/residentes/{codigo}/actividades/A-02/fundamento",
                        "00000000-0000-0000-0000-000000000001")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andExpect(jsonPath("$.regla").value("RB-08 datos suficientes"))
                .andExpect(jsonPath("$.registrosOrigen[0].codigo").value(REGISTRO_SINTETICO.toString()))
                .andExpect(jsonPath("$.registrosOrigen[0].nivelApoyo").value("Apoyo verbal"))
                .andExpect(jsonPath("$.registrosOrigen[0].pasos.length()").value(6));
    }

    @Test
    void indicadoresDelEndpointAislanRegistrosDeCadaActividad() throws Exception {
        LocalDate hoy = FECHA_CORTE;
        UUID turno = UUID.fromString("00000000-0000-0000-0000-000000000402");
        insertarActividadEventoYPlan(hoy.withDayOfMonth(1));
        jdbc.update("UPDATE residentes.actividad_residente ar SET estado='MANTENIMIENTO' "
                        + "FROM catalogo.actividad a WHERE ar.actividad_id=a.id AND a.codigo='A-02' "
                        + "AND ar.expediente_id=?", UUID.fromString("00000000-0000-0000-0000-000000000001"));
        insertarTurno(turno);
        for (int i = 0; i < 5; i++) {
            UUID codigo = UUID.fromString("00000000-0000-0000-0000-00000000041" + i);
            insertarRegistroPasosCompleto(codigo, turno, i);
        }
        UUID registroEvento = UUID.fromString("00000000-0000-0000-0000-000000000420");
        insertarRegistroEvento(registroEvento, turno);

        String token = iniciar("cuidador1");
        JsonNode residentes = json.readTree(mvc.perform(get("/api/residentes")
                .header("Authorization", "Bearer " + token)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        JsonNode residente = null;
        for (JsonNode tarjeta : residentes) {
            if (tarjeta.get("codigo").asText().equals("00000000-0000-0000-0000-000000000001")) {
                residente = tarjeta;
                break;
            }
        }
        org.junit.jupiter.api.Assertions.assertNotNull(residente);
        JsonNode pasos = null;
        JsonNode evento = null;
        for (JsonNode actividad : residente.get("actividades")) {
            if (actividad.get("codigo").asText().equals("A-02")) pasos = actividad;
            if (actividad.get("codigo").asText().equals("B-08")) evento = actividad;
        }
        org.junit.jupiter.api.Assertions.assertNotNull(pasos);
        org.junit.jupiter.api.Assertions.assertNotNull(evento);
        org.junit.jupiter.api.Assertions.assertEquals("DOMINA", pasos.get("estado").asText());
        org.junit.jupiter.api.Assertions.assertEquals("SIN_DATOS", evento.get("estado").asText());

        mvc.perform(get("/api/residentes/{codigo}/actividades/B-08/fundamento",
                        "00000000-0000-0000-0000-000000000001")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.registrosOrigen.length()").value(1))
                .andExpect(jsonPath("$.registrosOrigen[0].codigo").value(registroEvento.toString()));
    }

    private String iniciar(String usuario) throws Exception {
        String cuerpo = mvc.perform(post("/api/sesiones").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"usuario\":\"" + usuario + "\",\"contrasena\":\"desarrollo123\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return json.readTree(cuerpo).get("token").asText();
    }

    private void insertarParametro(String clave, double valor) {
        jdbc.update("INSERT INTO comun.parametro(id,clave,valor,descripcion) VALUES (gen_random_uuid(),?,?,?) "
                        + "ON CONFLICT (clave) DO UPDATE SET valor=EXCLUDED.valor, vigencia_desde=now()",
                clave, valor, "Parámetro sintético para pruebas OT-09A");
    }

    private void insertarRegistroConPasos() {
        LocalDateTime inicio = FECHA_CORTE.atTime(11, 50);
        TipoTurno tipo = TurnoDeclarado.sugerirTipo(inicio);
        TurnoDeclarado turno = new TurnoDeclarado(TURNO_SINTETICO, tipo, CUENTA_SINTETICA, inicio);
        var declaracion = turno.getDeclaradoEn().atZone(LIMA).toOffsetDateTime();
        var inicioTurno = turno.getInicioVentana().atZone(LIMA).toOffsetDateTime();
        var finTurno = turno.getFinVentana().atZone(LIMA).toOffsetDateTime();
        var marca = inicio.atZone(LIMA).toOffsetDateTime();
        jdbc.update("INSERT INTO registro.turno_declarado(id,cuenta_id,tipo,declarado_en,inicio_ventana,fin_ventana) "
                        + "SELECT ?,c.id,?::comun.tipo_turno,?,?,? FROM residentes.cuenta_acceso c WHERE c.codigo='CUI-01'",
                TURNO_SINTETICO, tipo.name(), declaracion, inicioTurno, finTurno);
        jdbc.update("INSERT INTO registro.registro(id,modalidad,expediente_id,actividad_id,plantilla_id,cuenta_id,"
                        + "turno_id,nivel_apoyo_id,fecha_hora,inicio_captura,fin_captura,estado,origen,oportunidad,"
                        + "no_quiso,secuencia_correcta) SELECT ?,'PASOS',e.id,a.id,pp.id,c.id,?,n.id,?,?,?,"
                        + "'CONFIRMADO','TACTIL','SI',FALSE,TRUE FROM residentes.expediente e "
                        + "JOIN catalogo.actividad a ON a.codigo='A-02' "
                        + "JOIN catalogo.plantilla_pasos pp ON pp.actividad_id=a.id AND pp.version=1 "
                        + "JOIN residentes.cuenta_acceso c ON c.codigo='CUI-01' "
                        + "JOIN catalogo.nivel_apoyo n ON n.codigo='VERBAL' "
                        + "JOIN catalogo.escala_apoyo es ON es.id=n.escala_id AND es.vigente=TRUE "
                        + "WHERE e.id=?",
                REGISTRO_SINTETICO, TURNO_SINTETICO, marca, marca, marca,
                UUID.fromString("00000000-0000-0000-0000-000000000001"));
        jdbc.update("INSERT INTO registro.registro_paso(registro_id,plantilla_id,orden,cumplido) "
                        + "SELECT ?,pp.id,p.orden,FALSE FROM catalogo.paso p "
                        + "JOIN catalogo.plantilla_pasos pp ON pp.id=p.plantilla_id "
                        + "JOIN catalogo.actividad a ON a.id=pp.actividad_id "
                        + "WHERE a.codigo='A-02' AND pp.version=1",
                REGISTRO_SINTETICO);
    }

    private void insertarActividadEventoYPlan(LocalDate desde) {
        jdbc.update("INSERT INTO catalogo.actividad(subgrupo_id,codigo,nombre,modalidad,banda) "
                        + "SELECT id,'B-08','Evento sintético','EVENTO','ESPORADICA' FROM catalogo.subgrupo "
                        + "WHERE codigo='A1' ON CONFLICT (codigo) DO NOTHING");
        jdbc.update("INSERT INTO residentes.actividad_residente(id,expediente_id,actividad_id,estado,vigencia_desde) "
                        + "SELECT gen_random_uuid(),e.id,a.id,'MANTENIMIENTO',? FROM residentes.expediente e "
                        + "JOIN catalogo.actividad a ON a.codigo='B-08' WHERE e.id=?",
                desde, UUID.fromString("00000000-0000-0000-0000-000000000001"));
    }

    private void insertarTurno(UUID turno) {
        LocalDateTime inicio = FECHA_CORTE.atTime(11, 50);
        TipoTurno tipo = TurnoDeclarado.sugerirTipo(inicio);
        TurnoDeclarado declarado = new TurnoDeclarado(turno, tipo, CUENTA_SINTETICA, inicio);
        jdbc.update("INSERT INTO registro.turno_declarado(id,cuenta_id,tipo,declarado_en,inicio_ventana,fin_ventana) "
                        + "SELECT ?,c.id,?::comun.tipo_turno,?,?,? FROM residentes.cuenta_acceso c WHERE c.codigo='CUI-01'",
                turno, tipo.name(), declarado.getDeclaradoEn().atZone(LIMA).toOffsetDateTime(),
                declarado.getInicioVentana().atZone(LIMA).toOffsetDateTime(),
                declarado.getFinVentana().atZone(LIMA).toOffsetDateTime());
    }

    private void insertarRegistroPasosCompleto(UUID codigo, UUID turno, int secuencia) {
        LocalDateTime fecha = FECHA_CORTE.atTime(11, 52).plusSeconds(secuencia * 20L);
        var marca = fecha.atZone(LIMA).toOffsetDateTime();
        jdbc.update("INSERT INTO registro.registro(id,modalidad,expediente_id,actividad_id,plantilla_id,cuenta_id,"
                        + "turno_id,nivel_apoyo_id,fecha_hora,inicio_captura,fin_captura,estado,origen,oportunidad,"
                        + "no_quiso,secuencia_correcta) SELECT ?,'PASOS',e.id,a.id,pp.id,c.id,?,n.id,?,?,?,"
                        + "'CONFIRMADO','TACTIL','SI',FALSE,TRUE FROM residentes.expediente e "
                        + "JOIN catalogo.actividad a ON a.codigo='A-02' "
                        + "JOIN catalogo.plantilla_pasos pp ON pp.actividad_id=a.id AND pp.version=1 "
                        + "JOIN residentes.cuenta_acceso c ON c.codigo='CUI-01' "
                        + "JOIN catalogo.nivel_apoyo n ON n.codigo='INDEPENDIENTE' "
                        + "JOIN catalogo.escala_apoyo es ON es.id=n.escala_id AND es.vigente=TRUE WHERE e.id=?",
                codigo, turno, marca, marca, marca, UUID.fromString("00000000-0000-0000-0000-000000000001"));
        jdbc.update("INSERT INTO registro.registro_paso(registro_id,plantilla_id,orden,cumplido) "
                        + "SELECT ?,pp.id,p.orden,TRUE FROM catalogo.paso p "
                        + "JOIN catalogo.plantilla_pasos pp ON pp.id=p.plantilla_id "
                        + "JOIN catalogo.actividad a ON a.id=pp.actividad_id "
                        + "WHERE a.codigo='A-02' AND pp.version=1", codigo);
    }

    private void insertarRegistroEvento(UUID codigo, UUID turno) {
        LocalDateTime fecha = FECHA_CORTE.atTime(11, 56);
        var marca = fecha.atZone(LIMA).toOffsetDateTime();
        jdbc.update("INSERT INTO registro.registro(id,modalidad,expediente_id,actividad_id,cuenta_id,turno_id,"
                        + "nivel_apoyo_id,fecha_hora,inicio_captura,fin_captura,estado,origen,oportunidad,no_quiso,participo) "
                        + "SELECT ?,'EVENTO',e.id,a.id,c.id,?,n.id,?,?,?,'CONFIRMADO','TACTIL','SI',FALSE,TRUE "
                        + "FROM residentes.expediente e JOIN catalogo.actividad a ON a.codigo='B-08' "
                        + "JOIN residentes.cuenta_acceso c ON c.codigo='CUI-01' "
                        + "JOIN catalogo.nivel_apoyo n ON n.codigo='INDEPENDIENTE' "
                        + "JOIN catalogo.escala_apoyo es ON es.id=n.escala_id AND es.vigente=TRUE WHERE e.id=?",
                codigo, turno, marca, marca, marca, UUID.fromString("00000000-0000-0000-0000-000000000001"));
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class RelojFijo {
        @Bean @Primary Clock relojPrueba() {
            return Clock.fixed(Instant.parse("2026-11-15T17:00:00Z"), LIMA);
        }
    }
}
