-- D-34, D-45, RB-10, RNF-36, RNF-28, RNF-23; HU-50, HU-52; RF-04, RF-06, RF-07, RF-64, RF-65, RF-67, RF-69.
-- Cargada durante los primeros días del mes, la serie es corta y algunas actividades
-- saldrán «sin datos»; es el comportamiento correcto según RB-08, no un fallo.
-- DC-01, DC-02; ER-01 a ER-03 (DD-14). Semilla sintética para desarrollo y pruebas.

INSERT INTO catalogo.eje (codigo, nombre)
VALUES ('A', 'Actividades básicas de la vida diaria')
ON CONFLICT DO NOTHING;

INSERT INTO comun.parametro (id, clave, valor, descripcion)
VALUES
  (gen_random_uuid(), 'analisis.ventana_n', 10, 'Cantidad de registros recientes considerados para evaluar el avance.'),
  (gen_random_uuid(), 'analisis.minimo_registros', 5, 'Cantidad mínima de registros para calcular un indicador de avance.'),
  (gen_random_uuid(), 'analisis.criterio_dominio', 3, 'Registros consecutivos que debe cumplir el criterio para considerar dominada una actividad.'),
  (gen_random_uuid(), 'analisis.umbral_cobertura', 0.6, 'Proporción mínima de oportunidades registradas para concluir con datos suficientes.'),
  (gen_random_uuid(), 'analisis.epsilon_estancamiento', 0.005, 'Cambio mínimo del promedio para considerar que existe progreso.'),
  (gen_random_uuid(), 'analisis.techo_estancamiento', 0.9, 'Nivel máximo del promedio para evaluar estancamiento.'),
  (gen_random_uuid(), 'analisis.ventana_tendencia', 30, 'Cantidad de registros recientes para estimar la tendencia.'),
  (gen_random_uuid(), 'analisis.sin_oportunidad_minimo', 3, 'Cantidad mínima de registros sin oportunidad para evaluar su proporción.'),
  (gen_random_uuid(), 'analisis.sin_oportunidad_proporcion', 0.3, 'Proporción de registros sin oportunidad para declarar la actividad sin oportunidad.'),
  (gen_random_uuid(), 'analisis.ventana_negativas_dias', 7, 'Cantidad de días considerados para detectar negativas recientes.')
ON CONFLICT (clave) DO NOTHING;

INSERT INTO catalogo.subgrupo (eje_id, codigo, nombre)
SELECT e.id, 'A1', 'Higiene personal'
FROM catalogo.eje e WHERE e.codigo = 'A'
ON CONFLICT DO NOTHING;

INSERT INTO catalogo.subgrupo (eje_id, codigo, nombre)
SELECT e.id, v.codigo, v.nombre
FROM catalogo.eje e
CROSS JOIN (VALUES ('A2', 'Vestido y arreglo personal'), ('A3', 'Alimentación')) AS v(codigo, nombre)
WHERE e.codigo = 'A'
ON CONFLICT DO NOTHING;

INSERT INTO catalogo.actividad
  (subgrupo_id, codigo, nombre, modalidad, banda, frecuencia_esperada, secuencia_relevante)
SELECT s.id, 'A-02', 'Ducharse', 'PASOS', 'DIARIA', 1, TRUE
FROM catalogo.subgrupo s WHERE s.codigo = 'A1'
ON CONFLICT DO NOTHING;

INSERT INTO catalogo.actividad
  (subgrupo_id, codigo, nombre, modalidad, banda, frecuencia_esperada, secuencia_relevante)
SELECT s.id, v.codigo, v.nombre, 'PASOS', 'DIARIA', 1, TRUE
FROM catalogo.subgrupo s
JOIN (VALUES
  ('A1', 'A-01', 'Lavarse las manos y la cara'),
  ('A2', 'A-05', 'Vestirse'),
  ('A3', 'A-08', 'Tomar el desayuno')
) AS v(subgrupo_codigo, codigo, nombre) ON s.codigo = v.subgrupo_codigo
ON CONFLICT DO NOTHING;

INSERT INTO catalogo.plantilla_pasos (actividad_id, version, vigencia_desde, vigencia_hasta)
SELECT a.id, 1, DATE '2026-01-01', NULL
FROM catalogo.actividad a
WHERE a.codigo IN ('A-01', 'A-05', 'A-08')
ON CONFLICT DO NOTHING;

INSERT INTO catalogo.paso (plantilla_id, orden, descripcion, critico)
SELECT p.id, v.orden, v.descripcion, v.critico
FROM catalogo.plantilla_pasos p
JOIN catalogo.actividad a ON a.id = p.actividad_id
JOIN (VALUES
  ('A-01', 1::SMALLINT, 'Abre el caño y moja las manos y la cara', FALSE),
  ('A-01', 2::SMALLINT, 'Se enjabona las manos', TRUE),
  ('A-01', 3::SMALLINT, 'Se enjuaga las manos y la cara', FALSE),
  ('A-01', 4::SMALLINT, 'Se seca las manos y la cara con una toalla', FALSE),
  ('A-05', 1::SMALLINT, 'Selecciona la ropa que va a usar', FALSE),
  ('A-05', 2::SMALLINT, 'Se coloca la ropa interior', FALSE),
  ('A-05', 3::SMALLINT, 'Se coloca la prenda superior', FALSE),
  ('A-05', 4::SMALLINT, 'Se coloca la prenda inferior', TRUE),
  ('A-05', 5::SMALLINT, 'Se coloca el calzado', FALSE),
  ('A-08', 1::SMALLINT, 'Se sienta en el lugar dispuesto para desayunar', FALSE),
  ('A-08', 2::SMALLINT, 'Toma los alimentos servidos para el desayuno', TRUE),
  ('A-08', 3::SMALLINT, 'Lleva los alimentos a la boca y los mastica', FALSE),
  ('A-08', 4::SMALLINT, 'Bebe la bebida servida', FALSE)
) AS v(codigo, orden, descripcion, critico) ON a.codigo = v.codigo
WHERE p.version = 1
ON CONFLICT DO NOTHING;

INSERT INTO catalogo.plantilla_pasos (actividad_id, version, vigencia_desde, vigencia_hasta)
SELECT a.id, 1, DATE '2026-01-01', NULL
FROM catalogo.actividad a WHERE a.codigo = 'A-02'
ON CONFLICT DO NOTHING;

INSERT INTO catalogo.paso (plantilla_id, orden, descripcion, critico)
SELECT p.id, v.orden, v.descripcion, v.critico
FROM catalogo.plantilla_pasos p
JOIN catalogo.actividad a ON a.id = p.actividad_id
CROSS JOIN (VALUES
  (1::SMALLINT, 'Prepara la ropa y la toalla', FALSE),
  (2::SMALLINT, 'Abre la ducha y regula el agua', TRUE),
  (3::SMALLINT, 'Se moja el cuerpo', FALSE),
  (4::SMALLINT, 'Se enjabona', FALSE),
  (5::SMALLINT, 'Se enjuaga', FALSE),
  (6::SMALLINT, 'Se seca y se viste', FALSE)
) AS v(orden, descripcion, critico)
WHERE a.codigo = 'A-02' AND p.version = 1
ON CONFLICT DO NOTHING;

INSERT INTO catalogo.escala_apoyo (version, nombre, vigencia_desde)
VALUES (1, 'Escala de apoyo de cuatro niveles', DATE '2026-01-01')
ON CONFLICT DO NOTHING;

INSERT INTO catalogo.nivel_apoyo
  (escala_id, codigo, nombre, descripcion_observable, peso, orden)
SELECT e.id, v.codigo, v.nombre, v.descripcion, v.peso, v.orden
FROM catalogo.escala_apoyo e
CROSS JOIN (VALUES
  ('INDEPENDIENTE', 'Independiente', 'Completa la actividad sin ayuda de otra persona.', 1.00::NUMERIC(3,2), 1::SMALLINT),
  ('VERBAL', 'Apoyo verbal', 'Completa la actividad después de recibir indicaciones verbales.', 0.67::NUMERIC(3,2), 2::SMALLINT),
  ('PARCIAL', 'Apoyo físico parcial', 'Completa parte de la actividad con ayuda física en algunos pasos.', 0.33::NUMERIC(3,2), 3::SMALLINT),
  ('TOTAL', 'Apoyo total', 'Completa la actividad con ayuda física durante todos los pasos.', 0.00::NUMERIC(3,2), 4::SMALLINT)
) AS v(codigo, nombre, descripcion, peso, orden)
WHERE e.version = 1
ON CONFLICT DO NOTHING;

INSERT INTO residentes.cuenta_acceso
  (codigo, nombre_completo, usuario, hash_contrasena, rol)
VALUES
  ('CUI-01', 'Cuidador Uno', 'cuidador1', '$2b$10$xj.WMN3Fqen9Fqx8bW1ucecQHhjPDg.3aJ6d19fDfkb9ft/wONwdS', 'CUIDADOR'),
  ('CUI-02', 'Cuidador Dos', 'cuidador2', '$2b$10$xj.WMN3Fqen9Fqx8bW1ucecQHhjPDg.3aJ6d19fDfkb9ft/wONwdS', 'CUIDADOR'),
  ('COO-01', 'Coordinadora Uno', 'coordinadora', '$2b$10$xj.WMN3Fqen9Fqx8bW1ucecQHhjPDg.3aJ6d19fDfkb9ft/wONwdS', 'COORDINADORA')
ON CONFLICT DO NOTHING;

INSERT INTO identidad.persona
  (dni, nombres, primer_apellido, segundo_apellido, fecha_nacimiento, sexo, estado_civil, diagnostico)
VALUES
  ('00000001', 'Ernesto', 'Quispe', 'Luna', DATE '1970-04-12', 'MASCULINO', 'SOLTERO', NULL),
  ('00000002', 'Juan', 'Rojas', 'Paredes', DATE '1965-09-23', 'MASCULINO', 'SOLTERO', NULL),
  ('00000003', 'Marta', 'Salazar', 'Cárdenas', DATE '1978-02-05', 'FEMENINO', 'SOLTERO', NULL)
ON CONFLICT DO NOTHING;

INSERT INTO residentes.expediente (id, persona_id, fecha_ingreso, iniciales, color)
SELECT v.expediente_id::UUID, p.id, DATE '2025-06-01', v.iniciales, v.color
FROM (VALUES
  ('00000000-0000-0000-0000-000000000001', '00000001', 'EP', '#1F77B4'),
  ('00000000-0000-0000-0000-000000000002', '00000002', 'JQ', '#2CA02C'),
  ('00000000-0000-0000-0000-000000000003', '00000003', 'MR', '#D62728')
) AS v(expediente_id, dni, iniciales, color)
JOIN identidad.persona p ON p.dni = v.dni
ON CONFLICT DO NOTHING;

INSERT INTO residentes.tutoria (expediente_id, cuenta_id, tipo, fecha_inicio)
SELECT e.id, c.id, 'TITULAR', DATE '2026-01-01'
FROM (VALUES
  ('00000000-0000-0000-0000-000000000001', 'CUI-01'),
  ('00000000-0000-0000-0000-000000000002', 'CUI-01'),
  ('00000000-0000-0000-0000-000000000003', 'CUI-02')
) AS v(expediente_id, codigo_cuenta)
JOIN residentes.expediente e ON e.id = v.expediente_id::UUID
JOIN residentes.cuenta_acceso c ON c.codigo = v.codigo_cuenta
ON CONFLICT DO NOTHING;

INSERT INTO residentes.actividad_residente
  (id, expediente_id, actividad_id, estado, vigencia_desde)
SELECT v.actividad_residente_id::UUID, e.id, a.id, 'PRIORITARIA', DATE '2026-01-01'
FROM (VALUES
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-000000000003')
) AS v(actividad_residente_id, expediente_id)
JOIN residentes.expediente e ON e.id = v.expediente_id::UUID
JOIN catalogo.actividad a ON a.codigo = 'A-02'
ON CONFLICT DO NOTHING;

INSERT INTO residentes.actividad_residente
  (id, expediente_id, actividad_id, estado, motivo_no_corresponde, vigencia_desde)
SELECT v.actividad_residente_id::UUID, e.id, a.id, v.estado::comun.estado_actividad_residente,
       v.motivo::comun.motivo_no_corresponde, DATE '2026-01-01'
FROM (VALUES
  ('00000000-0000-0000-0000-000000000104', '00000000-0000-0000-0000-000000000001', 'A-01', 'PRIORITARIA', NULL),
  ('00000000-0000-0000-0000-000000000105', '00000000-0000-0000-0000-000000000001', 'A-05', 'PRIORITARIA', NULL),
  ('00000000-0000-0000-0000-000000000106', '00000000-0000-0000-0000-000000000001', 'A-08', 'MANTENIMIENTO', NULL),
  ('00000000-0000-0000-0000-000000000107', '00000000-0000-0000-0000-000000000002', 'A-01', 'PRIORITARIA', NULL),
  ('00000000-0000-0000-0000-000000000108', '00000000-0000-0000-0000-000000000002', 'A-05', 'MANTENIMIENTO', NULL),
  ('00000000-0000-0000-0000-000000000109', '00000000-0000-0000-0000-000000000002', 'A-08', 'NO_CORRESPONDE', 'CONDICION_DE_SALUD_PERMANENTE'),
  ('00000000-0000-0000-0000-000000000110', '00000000-0000-0000-0000-000000000003', 'A-01', 'PRIORITARIA', NULL),
  ('00000000-0000-0000-0000-000000000111', '00000000-0000-0000-0000-000000000003', 'A-05', 'PRIORITARIA', NULL),
  ('00000000-0000-0000-0000-000000000112', '00000000-0000-0000-0000-000000000003', 'A-08', 'PRIORITARIA', NULL)
) AS v(actividad_residente_id, expediente_id, codigo_actividad, estado, motivo)
JOIN residentes.expediente e ON e.id = v.expediente_id::UUID
JOIN catalogo.actividad a ON a.codigo = v.codigo_actividad
ON CONFLICT DO NOTHING;

-- Historial sintético del mes en curso hasta ayer (RB-05, RB-06, RB-08, RB-12, RF-53, D-34).
-- Los UUID se derivan de la fecha y de la combinación residente-actividad; los turnos,
-- de la fecha y el cuidador. La carga es repetible aunque se ejecute más de una vez.
BEGIN;
CREATE TEMP TABLE datos_historial ON COMMIT DROP AS
WITH serie AS (
  SELECT fecha::DATE AS dia,
         row_number() OVER (ORDER BY fecha)::INTEGER AS n,
         count(*) OVER ()::INTEGER AS total,
         LEAST(count(*) OVER ()::INTEGER,
               GREATEST(3, CEIL(count(*) OVER () / 3.0)::INTEGER)) AS negativas_objetivo
  FROM generate_series(
         date_trunc('month', CURRENT_DATE)::DATE,
         CURRENT_DATE - 1,
         INTERVAL '1 day'
       ) AS g(fecha)
), serie_con_negativas AS (
  SELECT s.*,
         FLOOR(s.n::NUMERIC * s.negativas_objetivo / s.total)
           > FLOOR((s.n - 1)::NUMERIC * s.negativas_objetivo / s.total) AS es_sin_oportunidad
  FROM serie s
), patrones AS (
  -- MR / A-01: progreso creciente; cuatro días finales completos e independientes.
  SELECT '00000000-0000-0000-0000-000000000003'::UUID AS expediente_id,
         'A-01'::TEXT AS actividad_codigo, s.dia,
         CASE WHEN s.n > s.total - 4 THEN 'INDEPENDIENTE'
              WHEN s.n > (s.total * 2 / 3) THEN 'VERBAL'
              WHEN s.n > (s.total / 3) THEN 'PARCIAL' ELSE 'TOTAL' END::TEXT AS nivel_codigo,
         CASE WHEN s.n > s.total - 4 THEN 15
              ELSE (1 << LEAST(3, 1 + ((s.n - 1) * 2 / GREATEST(s.total - 5, 1)))) - 1 END AS mascara,
         'SI'::TEXT AS oportunidad, NULL::TEXT AS motivo
  FROM serie_con_negativas s
  UNION ALL
  -- MR / A-02: progreso irregular y ningún día completo.
  SELECT '00000000-0000-0000-0000-000000000003'::UUID, 'A-02', s.dia,
         CASE WHEN s.n % 2 = 0 THEN 'VERBAL' ELSE 'PARCIAL' END,
         CASE s.n % 6 WHEN 0 THEN 55 WHEN 1 THEN 7 WHEN 2 THEN 31
                      WHEN 3 THEN 21 WHEN 4 THEN 43 ELSE 15 END,
         'SI', NULL
  FROM serie_con_negativas s
  UNION ALL
  -- MR / A-05: solo los dos días más recientes de la serie disponible.
  SELECT '00000000-0000-0000-0000-000000000003'::UUID, 'A-05', s.dia,
         'PARCIAL', CASE WHEN s.n % 2 = 0 THEN 7 ELSE 11 END,
         'SI', NULL
  FROM serie_con_negativas s WHERE s.n > s.total - 2
  UNION ALL
  -- EP / A-01: avance parcial sin pasos completos.
  SELECT '00000000-0000-0000-0000-000000000001'::UUID, 'A-01', s.dia,
         'PARCIAL',
         CASE s.n % 6 WHEN 0 THEN 13 WHEN 1 THEN 1 WHEN 2 THEN 3
                      WHEN 3 THEN 5 WHEN 4 THEN 7 ELSE 11 END,
         'SI', NULL
  FROM serie_con_negativas s
  UNION ALL
  -- EP / A-02: tres días finales completos e independientes.
  SELECT '00000000-0000-0000-0000-000000000001'::UUID, 'A-02', s.dia,
         CASE WHEN s.n > s.total - 3 THEN 'INDEPENDIENTE'
              WHEN s.n % 2 = 0 THEN 'VERBAL' ELSE 'PARCIAL' END,
         CASE WHEN s.n > s.total - 3 THEN 63
              ELSE CASE s.n % 4 WHEN 0 THEN 47 WHEN 1 THEN 7
                                WHEN 2 THEN 15 ELSE 31 END END,
         'SI', NULL
  FROM serie_con_negativas s
  UNION ALL
  -- JQ / A-01: al menos tres negativas y, desde que es posible, espaciadas sin consecutivas.
  SELECT '00000000-0000-0000-0000-000000000002'::UUID, 'A-01', s.dia,
         CASE WHEN s.es_sin_oportunidad THEN NULL ELSE 'VERBAL' END,
         CASE WHEN s.es_sin_oportunidad THEN 0
              ELSE CASE s.n % 2 WHEN 0 THEN 11 ELSE 7 END END,
         CASE WHEN s.es_sin_oportunidad THEN 'NO' ELSE 'SI' END,
         CASE WHEN s.es_sin_oportunidad THEN 'NORMA_DEL_HOGAR' ELSE NULL END
  FROM serie_con_negativas s
), con_turno AS (
  SELECT p.*,
         CASE WHEN EXTRACT(DAY FROM p.dia)::INTEGER % 2 = 0 THEN 'CUI-01' ELSE 'CUI-02' END AS cuidador_codigo,
         (substr(md5('turno|' || p.dia::TEXT || '|' ||
             CASE WHEN EXTRACT(DAY FROM p.dia)::INTEGER % 2 = 0 THEN 'CUI-01' ELSE 'CUI-02' END), 1, 8) || '-' ||
          substr(md5('turno|' || p.dia::TEXT || '|' ||
             CASE WHEN EXTRACT(DAY FROM p.dia)::INTEGER % 2 = 0 THEN 'CUI-01' ELSE 'CUI-02' END), 9, 4) || '-' ||
          substr(md5('turno|' || p.dia::TEXT || '|' ||
             CASE WHEN EXTRACT(DAY FROM p.dia)::INTEGER % 2 = 0 THEN 'CUI-01' ELSE 'CUI-02' END), 13, 4) || '-' ||
          substr(md5('turno|' || p.dia::TEXT || '|' ||
             CASE WHEN EXTRACT(DAY FROM p.dia)::INTEGER % 2 = 0 THEN 'CUI-01' ELSE 'CUI-02' END), 17, 4) || '-' ||
          substr(md5('turno|' || p.dia::TEXT || '|' ||
             CASE WHEN EXTRACT(DAY FROM p.dia)::INTEGER % 2 = 0 THEN 'CUI-01' ELSE 'CUI-02' END), 21, 12))::UUID AS turno_id,
         (substr(md5('registro|' || p.expediente_id::TEXT || '|' || p.actividad_codigo || '|' || p.dia::TEXT), 1, 8) || '-' ||
          substr(md5('registro|' || p.expediente_id::TEXT || '|' || p.actividad_codigo || '|' || p.dia::TEXT), 9, 4) || '-' ||
          substr(md5('registro|' || p.expediente_id::TEXT || '|' || p.actividad_codigo || '|' || p.dia::TEXT), 13, 4) || '-' ||
          substr(md5('registro|' || p.expediente_id::TEXT || '|' || p.actividad_codigo || '|' || p.dia::TEXT), 17, 4) || '-' ||
          substr(md5('registro|' || p.expediente_id::TEXT || '|' || p.actividad_codigo || '|' || p.dia::TEXT), 21, 12))::UUID AS registro_id,
         ((p.dia::TIMESTAMP + TIME '01:00') AT TIME ZONE 'America/Lima') AS momento
  FROM patrones p
)
SELECT c.registro_id, c.expediente_id, a.id AS actividad_id, pp.id AS plantilla_id,
       cu.id AS cuenta_id, c.turno_id, n.id AS nivel_apoyo_id,
       c.dia, c.momento, c.mascara,
       c.oportunidad::comun.oportunidad AS oportunidad,
       c.motivo::comun.motivo_sin_oportunidad AS motivo_sin_oportunidad
FROM con_turno c
JOIN catalogo.actividad a ON a.codigo = c.actividad_codigo
JOIN catalogo.plantilla_pasos pp ON pp.actividad_id = a.id AND pp.version = 1
  AND pp.vigencia_desde <= CURRENT_DATE
  AND (pp.vigencia_hasta IS NULL OR pp.vigencia_hasta > CURRENT_DATE)
JOIN residentes.cuenta_acceso cu ON cu.codigo = c.cuidador_codigo
LEFT JOIN catalogo.escala_apoyo e ON e.vigente
LEFT JOIN catalogo.nivel_apoyo n ON n.escala_id = e.id AND n.codigo = c.nivel_codigo;

INSERT INTO registro.turno_declarado
  (id, cuenta_id, tipo, declarado_en, inicio_ventana, fin_ventana)
SELECT DISTINCT d.turno_id, d.cuenta_id, 'M'::comun.tipo_turno,
       (d.dia::TIMESTAMP + TIME '00:00') AT TIME ZONE 'America/Lima',
       (d.dia::TIMESTAMP + TIME '00:00') AT TIME ZONE 'America/Lima',
       (d.dia::TIMESTAMP + TIME '12:00') AT TIME ZONE 'America/Lima'
FROM datos_historial d
ON CONFLICT DO NOTHING;

INSERT INTO registro.registro
  (id, modalidad, expediente_id, actividad_id, plantilla_id, cuenta_id, turno_id,
   nivel_apoyo_id, oportunidad, motivo_sin_oportunidad, no_quiso, estado, origen,
   secuencia_correcta, fecha_hora, inicio_captura, fin_captura)
SELECT d.registro_id, 'PASOS'::comun.modalidad, d.expediente_id, d.actividad_id, d.plantilla_id,
       d.cuenta_id, d.turno_id, d.nivel_apoyo_id,
       d.oportunidad::comun.oportunidad,
       d.motivo_sin_oportunidad::comun.motivo_sin_oportunidad,
       FALSE, 'CONFIRMADO'::comun.estado_registro, 'TACTIL'::comun.origen_registro,
       TRUE, d.momento, d.momento,
       d.momento + INTERVAL '1 minute'
FROM datos_historial d
ON CONFLICT DO NOTHING;

INSERT INTO registro.registro_paso (registro_id, plantilla_id, orden, cumplido)
SELECT d.registro_id, d.plantilla_id, p.orden,
       (d.mascara & (1 << (p.orden - 1))) <> 0
FROM datos_historial d
JOIN catalogo.paso p ON p.plantilla_id = d.plantilla_id
WHERE d.oportunidad = 'SI'
ON CONFLICT DO NOTHING;
COMMIT;
