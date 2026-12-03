package pe.hogar.aplicacion;

import java.time.OffsetDateTime;
import java.util.UUID;

/** Fila de la exportación de mediciones de captura (RF-98, RNF-38). */
public record MedicionCaptura(UUID registro, String cuidador, String actividad, String modalidad, String turno,
        String origen, OffsetDateTime inicioCaptura, OffsetDateTime finCaptura, long segundos,
        String oportunidad, boolean noQuiso, String camposModificados, boolean sinCambios) { }
