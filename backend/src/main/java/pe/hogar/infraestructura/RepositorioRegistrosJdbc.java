package pe.hogar.infraestructura;

import java.util.UUID;
import java.util.Set;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import pe.hogar.aplicacion.RepositorioRegistros;
import pe.hogar.aplicacion.RegistroDia;
import pe.hogar.dominio.comun.Bitacora;
import pe.hogar.dominio.residentes.CuentaAcceso;
import pe.hogar.dominio.registro.Registro;
import pe.hogar.dominio.registro.RegistroPorPasos;
import pe.hogar.dominio.registro.CampoPrecarga;

/** Guarda cada registro y sus pasos/campos modificados en la transacción de recepción (DC-03, PD-03). */
@Repository
public class RepositorioRegistrosJdbc implements RepositorioRegistros {
    private static final ZoneId LIMA = ZoneId.of("America/Lima");
    private final JdbcTemplate jdbc;
    public RepositorioRegistrosJdbc(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Override public boolean existe(UUID codigo) {
        jdbc.queryForObject("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", Object.class, codigo.toString());
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM registro.registro WHERE id=?)",
                Boolean.class, codigo));
    }

    @Override public void guardar(Registro r, Set<CampoPrecarga> camposModificados) {
        if (!(r instanceof RegistroPorPasos rp)) throw new IllegalArgumentException("Modalidad no implementada en esta recepción");
        jdbc.update("INSERT INTO registro.registro(id,modalidad,expediente_id,actividad_id,plantilla_id,cuenta_id,turno_id,"
                        + "nivel_apoyo_id,fecha_hora,inicio_captura,fin_captura,estado,origen,oportunidad,motivo_sin_oportunidad,"
                        + "motivo_otro,no_quiso,nota,secuencia_correcta,participo) VALUES (?, 'PASOS', ?, "
                        + "(SELECT id FROM catalogo.actividad WHERE codigo=?), "
                        + "(SELECT pp.id FROM catalogo.plantilla_pasos pp JOIN catalogo.actividad a ON a.id=pp.actividad_id "
                        + "WHERE a.codigo=? AND pp.version=?), (SELECT id FROM residentes.cuenta_acceso WHERE codigo=?), ?, "
                        + "(SELECT n.id FROM catalogo.nivel_apoyo n WHERE n.codigo=? AND n.escala_id=(SELECT id FROM catalogo.escala_apoyo WHERE vigente=TRUE)), "
                        + "?,?,?,'CONFIRMADO',?::comun.origen_registro,?::comun.oportunidad,?::comun.motivo_sin_oportunidad,?,?,?, ?,NULL)",
                r.getCodigo(), r.getExpediente().getCodigo(), r.getActividad().getCodigo(), r.getActividad().getCodigo(),
                rp.getVersionPlantilla(), r.getAutor().getCodigo(), r.getTurno().getCodigo(),
                r.getNivel() == null ? null : r.getNivel().codigo(), enLima(r.getFechaHora()), enLima(r.getInicioCaptura()), enLima(r.getFinCaptura()),
                r.getOrigen().name(), r.getOportunidad().name(),
                r.getMotivoSinOportunidad() == null ? null : r.getMotivoSinOportunidad().name(), r.getMotivoOtro(),
                r.isNoQuiso(), r.getNota(), rp.getSecuenciaCorrecta());
        if (r.getOportunidad() == pe.hogar.dominio.registro.Oportunidad.SI && !r.isNoQuiso()) {
            for (var paso : rp.getPasos()) jdbc.update("INSERT INTO registro.registro_paso(registro_id,plantilla_id,orden,cumplido) "
                    + "SELECT ?,pp.id,?,? FROM catalogo.plantilla_pasos pp JOIN catalogo.actividad a ON a.id=pp.actividad_id "
                    + "WHERE a.codigo=? AND pp.version=?", r.getCodigo(), paso.getOrden(), paso.isCumplido(),
                    r.getActividad().getCodigo(), rp.getVersionPlantilla());
        }
        for (var campo : camposModificados) jdbc.update("INSERT INTO registro.registro_campo_modificado(registro_id,campo) "
                + "VALUES (?,?::comun.campo_precarga)", r.getCodigo(), campo.name());
    }

    @Override public List<RegistroDia> listarDelDia(UUID expediente, LocalDate fecha) {
        return jdbc.query("SELECT r.id,a.nombre,c.nombre_completo,t.tipo,r.fecha_hora,r.estado,r.motivo_anulacion "
                + "FROM registro.registro r JOIN catalogo.actividad a ON a.id=r.actividad_id "
                + "JOIN residentes.cuenta_acceso c ON c.id=r.cuenta_id "
                + "JOIN registro.turno_declarado t ON t.id=r.turno_id "
                + "WHERE r.expediente_id=? AND r.fecha_hora>=? AND r.fecha_hora<? ORDER BY r.fecha_hora,r.id",
                (rs, n) -> new RegistroDia(rs.getObject("id", UUID.class), rs.getString("nombre"),
                        rs.getString("nombre_completo"), rs.getString("tipo"),
                        rs.getObject("fecha_hora", OffsetDateTime.class).atZoneSameInstant(LIMA).toLocalDateTime(),
                        rs.getString("estado"), rs.getString("motivo_anulacion")), expediente,
                fecha.atStartOfDay(LIMA).toOffsetDateTime(), fecha.plusDays(1).atStartOfDay(LIMA).toOffsetDateTime());
    }

    @Override public Optional<Boolean> anular(UUID codigo, String motivo, CuentaAcceso autor, Bitacora asiento) {
        int actualizados = jdbc.update("UPDATE registro.registro SET estado='ANULADO',motivo_anulacion=? WHERE id=? AND estado='CONFIRMADO'",
                motivo, codigo);
        if (actualizados == 0) {
            boolean existe = Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM registro.registro WHERE id=?)", Boolean.class, codigo));
            return existe ? Optional.of(false) : Optional.empty();
        }
        int asientos = jdbc.update("INSERT INTO comun.bitacora(id,tipo_entidad,identificador_entidad,campo,valor_anterior,valor_nuevo,motivo,autor_id,fecha_hora) "
                + "SELECT ?, 'REGISTRO', ?, 'estado', 'CONFIRMADO', 'ANULADO', ?, c.id, ? FROM residentes.cuenta_acceso c WHERE c.codigo=?",
                asiento.getCodigo(), codigo, motivo, asiento.getFechaHora().atZone(LIMA).toOffsetDateTime(), autor.getCodigo());
        if (asientos != 1) throw new IllegalStateException("La anulación no pudo asentarse en la bitácora");
        return Optional.of(true);
    }

    private OffsetDateTime enLima(LocalDateTime fechaHora) { return fechaHora.atZone(LIMA).toOffsetDateTime(); }
}
