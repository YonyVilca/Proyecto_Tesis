package pe.hogar.infraestructura;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import pe.hogar.aplicacion.MedicionCaptura;
import pe.hogar.aplicacion.RepositorioMediciones;

/** Lee las mediciones seudónimas desde la vista de exportación (RF-98, RNF-38, PD-03). */
@Repository
public class RepositorioMedicionesJdbc implements RepositorioMediciones {
    private static final ZoneId LIMA = ZoneId.of("America/Lima");
    private final JdbcTemplate jdbc;

    public RepositorioMedicionesJdbc(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Override public List<MedicionCaptura> listar(LocalDate desde, LocalDate hasta) {
        StringBuilder sql = new StringBuilder("SELECT id,cuidador,actividad,modalidad::text AS modalidad,"
                + "turno::text AS turno,origen::text AS origen,"
                + "inicio_captura,fin_captura,floor(segundos)::bigint AS segundos,oportunidad::text,no_quiso,"
                + "array_to_string(campos_modificados, ',') AS campos_modificados,sin_cambios "
                + "FROM registro.v_medicion_captura WHERE TRUE");
        List<Object> parametros = new ArrayList<>();
        if (desde != null) {
            sql.append(" AND inicio_captura >= ?");
            parametros.add(desde.atStartOfDay(LIMA).toOffsetDateTime());
        }
        if (hasta != null) {
            sql.append(" AND inicio_captura < ?");
            parametros.add(hasta.plusDays(1).atStartOfDay(LIMA).toOffsetDateTime());
        }
        sql.append(" ORDER BY inicio_captura,id");
        return jdbc.query(sql.toString(), (rs, fila) -> new MedicionCaptura(
                rs.getObject("id", java.util.UUID.class), rs.getString("cuidador"), rs.getString("actividad"),
                rs.getString("modalidad"), rs.getString("turno"), rs.getString("origen"),
                rs.getObject("inicio_captura", java.time.OffsetDateTime.class),
                rs.getObject("fin_captura", java.time.OffsetDateTime.class), rs.getLong("segundos"),
                rs.getString("oportunidad"), rs.getBoolean("no_quiso"), rs.getString("campos_modificados"),
                rs.getBoolean("sin_cambios")), parametros.toArray());
    }
}
