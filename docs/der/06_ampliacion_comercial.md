# DER de ampliación comercial

Las vistas de actividad, demanda y conversión consultan tablas canónicas. Los expedientes y los agregados se generan en lectura.

```mermaid
erDiagram
  LEAD_SCORING_POLITICA {
    boolean singleton PK
    smallint frio_hasta
    smallint interesado_hasta
    smallint potencial_hasta
  }
  LEAD_SCORING_REGLAS {
    text clave PK
    smallint puntos
    smallint vigencia_dias
  }
  AURA_AUTOMATIZACIONES ||--o{ AURA_AUTOMATIZACION_EJECUCIONES : registra
  AURA_AUTOMATIZACIONES ||--o{ AURA_AUTOMATIZACION_EFECTOS : controla
  AURA_AUTOMATIZACION_EJECUCIONES ||--o{ AURA_AUTOMATIZACION_EFECTOS : produce
  RESERVAS_CITAS o|--o| AURA_ENCUESTAS : cita
  PRUEBAS_MANEJO o|--o| AURA_ENCUESTAS : prueba
  VENTAS o|--o| AURA_ENCUESTAS : entrega
  SERVICIOS_POSVENTA o|--o| AURA_ENCUESTAS : servicio
  AURA_ENCUESTAS ||--o| AURA_ENCUESTA_RESPUESTAS : recibe
  USUARIOS ||--o{ AURA_RECLAMACIONES : presenta
  USUARIOS o|--o{ AURA_RECLAMACIONES : atiende
  AURA_RECLAMACIONES ||--o{ AURA_RECLAMACION_HISTORIAL : actualiza
```

Una encuesta tiene exactamente un vínculo de operación. Una reclamación admite un vínculo opcional con encuesta, reserva o cita, cotización, venta o servicio. Las reglas de Lead Scoring relacionan las claves de actividad de la vista con su configuración. El efecto de automatización usa clave compuesta regla y evento.
