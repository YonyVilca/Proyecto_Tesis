package pe.hogar.aplicacion;

import java.time.Clock;
import java.time.ZoneId;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Reloj de la aplicación en hora civil de Lima; se puede fijar en pruebas. */
@Configuration
public class ConfiguracionReloj {
    @Bean
    public Clock relojAplicacion() {
        return Clock.system(ZoneId.of("America/Lima"));
    }
}
