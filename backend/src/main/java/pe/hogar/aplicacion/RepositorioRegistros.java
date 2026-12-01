package pe.hogar.aplicacion;

import java.util.UUID;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import pe.hogar.dominio.comun.Bitacora;
import pe.hogar.dominio.residentes.CuentaAcceso;
import java.util.Set;
import pe.hogar.dominio.registro.CampoPrecarga;
import pe.hogar.dominio.registro.Registro;

/** Persistencia transaccional de registros y sus componentes (DC-03, PD-03). */
public interface RepositorioRegistros {
    boolean existe(UUID codigo);
    void guardar(Registro registro, Set<CampoPrecarga> camposModificados);
    default List<RegistroDia> listarDelDia(UUID expediente, LocalDate fecha) { throw new UnsupportedOperationException(); }
    default Optional<Boolean> anular(UUID codigo, String motivo, CuentaAcceso autor, Bitacora asiento) { throw new UnsupportedOperationException(); }
}
