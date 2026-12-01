package pe.hogar.aplicacion;

import java.time.LocalDateTime;
import java.util.UUID;

/** Datos operativos de un registro para la anulación (RF-94, AD-07, SD-06). */
public record RegistroDia(UUID codigo, String actividad, String autor, String turno,
        LocalDateTime fechaHora, String estado, String motivoAnulacion) { }
