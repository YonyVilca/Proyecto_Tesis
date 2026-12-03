DROP VIEW registro.v_medicion_captura;

CREATE VIEW registro.v_medicion_captura AS
SELECT r.id, cu.usuario AS cuidador, a.codigo AS actividad, r.modalidad, t.tipo AS turno, r.origen,
       r.inicio_captura, r.fin_captura,
       extract(epoch FROM r.fin_captura - r.inicio_captura) AS segundos,
       r.oportunidad, r.no_quiso,
       coalesce(array_agg(c.campo ORDER BY c.campo) FILTER (WHERE c.campo IS NOT NULL), '{}') AS campos_modificados,
       count(c.campo) = 0 AS sin_cambios
FROM registro.registro r
JOIN residentes.cuenta_acceso cu ON cu.id = r.cuenta_id
JOIN catalogo.actividad a ON a.id = r.actividad_id
JOIN registro.turno_declarado t ON t.id = r.turno_id
LEFT JOIN registro.registro_campo_modificado c ON c.registro_id = r.id
WHERE r.estado = 'CONFIRMADO'
GROUP BY r.id, cu.usuario, a.codigo, t.tipo;

COMMENT ON VIEW registro.v_medicion_captura IS 'Exportación de RF-98 con el usuario seudónimo del autor y sin expediente (RNF-38).';
GRANT SELECT ON registro.v_medicion_captura TO rol_aplicacion;
