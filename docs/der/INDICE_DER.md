# Índice de Diagramas Entidad-Relación (Notación Peter Chen)

Diagramas vectoriales generados desde el esquema PostgreSQL 3FN (`database/01..07*.sql`) mediante `scripts/generate-der-svgs.mjs`.

## Convención aplicada (Notación Peter Chen)
- **Rectángulo**: Entidad fuerte del esquema relacional PostgreSQL.
- **Rombo**: Relación semántica con verbo y cardinalidades `(min,max)`.
- **Óvalo rojo subrayado**: Clave Primaria (`PK`).
- **Óvalo azul discontinuo en cursiva**: Clave Foránea (`FK`).
- **Óvalo gris sólido**: Atributo descriptivo o único.

## Diagramas generados
| Archivo | Dominio | Entidades | Relaciones |
|---|---|---:|---:|
| [01_auth_rbac.svg](./01_auth_rbac.svg) | DER Chen — Autenticación, Roles, Sesiones y Notificaciones | 10 | 9 |
| [02_catalogo_peritaje.svg](./02_catalogo_peritaje.svg) | DER Chen — Catálogo Maestro, Multimedia, Peritaje 150 Pts y Favoritos | 12 | 11 |
| [03_aura_studio.svg](./03_aura_studio.svg) | DER Chen — Configurador Bespoke, Opciones, Reglas y Compartición | 9 | 9 |
| [04_comercial_operaciones.svg](./04_comercial_operaciones.svg) | DER Chen — CRM Base, Ventas, Compras, Gastos, Comisiones y Entregas | 15 | 13 |
| [05_crm_avanzado.svg](./05_crm_avanzado.svg) | DER Chen — Oportunidades, Autorizaciones, Asistencia, Pruebas, Conocimiento y Mensajería | 14 | 10 |

## Ampliación comercial

El [DER de las migraciones 39 a 42](06_ampliacion_comercial.md) documenta Lead Scoring, automatizaciones, encuestas y reclamaciones en el esquema físico.

## Regeneración
```bash
node scripts/generate-der-svgs.mjs
```
