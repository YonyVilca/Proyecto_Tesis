package pe.hogar.aplicacion;

import java.time.LocalDate;
import java.util.List;

/** Consulta de la medición agregada de capturas, acotada opcionalmente por fecha (RF-98). */
public interface RepositorioMediciones {
    List<MedicionCaptura> listar(LocalDate desde, LocalDate hasta);
}
