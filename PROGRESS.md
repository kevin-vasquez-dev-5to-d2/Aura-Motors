# Progreso de ampliación comercial

Fecha de trabajo 7 de diciembre de 2026.

| Fase | Estado |
| --- | --- |
| Inspección | Arquitectura, base de datos, permisos y flujos existentes revisados. Punto de control externo verificado |
| 1. Lead Scoring y Customer 360 | Integrados en CRM y oportunidades. API, PostgreSQL y Chrome comprobados |
| 2. Aura Automations | Nueve reglas operativas, con registro de ejecución y reintentos verificados |
| 3. Aura Experience | Encuestas, NPS y reclamaciones comprobados en Chrome, PostgreSQL y los paneles |
| 4. Aura Intelligence | Dashboard y reportes integrados, filtrados y exportados |
| 5. Integración | Migraciones 39 a 42 aplicadas. Pruebas de integración y regresión completadas |

El proyecto reutiliza la navegación y los estilos existentes en las nuevas secciones. Los cambios de estructura se documentan en el [DER](docs/der/06_ampliacion_comercial.md). El [informe de pruebas](docs/INFORME_PRUEBAS.md) registra los resultados y las limitaciones de la verificación. Las pruebas operativas usaron copias locales de PostgreSQL.

## 2026-12-09 · Integración Workers, Express y Supabase

Se respaldó la copia local, se reprodujo el 503 público y se corrigió la API con una pasarela HTTPS. Express usa Supabase con TLS en ambos tramos y el rol limitado `aura_app`. El origen temporal de la PC está activo. Workerd local lo alcanzó a través del túnel y recibió el catálogo real. Las pruebas de integración y regresión pasaron en sus entornos registrados. La versión pública sigue a la espera de la promoción manual y la verificación desde otro dispositivo.

Continuidad en [HANDOFF](HANDOFF.md), incidencias en [ERRORES_RESUELTOS](ERRORES_RESUELTOS.md) y pruebas en [RESULTADOS_PRUEBAS](RESULTADOS_PRUEBAS.md).
