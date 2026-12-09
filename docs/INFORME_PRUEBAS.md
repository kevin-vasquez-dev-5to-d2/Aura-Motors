# Informe de pruebas de la ampliación comercial

7 de diciembre de 2026. PostgreSQL 18.6 y Google Chrome 158.0.8127.108.

## Resultados

| Verificación | Resultado |
| --- | --- |
| Migraciones | 39 a 42 aplicadas en AuraMotorsDB. Una segunda ejecución confirmó que ya estaban registradas. `db:check` y `db:smoke` pasaron por rol |
| Lead Scoring | Puntaje, clasificación, vigencia, penalización, solicitudes concurrentes, repetición y alcance por asesor comprobados contra datos de PostgreSQL |
| Customer 360 | Navegación del CRM, motivos del puntaje en los pipelines, expediente, Rewards, paginación, enlaces y acceso por asesor comprobados |
| Aura Automations | Reglas iniciales, controles del administrador, ejecución simultánea, alertas únicas y cotización vencida comprobados. Tres fallos controlados registraron error y desactivaron la regla |
| Aura Experience | Invitaciones únicas, permisos por titular, encuesta de 1 a 5, NPS, reclamaciones, responsable, resolución, historial y mensajería comprobados |
| Aura Intelligence | Consultas, filtros, métricas contra PostgreSQL y exportación real PDF, XLSX y CSV comprobadas |
| Flujo comercial integrado | Reserva, asesor de sede, simulación, venta, oportunidad ganada, puntos de Rewards, comisión única, entrega y posventa con sus encuestas comprobados |
| Regresión | Pasaron `test:operations`, `test:rewards`, `test:reservation-advisors` y `test:reports`. Se verificaron 54 reportes administrativos y 19 de cada uno de dos asesores, con exportación e impresión. Chrome comprobó los filtros y descargas del centro |
| Navegador | Playwright ejecutó encuestas, reclamaciones y paneles en Chrome. DevTools MCP verificó DOM, red, consola y medidas del dashboard |
| Sintaxis | Pasó `npm run build` |

## Herramientas

Se reutilizó Playwright existente. Se consultó Context7 y la guía oficial de Modern Web Guidance sobre formularios, tablas y accesibilidad. La revisión de red, consola y medidas usó la instalación oficial de Chrome DevTools MCP 1.15.0 mediante una sesión aislada.

```powershell
$env:DB_NAME='AuraMotorsQA_Ampliacion_<identificador>'
$env:AURA_REPORT_BROWSER_MODULE='<ruta absoluta al package.json de Playwright>'
npm.cmd run test:ampliacion
```

El conjunto solo se ejecuta con una copia PostgreSQL local identificada para QA. Las pruebas de escritura, notificación y fallo controlado se hicieron en copias aisladas.

## Hallazgos y limitaciones

- El tratamiento de errores de Aura Automations deducía dos tipos para un parámetro PostgreSQL. Se tipó explícitamente y se repitió la prueba hasta confirmar los tres fallos, auditoría y desactivación.
- Chrome DevTools midió 585 px de ancho total del dashboard a 512 px de viewport, con Aura Intelligence abierta y plegada. El componente nuevo mantuvo ancho interno y disponible de 198 px. Mi Aura Experience se comprobó a 390 px sin desbordamiento.
- La prueba histórica `test:commercial` requiere una copia con OP-3 abierta y AC-1 aprobada y vigente. La copia actual carecía de esa combinación. El flujo de reserva, financiación y venta se ejecutó en `test:ampliacion`.
- La comisión se calcula y aprueba mediante el flujo financiero y la política que autoriza Administración. El cierre de venta y la encuesta no deciden políticas de comisión.
- Una solicitud con color pendiente requiere confirmación para clasificarla como coincidencia. Posventa anterior a la migración solo genera encuesta cuando existe fecha verificable de finalización.
