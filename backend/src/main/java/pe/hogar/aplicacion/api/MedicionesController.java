package pe.hogar.aplicacion.api;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import pe.hogar.aplicacion.MedicionCaptura;
import pe.hogar.aplicacion.RepositorioMediciones;

/** Exportación CSV de las mediciones agregadas de captura (RF-98, RNF-38). */
@RestController
public class MedicionesController {
    private static final ZoneId LIMA = ZoneId.of("America/Lima");
    private static final DateTimeFormatter FECHA_HORA = DateTimeFormatter.ISO_OFFSET_DATE_TIME;
    private static final String ENCABEZADO = "registro,cuidador,actividad,modalidad,turno,origen,inicio_captura,"
            + "fin_captura,segundos,oportunidad,no_quiso,campos_modificados,sin_cambios";
    private final RepositorioMediciones mediciones;
    private final Clock reloj;

    public MedicionesController(RepositorioMediciones mediciones, Clock reloj) {
        this.mediciones = mediciones;
        this.reloj = reloj;
    }

    @GetMapping(value = "/api/mediciones.csv", produces = "text/csv;charset=UTF-8")
    @PreAuthorize("hasRole('COORDINADORA')")
    public ResponseEntity<byte[]> exportar(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate desde,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate hasta) {
        if (desde != null && hasta != null && desde.isAfter(hasta)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Desde no puede ser posterior a hasta");
        }
        LocalDate hoy = LocalDate.now(reloj.withZone(LIMA));
        StringBuilder csv = new StringBuilder("\uFEFF").append(ENCABEZADO).append("\r\n");
        for (MedicionCaptura fila : mediciones.listar(desde, hasta)) {
            csv.append(fila.registro()).append(',')
                    .append(campo(fila.cuidador())).append(',')
                    .append(campo(fila.actividad())).append(',')
                    .append(campo(fila.modalidad())).append(',')
                    .append(campo(fila.turno())).append(',')
                    .append(campo(fila.origen())).append(',')
                    .append(campo(fechaLima(fila.inicioCaptura()))).append(',')
                    .append(campo(fechaLima(fila.finCaptura()))).append(',')
                    .append(fila.segundos()).append(',')
                    .append(campo(fila.oportunidad())).append(',')
                    .append(fila.noQuiso()).append(',')
                    .append(campo(fila.camposModificados())).append(',')
                    .append(fila.sinCambios()).append("\r\n");
        }
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("text/csv; charset=UTF-8"));
        headers.set(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"mediciones_" + hoy + ".csv\"");
        return ResponseEntity.ok().headers(headers).body(csv.toString().getBytes(StandardCharsets.UTF_8));
    }

    private static String fechaLima(OffsetDateTime fecha) {
        return fecha == null ? "" : FECHA_HORA.format(fecha.atZoneSameInstant(LIMA));
    }

    private static String campo(String valor) {
        if (valor == null) return "";
        if (valor.indexOf(',') < 0 && valor.indexOf('"') < 0 && valor.indexOf('\n') < 0 && valor.indexOf('\r') < 0) return valor;
        return '"' + valor.replace("\"", "\"\"") + '"';
    }
}
