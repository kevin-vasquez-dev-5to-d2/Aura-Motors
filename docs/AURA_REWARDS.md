# Aura Rewards

Aura Rewards registra la relación entre clientes, operaciones elegibles, emisiones de puntos y recompensas. Usa las cuentas, la cartera CRM, los precios, las notificaciones y el centro de reportes de Aura Motors.

## Datos y reglas

La migración `37-aura-rewards.sql` crea niveles, reglas, política, membresías, historial de niveles, recompensas, campañas, canjes, referidos, reversiones y el libro de puntos. Se ejecuta con `npm.cmd run db:migrate` y se registra en `aura_migraciones`. No acredita ventas anteriores al ejecutarse.

```mermaid
erDiagram
    usuarios ||--o| rewards_members : inscribe
    rewards_levels ||--o{ rewards_members : clasifica
    rewards_members ||--o{ rewards_level_history : registra
    rewards_members ||--o{ rewards_ledger : acumula
    rewards_members ||--o{ rewards_redemptions : solicita
    rewards_catalog ||--o{ rewards_redemptions : define
    rewards_catalog ||--o{ rewards_campaigns : integra
    promociones ||--o{ rewards_campaigns : vincula
    rewards_campaigns ||--o{ rewards_ledger : bonifica
    rewards_members ||--o{ rewards_referrals : refiere
    ventas ||--o{ rewards_ledger : origina
    ventas ||--o| rewards_sale_reversals : revierte
    cotizaciones ||--o{ rewards_redemptions : reserva
    rewards_ledger ||--o{ rewards_ledger : distribuye
```

| Regla inicial | Evidencia operativa |
| --- | --- |
| 10 puntos por cada RD$10,000 completos | Venta cerrada con oportunidad válida |
| 250 puntos por Trade-In | Tasación completada, venta vinculada y adquisición ingresada con su VIN |
| 500 puntos por referido | Primera venta de una cuenta verificada que usó un enlace de referido al registrarse |
| 100 puntos por mantenimiento | Servicio de posventa de tipo Mantenimiento marcado como Completado |
| 200 puntos por aniversario | Aniversario de alta del cliente activo y verificado con al menos una compra. Solo cuentan aniversarios a partir de su inscripción en Rewards |

La vigencia inicial de los puntos canjeables es de 730 días. Los puntos de clasificación se acumulan por separado. Un canje o el vencimiento de un lote afecta el saldo canjeable. Una reversión con origen identificado afecta la clasificación y los puntos todavía disponibles de ese origen. Si una venta usó una recompensa, la reversión libera sus puntos con el vencimiento original. Si ya se gastaron puntos generados por una venta posterior anulada, queda constancia en el historial y el saldo disponible se mantiene en cero o más.

Los canjes reservan primero los lotes de vencimiento más próximo. El cliente puede consultar saldos y movimientos. Los bloqueos de membresía y de recompensa serializan las reservas concurrentes. El libro conserva los créditos, reservas, liberaciones, consumos, vencimientos y ajustes. Las claves por operación y solicitud hacen que los reintentos sean idempotentes.

Los cortes de los niveles iniciales son Silver desde 0, Gold desde 1,000, Platinum desde 2,500 y Black Elite desde 5,000. Los máximos iniciales de descuento son 0%, 2%, 3% y 5%. Administración puede editar los nombres, cortes, descuentos y beneficios. El descenso por reversión está activado inicialmente.

El segmento CRM usa el historial comercial y separa compra, frecuencia, antigüedad, Trade-In, mantenimiento y referidos de los puntos de clasificación. Los umbrales iniciales de alto valor y VIP son RD$5,000,000 y RD$10,000,000. La política inicial toma 540 días para inactividad y distingue a compradores con potencial de reactivación.

## Precios y canjes

El servidor aplica Aura Rewards en el servicio de precios que ya usan las cotizaciones. Calcula el porcentaje sobre el precio comercial elegible y comprueba que el precio final del vehículo mantenga el margen mínimo configurado. El margen inicial es 5% y requiere un costo de adquisición registrado. Las restricciones editables de una recompensa incluyen marca, modelo, vehículo, atelier, nivel, vigencia, stock, límite por cliente y período.

El beneficio de nivel se evalúa automáticamente en una cotización en RD$. Las recompensas de vehículo se seleccionan en el borrador desde el expediente comercial y requieren una solicitud elegible con puntos reservados. Si la recompensa requiere aprobación, administración debe autorizarla primero. Un descuento especial manual o autorizado se aplica como operación separada del beneficio Rewards. La combinación con promociones exige que la recompensa permita acumular y que las condiciones de la promoción no lo prohíban.

Las cotizaciones emitidas conservan el desglose y las condiciones. Para vincular una recompensa con puntos a una venta, el asesor cierra la operación desde su oportunidad. Las cancelaciones y expiraciones liberan las reservas. El área Rewards contabiliza la reversión de una venta anclada a un motivo administrativo verificado. El cierre comercial previo no ofrece una anulación contable integral, por lo que registrar la reversión en Rewards no cambia la titularidad, la factura ni el inventario por sí solo.

Las campañas pueden asociar una promoción, reservar una recompensa para un segmento o bonificar una compra elegible. Se aplica la mayor bonificación elegible por venta. La campaña usa el nivel y segmento anteriores al cierre para que una compra de reactivación cuente en su segmento original. Los avisos promocionales usan la preferencia de promociones del portal. Los avisos operativos quedan en Mi Aura y se deduplican por evento. El enlace de referidos conserva la atribución al registrarse. La conversión exige cuentas verificadas y compara teléfonos y documentos disponibles para evitar atribuciones repetidas.

## Operación por rol

| Rol | Flujo |
| --- | --- |
| Cliente | En **Mi Aura → Aura Rewards**, inscríbete, consulta la tarjeta y el historial, abre el catálogo, solicita una recompensa y copia el enlace de referido. Los canjes sueltos pueden cancelarse desde el portal antes de que queden ligados a una cotización. |
| Empleado | En **Clientes → expediente → Aura Rewards**, consulta la membresía del cliente asignado, sus compras, beneficios y campañas elegibles. Solicita la recompensa y, cuando se autorice, selecciónala en la cotización del mismo cliente y vehículo. Los informes quedan en **Centro de reportes → Aura Rewards**. |
| Administrador | En **Aura Rewards**, abre Resumen, Miembros, Reglas y niveles, Recompensas, Campañas o Canjes. Revisa ventas históricas y selecciona las que vas a incorporar. Los ajustes, la suspensión, la aprobación, la prestación y la reversión exigen un motivo. |

El cliente solo puede operar su propia membresía. El empleado necesita `clients:read` y una asignación vigente en `perfiles_crm`. Reportes del empleado requieren `employee:reports:self`. La administración del programa requiere rol `ADMIN`, `clients:read` y, para modificar datos, `settings:write`. Los reportes administrativos usan `reports:read` y `reports:export` del centro existente.

| API | Uso |
| --- | --- |
| `GET /api/mi-aura/rewards`, `POST /enroll`, `GET /vehicles/:id`, `POST /redemptions`, `POST /redemptions/:id/release` | Tarjeta propia, inscripción, unidades elegibles, solicitud y liberación |
| `GET /api/empleado/rewards/:customer`, `GET /:customer/vehicles/:id`, `POST /:customer/redemptions` | Ficha, opciones y solicitud bajo cartera |
| `GET /api/admin/rewards`, `GET /options`, `GET /members/:id` | Resumen, opciones y expediente |
| `POST /api/admin/rewards/members/:id/{enroll,adjust,suspend,backfill}` | Inscripción, ajustes, estado e incorporación histórica |
| `PATCH /api/admin/rewards/rules/:activity`, `PUT /levels`, `PUT /policy` | Configuración |
| `POST /api/admin/rewards/{rewards,campaigns}`, `PUT /{rewards,campaigns}/:id`, `POST /redemptions/:id`, `POST /sales/:id/reverse` | Publicación, gestión de solicitudes y reversión |
| `/api/admin/reports/center`, `/api/empleado/reports/center` | Categoría Aura Rewards con filtros y las exportaciones actuales |

Los subcaminos abreviados se añaden a la raíz indicada en su fila.

## Verificación reproducible

El conjunto `npm.cmd run test:rewards` exige que `DB_NAME` apunte a una copia PostgreSQL local con prefijo `AuraMotorsQA_Rewards_` y la migración 37 aplicada. Prueba membresías, reglas comerciales, reducción sin saldo negativo, reintentos, concurrencia, reservas, promoción compatible e incompatible, margen, roles, canjes, reversiones, reportes y reinicio. Con `AURA_REPORT_BROWSER_MODULE` que apunte al `package.json` de las herramientas Playwright, verifica los tres portales en Edge. `AURA_REWARDS_QA_OUTPUT` es opcional y guarda las capturas en un directorio existente.

En las pruebas aisladas, una venta de RD$2,500,000 emitió 2,500 puntos y ascendió al comprador a Platinum. Se comprobó una única conversión de referido por 500 puntos, un mantenimiento de 100 y un Trade-In de 250 después de registrar la adquisición. Dos canjes simultáneos con un saldo que cubría solo uno produjeron una reserva válida y un rechazo. Se comprobó el cierre desde una cotización con descuento y la devolución de los puntos reservados tras cancelarla o revertir su venta. Se verificaron 16 informes en administración, los filtros de cartera del empleado, archivos PDF, Excel y CSV, y los tres accesos en Edge. También pasaron las suites de operaciones y de cierres comerciales en copias separadas.

La base operativa empieza con las reglas y niveles iniciales. Las campañas, inventario de recompensas y acreditaciones históricas quedan sujetos a los registros que autorice administración. Las métricas de campañas usan atribución directa a la venta o prestación. La rentabilidad de una campaña queda pendiente cuando faltan sus costos o hay una atribución ambigua.
