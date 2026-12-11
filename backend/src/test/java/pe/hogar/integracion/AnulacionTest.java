package pe.hogar.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDateTime;
import java.time.LocalDate;
import java.time.ZoneId;
import java.nio.charset.StandardCharsets;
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
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import pe.hogar.dominio.registro.TipoTurno;
import pe.hogar.dominio.registro.TurnoDeclarado;
import pe.hogar.dominio.residentes.CuentaAcceso;
import pe.hogar.dominio.residentes.Rol;

/** Casos de anulación y bitácora atómica (RF-03, RF-94, RNF-24, AD-07, SD-06). */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
@Import(ResidentesTest.RelojFijo.class)
class AnulacionTest {
    private static final ZoneId LIMA = ZoneId.of("America/Lima");
    private static final LocalDate FECHA_CORTE = LocalDate.of(2026, 11, 15);
    private static final UUID EXPEDIENTE = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static final UUID TURNO = UUID.fromString("00000000-0000-0000-0000-000000000811");
    private static final UUID REGISTRO = UUID.fromString("00000000-0000-0000-0000-000000000812");
    @Container @ServiceConnection
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    private final ObjectMapper json = new ObjectMapper();

    @BeforeEach void prepararRegistroSintetico() {
        jdbc.execute("DROP TRIGGER IF EXISTS trg_test_falla_bitacora ON comun.bitacora");
        jdbc.execute("DROP TRIGGER IF EXISTS trg_test_desaparece_autor ON registro.registro");
        jdbc.execute("DROP FUNCTION IF EXISTS comun.test_falla_bitacora()");
        jdbc.execute("DROP FUNCTION IF EXISTS comun.test_desaparece_autor()");
        jdbc.update("DELETE FROM comun.bitacora WHERE identificador_entidad=?", REGISTRO);
        jdbc.update("DELETE FROM registro.registro_paso WHERE registro_id=?", REGISTRO);
        jdbc.update("DELETE FROM registro.registro WHERE id=?", REGISTRO);
        jdbc.update("DELETE FROM registro.turno_declarado WHERE id=?", TURNO);
        insertarParametro("analisis.ventana_n", 10);
        insertarParametro("analisis.minimo_registros", 5);
        insertarParametro("analisis.criterio_dominio", 3);
        insertarParametro("analisis.umbral_cobertura", 0.6);
        insertarParametro("analisis.sin_oportunidad_minimo", 3);
        insertarParametro("analisis.sin_oportunidad_proporcion", 0.3);
        insertarParametro("analisis.ventana_negativas_dias", 7);
        LocalDateTime inicio = FECHA_CORTE.atTime(11, 50);
        CuentaAcceso cuenta = new CuentaAcceso("CUI-01", "Cuidador Uno", "cuidador1", "hash", Rol.CUIDADOR, true);
        TurnoDeclarado turno = new TurnoDeclarado(TURNO, TurnoDeclarado.sugerirTipo(inicio), cuenta, inicio);
        var declarado = turno.getDeclaradoEn().atZone(LIMA).toOffsetDateTime();
        jdbc.update("INSERT INTO registro.turno_declarado(id,cuenta_id,tipo,declarado_en,inicio_ventana,fin_ventana) "
                + "SELECT ?,c.id,?::comun.tipo_turno,?,?,? FROM residentes.cuenta_acceso c WHERE c.codigo='CUI-01'",
                TURNO, turno.getTipo().name(), declarado, turno.getInicioVentana().atZone(LIMA).toOffsetDateTime(),
                turno.getFinVentana().atZone(LIMA).toOffsetDateTime());
        jdbc.update("INSERT INTO registro.registro(id,modalidad,expediente_id,actividad_id,plantilla_id,cuenta_id,turno_id,"
                + "fecha_hora,inicio_captura,fin_captura,estado,origen,oportunidad,motivo_sin_oportunidad,no_quiso,secuencia_correcta) "
                + "SELECT ?, 'PASOS', e.id,a.id,p.id,c.id,?,?,?,?,'CONFIRMADO','TACTIL','NO','FALTAN_RECURSOS',FALSE,TRUE "
                + "FROM residentes.expediente e JOIN catalogo.actividad a ON a.codigo='A-02' "
                + "JOIN catalogo.plantilla_pasos p ON p.actividad_id=a.id AND p.version=1 "
                + "JOIN residentes.cuenta_acceso c ON c.codigo='CUI-01' WHERE e.id=?",
                REGISTRO, TURNO, inicio.atZone(LIMA).toOffsetDateTime(), inicio.atZone(LIMA).toOffsetDateTime(),
                inicio.atZone(LIMA).toOffsetDateTime(), EXPEDIENTE);
    }

    @Test void coordinadoraAnulaYAsientaBitacoraYElIndicadorNoIncluyeElRegistro() throws Exception {
        String token = iniciar("coordinadora");
        mvc.perform(get("/api/residentes/{codigo}/registros", EXPEDIENTE).param("fecha", FECHA_CORTE.toString())
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].actividad").value(
                        jdbc.queryForObject("SELECT nombre FROM catalogo.actividad WHERE codigo='A-02'", String.class)))
                .andExpect(jsonPath("$[0].autor").value("Cuidador Uno"))
                .andExpect(jsonPath("$[0].estado").value("CONFIRMADO"));
        mvc.perform(post("/api/registros/{codigo}/anulacion", REGISTRO).header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"motivo\":\"Captura duplicada\"}"))
                .andExpect(status().isNoContent());
        assertEquals("ANULADO", jdbc.queryForObject("SELECT estado::text FROM registro.registro WHERE id=?", String.class, REGISTRO));
        assertEquals("Captura duplicada", jdbc.queryForObject("SELECT motivo_anulacion FROM registro.registro WHERE id=?", String.class, REGISTRO));
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM comun.bitacora WHERE tipo_entidad='REGISTRO' AND identificador_entidad=? "
                + "AND campo='estado' AND valor_anterior='CONFIRMADO' AND valor_nuevo='ANULADO' AND motivo='Captura duplicada' "
                + "AND autor_id=(SELECT id FROM residentes.cuenta_acceso WHERE codigo='COO-01')", Integer.class, REGISTRO));
        mvc.perform(get("/api/residentes/{codigo}/actividades/A-02/fundamento", EXPEDIENTE)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andExpect(jsonPath("$.registrosOrigen").isEmpty());
        JsonNode tarjetas = json.readTree(mvc.perform(get("/api/residentes").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        JsonNode residente = null;
        for (JsonNode tarjeta : tarjetas) if (EXPEDIENTE.toString().equals(tarjeta.path("codigo").asText())) residente = tarjeta;
        org.junit.jupiter.api.Assertions.assertNotNull(residente);
        JsonNode actividadA02 = null;
        for (JsonNode actividad : residente.path("actividades")) if ("A-02".equals(actividad.path("codigo").asText())) actividadA02 = actividad;
        org.junit.jupiter.api.Assertions.assertNotNull(actividadA02);
    }

    @Test void cuidadorRecibe403YMotivoVacio400() throws Exception {
        String cuidador = iniciar("cuidador1");
        mvc.perform(post("/api/registros/{codigo}/anulacion", REGISTRO).header("Authorization", "Bearer " + cuidador)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"motivo\":\"Motivo\"}"))
                .andExpect(status().isForbidden());
        String coordinadora = iniciar("coordinadora");
        mvc.perform(post("/api/registros/{codigo}/anulacion", REGISTRO).header("Authorization", "Bearer " + coordinadora)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"motivo\":\"   \"}"))
                .andExpect(status().isBadRequest());
    }

    @Test void unaSegundaAnulacionResponde409() throws Exception {
        String token = iniciar("coordinadora");
        anular(token, "Motivo inicial").andExpect(status().isNoContent());
        anular(token, "Otro motivo").andExpect(status().isConflict());
    }

    @Test void falloAlInsertarBitacoraRevierteLaAnulacion() throws Exception {
        jdbc.execute("CREATE FUNCTION comun.test_falla_bitacora() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fallo simulado'; END $$");
        jdbc.execute("CREATE TRIGGER trg_test_falla_bitacora BEFORE INSERT ON comun.bitacora FOR EACH ROW EXECUTE FUNCTION comun.test_falla_bitacora()");
        String token = iniciar("coordinadora");
        assertThrows(Exception.class, () -> mvc.perform(post("/api/registros/{codigo}/anulacion", REGISTRO)
                .header("Authorization", "Bearer " + token).contentType(MediaType.APPLICATION_JSON)
                .content("{\"motivo\":\"Fallo\"}")));
        assertEquals("CONFIRMADO", jdbc.queryForObject("SELECT estado::text FROM registro.registro WHERE id=?", String.class, REGISTRO));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM comun.bitacora WHERE identificador_entidad=?", Integer.class, REGISTRO));
    }

    @Test void cuentaCoordinadoraInexistenteRevierteLaAnulacionSinAsiento() throws Exception {
        String token = iniciar("coordinadora");
        jdbc.execute("CREATE FUNCTION comun.test_desaparece_autor() RETURNS trigger LANGUAGE plpgsql AS $$ "
                + "BEGIN UPDATE residentes.cuenta_acceso SET codigo='COO-X' WHERE codigo='COO-01'; RETURN NEW; END $$");
        jdbc.execute("CREATE TRIGGER trg_test_desaparece_autor BEFORE UPDATE ON registro.registro "
                + "FOR EACH ROW WHEN (NEW.estado='ANULADO') EXECUTE FUNCTION comun.test_desaparece_autor()");
        try {
            assertThrows(Exception.class, () -> anular(token, "Cuenta inexistente").andReturn());
            assertEquals("CONFIRMADO", jdbc.queryForObject("SELECT estado::text FROM registro.registro WHERE id=?", String.class, REGISTRO));
            assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM comun.bitacora WHERE identificador_entidad=?", Integer.class, REGISTRO));
        } finally {
            jdbc.execute("DROP TRIGGER IF EXISTS trg_test_desaparece_autor ON registro.registro");
            jdbc.execute("DROP FUNCTION IF EXISTS comun.test_desaparece_autor()");
        }
    }

    @Test void coordinadoraDescargaCsvConCuidadorYCuidadorRecibe403() throws Exception {
        String coordinadora = iniciar("coordinadora");
        var respuesta = mvc.perform(get("/api/mediciones.csv").param("desde", FECHA_CORTE.toString())
                        .param("hasta", FECHA_CORTE.toString()).header("Authorization", "Bearer " + coordinadora))
                .andExpect(status().isOk()).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers
                        .content().contentType("text/csv;charset=UTF-8"))
                .andReturn().getResponse();
        String csv = respuesta.getContentAsString(StandardCharsets.UTF_8);
        String[] lineas = csv.split("\\r\\n");
        assertEquals("\uFEFFregistro,cuidador,actividad,modalidad,turno,origen,inicio_captura,fin_captura,segundos,oportunidad,no_quiso,campos_modificados,sin_cambios",
                lineas[0]);
        assertEquals(2, lineas.length);
        org.junit.jupiter.api.Assertions.assertTrue(lineas[1].contains(",cuidador1,"));
        org.junit.jupiter.api.Assertions.assertTrue(lineas[1].contains("2026-11-15T11:50:00-05:00"));
        org.junit.jupiter.api.Assertions.assertEquals("attachment; filename=\"mediciones_2026-11-15.csv\"",
                respuesta.getHeader("Content-Disposition"));

        String cuidador = iniciar("cuidador1");
        mvc.perform(get("/api/mediciones.csv").header("Authorization", "Bearer " + cuidador))
                .andExpect(status().isForbidden());
    }

    @Test void exportacionFiltraPorInicioDeCapturaEnHoraDeLima() throws Exception {
        String token = iniciar("coordinadora");
        var dentro = mvc.perform(get("/api/mediciones.csv").param("desde", FECHA_CORTE.toString())
                        .param("hasta", FECHA_CORTE.toString()).header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andReturn().getResponse();
        assertEquals(2, dentro.getContentAsString(StandardCharsets.UTF_8).split("\\r\\n").length);

        var fuera = mvc.perform(get("/api/mediciones.csv").param("desde", FECHA_CORTE.plusDays(1).toString())
                        .param("hasta", FECHA_CORTE.plusDays(2).toString()).header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andReturn().getResponse();
        assertEquals(1, fuera.getContentAsString(StandardCharsets.UTF_8).split("\\r\\n").length);
    }

    private org.springframework.test.web.servlet.ResultActions anular(String token, String motivo) throws Exception {
        return mvc.perform(post("/api/registros/{codigo}/anulacion", REGISTRO).header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).content("{\"motivo\":\"" + motivo + "\"}"));
    }

    private String iniciar(String usuario) throws Exception {
        String cuerpo = mvc.perform(post("/api/sesiones").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"usuario\":\"" + usuario + "\",\"contrasena\":\"desarrollo123\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        JsonNode respuesta = json.readTree(cuerpo);
        return respuesta.get("token").asText();
    }

    private void insertarParametro(String clave, double valor) {
        jdbc.update("INSERT INTO comun.parametro(id,clave,valor,descripcion) VALUES (gen_random_uuid(),?,?,?) "
                        + "ON CONFLICT (clave) DO UPDATE SET valor=EXCLUDED.valor, vigencia_desde=now()",
                clave, valor, "Parámetro sintético para pruebas de anulación");
    }
}
