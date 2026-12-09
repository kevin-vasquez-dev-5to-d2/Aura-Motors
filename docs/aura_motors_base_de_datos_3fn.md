# Arquitectura de Base de Datos 100% Real y Normalizada (3FN) — Aura Motors Dominicana

> **Motor Objetivo:** PostgreSQL 16+ (compatible con Cloud SQL / PostgreSQL estándar)  
> **Nivel de Normalización:** Estrictamente **Primera (1FN), Segunda (2FN) y Tercera Forma Normal (3FN)**.  
> **Alcance Funcional:** Autenticación 100% real (registro, verificación de correo, inicio/cierre de sesión con tokens SHA-256, recuperación de contraseña, RBAC con roles y permisos, bloqueo anti fuerza bruta), preferencias de usuario (modo claro/oscuro y moneda), catálogo automotriz dominicano multi-categoría, multimedia, especificaciones técnicas, peritaje forense de 150 puntos, simulador financiero en RD$, solicitudes de contacto protegidas, reservas/citas privadas con entrega en plataforma cerrada y auditoría global inmutable.

---

## Índice

1. [Garantía Formal de Normalización (1FN, 2FN y 3FN)](#1-garantía-formal-de-normalización-1fn-2fn-y-3fn)
2. [Diagrama Entidad–Relación (ERD)](#2-diagrama-entidadrelación-erd)
3. [Extensiones y Tipos Enumerados (`ENUM`)](#3-extensiones-y-tipos-enumerados-enum)
4. [Tablas del Sistema (33 Tablas en 3FN)](#4-tablas-del-sistema-33-tablas-en-3fn)
5. [Vistas (`VIEW`) del Sistema (8 Vistas)](#5-vistas-view-del-sistema-8-vistas)
6. [Procedimientos Almacenados y Funciones (`PROCEDURE` / `FUNCTION`)](#6-procedimientos-almacenados-y-funciones-procedure--function)
7. [Disparadores (`TRIGGER`) Automáticos (9 Triggers)](#7-disparadores-trigger-automáticos-9-triggers)
8. [Datos Semilla (`SEED`) de Producción](#8-datos-semilla-seed-de-producción)

---

## 1. Garantía Formal de Normalización (1FN, 2FN y 3FN)

| Forma Normal | Regla Aplicada | Decisiones Implementadas en Este Esquema |
| :--- | :--- | :--- |
| **1FN (Atomicidad)** | Cero grupos repetitivos, cero arrays, cero atributos compuestos o formateados redundantes. | • Se eliminaron arrays como `plazos_permitidos SMALLINT[]` y se extrajeron a `planes_financiamiento_plazos`.<br>• Se eliminaron campos de tarjetas repetidos (`dato_clave_1`, `dato_clave_2`) moviéndolos a `catalogo_atributos_tecnicos` + `vehiculo_especificaciones`.<br>• Valores numéricos atómicos (`kilometraje_km`, `potencia_cv`, `torque_nm`) sin duplicar strings formateados (`'34,200 km'`). |
| **2FN (Dependencia Funcional Total)** | Ningún atributo no clave depende parcialmente de una clave primaria compuesta. | • En tablas puente (`rol_permisos`, `vehiculo_especificaciones`, `peritaje_evaluacion_puntos`) todo atributo no clave depende íntegramente de toda la clave compuesta.<br>• Las descripciones de atributos y puntos del peritaje residen en sus catálogos maestros (`catalogo_atributos_tecnicos`, `catalogo_puntos_peritaje`). |
| **3FN (Cero Dependencias Transitivas)** | Ningún atributo no clave depende de otro atributo no clave. | • `vehiculos` referencia **únicamente** `modelo_id` (la `marca_id` se obtiene por `modelos -> marcas`) y **únicamente** `sede_id` (la `provincia_id` se obtiene por `sedes_ateliers -> provincias`).<br>• Transmisión, tracción y combustible se normalizan en `tipos_transmision`, `tipos_traccion` y `tipos_combustible`.<br>• `vehiculos` almacena únicamente `precio_rd`; el precio en `US$` se calcula dinámicamente vía `monedas.tasa_respecto_rd`.<br>• `solicitudes_contacto` no duplica nombre, correo ni teléfono del cliente autenticado (se obtienen de `usuarios`).<br>• `peritajes_tecnicos` no almacena contadores derivados (`puntos_aprobados`); se calculan por agregación desde `peritaje_evaluacion_puntos`.<br>• Las imágenes principales viven únicamente en `vehiculo_imagenes` con índice parcial único `WHERE es_principal = TRUE`. |

---

## 2. Diagrama Entidad–Relación (ERD)

```mermaid
erDiagram
    ROLES ||--o{ ROL_PERMISOS : "tiene"
    PERMISOS ||--o{ ROL_PERMISOS : "asigna"
    ROLES ||--o{ USUARIOS : "clasifica"
    SEDES_ATELIERS ||--o{ USUARIOS : "asigna_asesor"

    USUARIOS ||--o{ TOKENS_VERIFICACION_CORREO : "verifica"
    USUARIOS ||--o{ TOKENS_RECUPERACION_PASSWORD : "recupera"
    USUARIOS ||--o{ SESIONES_USUARIO : "mantiene"
    USUARIOS ||--|| PREFERENCIAS_USUARIO : "configura"
    USUARIOS ||--o{ HISTORIAL_ACCESOS_AUTH : "audita"

    PROVINCIAS ||--o{ SEDES_ATELIERS : "ubica"
    MARCAS ||--o{ MODELOS : "agrupa"
    MODELOS ||--o{ VEHICULOS : "define"
    TIPOS_CARROCERIA ||--o{ VEHICULOS : "categoriza"
    TIPOS_TRANSMISION ||--o{ VEHICULOS : "equipa"
    TIPOS_TRACCION ||--o{ VEHICULOS : "tracciona"
    TIPOS_COMBUSTIBLE ||--o{ VEHICULOS : "alimenta"
    SEDES_ATELIERS ||--o{ VEHICULOS : "alberga"

    VEHICULOS ||--o{ VEHICULO_IMAGENES : "muestra"
    VEHICULOS ||--o{ VEHICULO_ESPECIFICACIONES : "posee"
    CATALOGO_ATRIBUTOS_TECNICOS ||--o{ VEHICULO_ESPECIFICACIONES : "tipifica"

    VEHICULOS ||--o{ PERITAJES_TECNICOS : "evalua"
    CATEGORIAS_PERITAJE ||--o{ CATALOGO_PUNTOS_PERITAJE : "agrupa"
    PERITAJES_TECNICOS ||--o{ PERITAJE_EVALUACION_PUNTOS : "contiene"
    CATALOGO_PUNTOS_PERITAJE ||--o{ PERITAJE_EVALUACION_PUNTOS : "define"

    PARAMETROS_FINANCIAMIENTO ||--o{ PLANES_FINANCIAMIENTO_PLAZOS : "ofrece"
    VEHICULOS ||--o{ SIMULACIONES_FINANCIAMIENTO : "calcula"
    PLANES_FINANCIAMIENTO_PLAZOS ||--o{ SIMULACIONES_FINANCIAMIENTO : "aplica"

    USUARIOS ||--o{ SOLICITUDES_CONTACTO : "envia"
    VEHICULOS ||--o{ SOLICITUDES_CONTACTO : "motiva"
    USUARIOS ||--o{ RESERVAS_CITAS : "agenda"
    VEHICULOS ||--o{ RESERVAS_CITAS : "aparta"
```

---

## 3. Extensiones y Tipos Enumerados (`ENUM`)

```sql
-- ============================================================================
-- AURA MOTORS DOMINICANA — EXTENSIONES Y TIPOS ENUMERADOS
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "unaccent";

CREATE TYPE enum_evento_auth AS ENUM (
  'REGISTRO',
  'VERIFICACION_CORREO',
  'LOGIN_EXITOSO',
  'LOGIN_FALLIDO',
  'REFRESH_TOKEN',
  'SOLICITUD_RECUPERACION',
  'CAMBIO_PASSWORD',
  'LOGOUT',
  'BLOQUEO_CUENTA'
);

CREATE TYPE enum_tema_visual AS ENUM ('dark', 'light');
CREATE TYPE enum_codigo_moneda AS ENUM ('RD', 'USD');

CREATE TYPE enum_condicion_vehiculo AS ENUM ('Nuevo', 'Usado');
CREATE TYPE enum_estado_inventario AS ENUM ('DISPONIBLE', 'RESERVADO', 'VENDIDO', 'EN_TRANSITO', 'INACTIVO');
CREATE TYPE enum_color_insignia AS ENUM ('ROJO', 'AMARILLO', 'VERDE', 'BLANCO');
CREATE TYPE enum_tema_imagen AS ENUM ('ANY', 'DARK', 'LIGHT');

CREATE TYPE enum_resultado_punto AS ENUM ('APROBADO', 'OBSERVACION', 'REEMPLAZADO', 'REPROBADO');
CREATE TYPE enum_estado_peritaje AS ENUM ('EN_PROCESO', 'APROBADO_CERTIFICADO', 'RECHAZADO');

CREATE TYPE enum_tipo_solicitud AS ENUM (
  'INFORMACION',
  'PRUEBA_MANEJO',
  'FINANCIAMIENTO',
  'RESERVA_UNIDAD',
  'ENCARGO_ESPECIAL',
  'VALORACION_TRADEIN'
);
CREATE TYPE enum_estado_solicitud AS ENUM ('PENDIENTE', 'EN_REVISION', 'CONTACTADO', 'AGENDADO', 'CERRADA', 'CANCELADA');
CREATE TYPE enum_tipo_cita AS ENUM ('TEST_DRIVE_PRIVADO', 'RESERVA_COMPRA', 'ENTREGA_LLAVES');
CREATE TYPE enum_estado_reserva AS ENUM ('SOLICITADA', 'CONFIRMADA', 'COMPLETADA', 'CANCELADA', 'EXPIRADA');
```

---

## 4. Tablas del Sistema (33 Tablas en 3FN)

### 4.1 Catálogos Maestros y Taxonomía Automotriz

```sql
-- 1. MONEDAS
CREATE TABLE monedas (
  codigo                enum_codigo_moneda PRIMARY KEY,
  nombre                VARCHAR(60) NOT NULL UNIQUE,
  simbolo               VARCHAR(10) NOT NULL,
  tasa_respecto_rd      NUMERIC(12, 4) NOT NULL CHECK (tasa_respecto_rd > 0),
  es_base               BOOLEAN NOT NULL DEFAULT FALSE,
  activa                BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. PROVINCIAS DE REPÚBLICA DOMINICANA
CREATE TABLE provincias (
  id_provincia          SERIAL PRIMARY KEY,
  slug                  VARCHAR(60) NOT NULL UNIQUE,
  nombre                VARCHAR(100) NOT NULL UNIQUE,
  etiqueta_filtro       VARCHAR(120) NOT NULL,
  zona_geografica       VARCHAR(40) NOT NULL,
  disponible_entrega    BOOLEAN NOT NULL DEFAULT TRUE,
  orden_visual          SMALLINT NOT NULL DEFAULT 10
);

-- 3. SEDES Y ATELIERS (Depende de provincia_id)
CREATE TABLE sedes_ateliers (
  id_sede               SERIAL PRIMARY KEY,
  provincia_id          INT NOT NULL REFERENCES provincias(id_provincia) ON DELETE RESTRICT,
  codigo_sede           VARCHAR(30) NOT NULL UNIQUE,
  nombre_comercial      VARCHAR(120) NOT NULL,
  etiqueta_ui           VARCHAR(60) NOT NULL,
  direccion             TEXT NOT NULL,
  telefono              VARCHAR(30) NOT NULL,
  whatsapp_directo      VARCHAR(30),
  correo                VARCHAR(120) NOT NULL UNIQUE,
  horario_atencion      VARCHAR(180) NOT NULL,
  superficie_m2         INT CHECK (superficie_m2 > 0),
  es_sede_principal     BOOLEAN NOT NULL DEFAULT FALSE,
  activa                BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. MARCAS DE VEHÍCULOS
CREATE TABLE marcas (
  id_marca              SERIAL PRIMARY KEY,
  slug                  VARCHAR(60) NOT NULL UNIQUE,
  nombre                VARCHAR(80) NOT NULL UNIQUE,
  etiqueta_filtro       VARCHAR(100) NOT NULL,
  pais_origen           VARCHAR(60) NOT NULL,
  logo_url              TEXT,
  orden_filtro          SMALLINT NOT NULL DEFAULT 50,
  activa                BOOLEAN NOT NULL DEFAULT TRUE
);

-- 5. MODELOS DE VEHÍCULOS (Depende de marca_id)
CREATE TABLE modelos (
  id_modelo             SERIAL PRIMARY KEY,
  marca_id              INT NOT NULL REFERENCES marcas(id_marca) ON DELETE RESTRICT,
  slug                  VARCHAR(80) NOT NULL,
  nombre                VARCHAR(80) NOT NULL,
  etiqueta_filtro       VARCHAR(120) NOT NULL,
  apodo_dominicano      VARCHAR(80),
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (marca_id, slug)
);

-- 6. TIPOS DE CARROCERÍA (11 tipos + Ver Todos en UI)
CREATE TABLE tipos_carroceria (
  id_tipo               SERIAL PRIMARY KEY,
  clave_filtro          VARCHAR(40) NOT NULL UNIQUE,
  nombre_mostrar        VARCHAR(60) NOT NULL UNIQUE,
  descripcion           VARCHAR(200),
  columna_panel         SMALLINT NOT NULL CHECK (columna_panel IN (1, 2)),
  orden_panel           SMALLINT NOT NULL,
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (columna_panel, orden_panel)
);

-- 7. TIPOS DE TRANSMISIÓN (Normalización 3FN de transmisiones)
CREATE TABLE tipos_transmision (
  id_transmision        SMALLSERIAL PRIMARY KEY,
  nombre                VARCHAR(80) NOT NULL UNIQUE,
  velocidades           SMALLINT CHECK (velocidades > 0),
  es_automatica         BOOLEAN NOT NULL DEFAULT TRUE
);

-- 8. TIPOS DE TRACCIÓN (Normalización 3FN de tracciones)
CREATE TABLE tipos_traccion (
  id_traccion           SMALLSERIAL PRIMARY KEY,
  codigo                VARCHAR(20) NOT NULL UNIQUE,
  nombre                VARCHAR(80) NOT NULL UNIQUE
);

-- 9. TIPOS DE COMBUSTIBLE (Normalización 3FN de combustibles)
CREATE TABLE tipos_combustible (
  id_combustible        SMALLSERIAL PRIMARY KEY,
  codigo                VARCHAR(30) NOT NULL UNIQUE,
  nombre                VARCHAR(100) NOT NULL UNIQUE,
  es_ecologico          BOOLEAN NOT NULL DEFAULT FALSE
);
```

### 4.2 Seguridad, Autenticación 100% Real (RBAC, Tokens y Auditoría)

```sql
-- 10. ROLES DE SISTEMA
CREATE TABLE roles (
  id_rol                SMALLSERIAL PRIMARY KEY,
  codigo                VARCHAR(40) NOT NULL UNIQUE,
  nombre                VARCHAR(80) NOT NULL UNIQUE,
  descripcion           TEXT,
  nivel_privilegio      SMALLINT NOT NULL CHECK (nivel_privilegio >= 1)
);

-- 11. PERMISOS GRANULARES
CREATE TABLE permisos (
  id_permiso            SMALLSERIAL PRIMARY KEY,
  clave                 VARCHAR(80) NOT NULL UNIQUE, -- Ej: 'contacto:crear', 'reserva:crear', 'vehiculo:editar'
  modulo                VARCHAR(40) NOT NULL,
  descripcion           TEXT NOT NULL
);

-- 12. ASIGNACIÓN ROLES <-> PERMISOS (3FN)
CREATE TABLE rol_permisos (
  rol_id                SMALLINT NOT NULL REFERENCES roles(id_rol) ON DELETE CASCADE,
  permiso_id            SMALLINT NOT NULL REFERENCES permisos(id_permiso) ON DELETE CASCADE,
  PRIMARY KEY (rol_id, permiso_id)
);

-- 13. USUARIOS REALES (Contraseña obligatoria con hash bcrypt)
CREATE TABLE usuarios (
  id_usuario            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rol_id                SMALLINT NOT NULL REFERENCES roles(id_rol) ON DELETE RESTRICT,
  sede_asignada_id      INT REFERENCES sedes_ateliers(id_sede) ON DELETE SET NULL,
  nombre_completo       VARCHAR(150) NOT NULL,
  correo_electronico    VARCHAR(180) NOT NULL UNIQUE,
  telefono_whatsapp     VARCHAR(40) NOT NULL,
  cedula_rnc            VARCHAR(20) UNIQUE,
  password_hash         TEXT NOT NULL,
  correo_verificado     BOOLEAN NOT NULL DEFAULT FALSE,
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  intentos_fallidos     SMALLINT NOT NULL DEFAULT 0 CHECK (intentos_fallidos >= 0),
  bloqueado_hasta       TIMESTAMPTZ,
  ultimo_acceso_en      TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_correo_valido CHECK (correo_electronico ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$')
);

-- 14. TOKENS DE VERIFICACIÓN DE CORREO ELECTRÓNICO
CREATE TABLE tokens_verificacion_correo (
  id_token              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  token_hash            VARCHAR(128) NOT NULL UNIQUE,
  expira_en             TIMESTAMPTZ NOT NULL,
  usado_en              TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. TOKENS DE RECUPERACIÓN DE CONTRASEÑA
CREATE TABLE tokens_recuperacion_password (
  id_token              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  token_hash            VARCHAR(128) NOT NULL UNIQUE,
  ip_solicitud          INET,
  expira_en             TIMESTAMPTZ NOT NULL,
  usado_en              TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. SESIONES ACTIVAS (Access + Refresh Token Hash)
CREATE TABLE sesiones_usuario (
  id_sesion             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  access_token_hash     VARCHAR(128) NOT NULL UNIQUE,
  refresh_token_hash    VARCHAR(128) NOT NULL UNIQUE,
  ip_origen             INET,
  user_agent            TEXT,
  expira_en             TIMESTAMPTZ NOT NULL,
  revocada              BOOLEAN NOT NULL DEFAULT FALSE,
  revocada_en           TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. PREFERENCIAS DEL USUARIO (Tema Visual Claro/Oscuro y Moneda)
CREATE TABLE preferencias_usuario (
  usuario_id            UUID PRIMARY KEY REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  tema_visual           enum_tema_visual NOT NULL DEFAULT 'dark',
  moneda_preferida      enum_codigo_moneda NOT NULL DEFAULT 'RD' REFERENCES monedas(codigo),
  sede_preferida_id     INT REFERENCES sedes_ateliers(id_sede) ON DELETE SET NULL,
  recibir_alertas_stock BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. HISTORIAL INMUTABLE DE ACCESOS Y EVENTOS DE AUTENTICACIÓN
CREATE TABLE historial_accesos_auth (
  id_evento_auth        BIGSERIAL PRIMARY KEY,
  usuario_id            UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  identificador_usado   VARCHAR(180) NOT NULL,
  tipo_evento           enum_evento_auth NOT NULL,
  exitoso               BOOLEAN NOT NULL,
  ip_origen             INET,
  user_agent            TEXT,
  detalle               TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### 4.3 Inventario, Multimedia, Especificaciones y Peritaje 150 Puntos

```sql
-- 19. VEHÍCULOS (3FN estricta: sin marca_id, sin provincia_id, sin precio_usd redundante)
CREATE TABLE vehiculos (
  id_vehiculo           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku                   VARCHAR(30) NOT NULL UNIQUE,
  vin_chasis            VARCHAR(30) UNIQUE,
  modelo_id             INT NOT NULL REFERENCES modelos(id_modelo) ON DELETE RESTRICT,
  tipo_carroceria_id    INT NOT NULL REFERENCES tipos_carroceria(id_tipo) ON DELETE RESTRICT,
  sede_id               INT NOT NULL REFERENCES sedes_ateliers(id_sede) ON DELETE RESTRICT,
  transmision_id        SMALLINT NOT NULL REFERENCES tipos_transmision(id_transmision) ON DELETE RESTRICT,
  traccion_id           SMALLINT NOT NULL REFERENCES tipos_traccion(id_traccion) ON DELETE RESTRICT,
  combustible_id        SMALLINT NOT NULL REFERENCES tipos_combustible(id_combustible) ON DELETE RESTRICT,

  titulo                VARCHAR(180) NOT NULL,
  titulo_corto          VARCHAR(100) NOT NULL,
  etiqueta_categoria_ui VARCHAR(80),
  anio                  SMALLINT NOT NULL CHECK (anio BETWEEN 1990 AND 2030),
  condicion             enum_condicion_vehiculo NOT NULL,
  estado_inventario     enum_estado_inventario NOT NULL DEFAULT 'DISPONIBLE',

  precio_rd             NUMERIC(14, 2) NOT NULL CHECK (precio_rd > 0),
  impuestos_incluidos   BOOLEAN NOT NULL DEFAULT TRUE,
  kilometraje_km        INTEGER NOT NULL DEFAULT 0 CHECK (kilometraje_km >= 0),
  potencia_cv           SMALLINT NOT NULL CHECK (potencia_cv > 0),
  torque_nm             SMALLINT CHECK (torque_nm > 0),
  capacidad_pasajeros   SMALLINT NOT NULL DEFAULT 5 CHECK (capacidad_pasajeros > 0),
  capacidad_carga_kg    SMALLINT CHECK (capacidad_carga_kg >= 0),

  insignia_texto        VARCHAR(60) NOT NULL,
  insignia_color        enum_color_insignia NOT NULL DEFAULT 'ROJO',
  badge_secundario      VARCHAR(40),
  descripcion           TEXT NOT NULL,
  garantia_meses        SMALLINT NOT NULL DEFAULT 24 CHECK (garantia_meses >= 0),
  es_destacado_home     BOOLEAN NOT NULL DEFAULT FALSE,
  orden_destacado       SMALLINT NOT NULL DEFAULT 100,
  vistas_totales        INTEGER NOT NULL DEFAULT 0 CHECK (vistas_totales >= 0),

  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_nuevo_kilometraje_cero CHECK (condicion <> 'Nuevo' OR kilometraje_km = 0)
);

-- 20. IMÁGENES DE VEHÍCULOS (Una única imagen principal por vehículo)
CREATE TABLE vehiculo_imagenes (
  id_imagen             SERIAL PRIMARY KEY,
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE CASCADE,
  url                   TEXT NOT NULL,
  texto_alternativo     VARCHAR(180) NOT NULL,
  tema_recomendado      enum_tema_imagen NOT NULL DEFAULT 'ANY',
  es_principal          BOOLEAN NOT NULL DEFAULT FALSE,
  orden                 SMALLINT NOT NULL DEFAULT 1 CHECK (orden >= 1),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX uq_vehiculo_imagen_principal ON vehiculo_imagenes (vehiculo_id) WHERE es_principal = TRUE;

-- 21. CATÁLOGO DE ATRIBUTOS TÉCNICOS (1FN / 3FN)
CREATE TABLE catalogo_atributos_tecnicos (
  id_atributo           SERIAL PRIMARY KEY,
  grupo                 VARCHAR(60) NOT NULL, -- 'Motor', 'Confort', 'Seguridad', 'Exterior'
  nombre                VARCHAR(80) NOT NULL UNIQUE,
  unidad_medida         VARCHAR(30)
);

-- 22. ESPECIFICACIONES POR VEHÍCULO (Clave compuesta PK en 2FN y 3FN)
CREATE TABLE vehiculo_especificaciones (
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE CASCADE,
  atributo_id           INT NOT NULL REFERENCES catalogo_atributos_tecnicos(id_atributo) ON DELETE RESTRICT,
  valor                 VARCHAR(180) NOT NULL,
  destacado_tarjeta     BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (vehiculo_id, atributo_id)
);

-- 23. CATEGORÍAS DE PERITAJE
CREATE TABLE categorias_peritaje (
  id_categoria          SMALLSERIAL PRIMARY KEY,
  nombre                VARCHAR(80) NOT NULL UNIQUE,
  orden                 SMALLINT NOT NULL UNIQUE
);

-- 24. CATÁLOGO MAESTRO DE LOS 150 PUNTOS DE PERITAJE (3FN)
CREATE TABLE catalogo_puntos_peritaje (
  numero_punto          SMALLINT PRIMARY KEY CHECK (numero_punto BETWEEN 1 AND 150),
  categoria_id          SMALLINT NOT NULL REFERENCES categorias_peritaje(id_categoria) ON DELETE RESTRICT,
  descripcion_item      VARCHAR(160) NOT NULL UNIQUE
);

-- 25. PERITAJES TÉCNICOS FORENSES
CREATE TABLE peritajes_tecnicos (
  id_peritaje           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE CASCADE,
  inspector_id          UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  codigo_certificado    VARCHAR(40) NOT NULL UNIQUE,
  fecha_inspeccion      DATE NOT NULL DEFAULT CURRENT_DATE,
  sin_siniestros        BOOLEAN NOT NULL DEFAULT TRUE,
  kilometraje_verificado BOOLEAN NOT NULL DEFAULT TRUE,
  espesor_pintura_micras NUMERIC(6, 2) CHECK (espesor_pintura_micras > 0),
  escaneo_obd2_limpio   BOOLEAN NOT NULL DEFAULT TRUE,
  compresion_motor_ok   BOOLEAN NOT NULL DEFAULT TRUE,
  estado                enum_estado_peritaje NOT NULL DEFAULT 'EN_PROCESO',
  observaciones         TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 26. EVALUACIÓN INDIVIDUAL DE PUNTOS POR PERITAJE (2FN / 3FN)
CREATE TABLE peritaje_evaluacion_puntos (
  peritaje_id           UUID NOT NULL REFERENCES peritajes_tecnicos(id_peritaje) ON DELETE CASCADE,
  numero_punto          SMALLINT NOT NULL REFERENCES catalogo_puntos_peritaje(numero_punto) ON DELETE RESTRICT,
  resultado             enum_resultado_punto NOT NULL DEFAULT 'APROBADO',
  nota_tecnica          TEXT,
  PRIMARY KEY (peritaje_id, numero_punto)
);
```

### 4.4 Simulador Financiero (100% Atómico), Contacto y Reservas

```sql
-- 27. PARÁMETROS GENERALES DE FINANCIAMIENTO
CREATE TABLE parametros_financiamiento (
  id_config             SMALLSERIAL PRIMARY KEY,
  moneda_codigo         enum_codigo_moneda NOT NULL REFERENCES monedas(codigo),
  tasa_anual_defecto    NUMERIC(5, 2) NOT NULL CHECK (tasa_anual_defecto >= 0),
  inicial_minimo_pct    NUMERIC(5, 2) NOT NULL DEFAULT 0.00 CHECK (inicial_minimo_pct >= 0),
  inicial_defecto_pct   NUMERIC(5, 2) NOT NULL DEFAULT 20.00,
  inicial_maximo_pct    NUMERIC(5, 2) NOT NULL DEFAULT 60.00 CHECK (inicial_maximo_pct <= 100),
  paso_slider_rd        NUMERIC(12, 2) NOT NULL DEFAULT 25000.00 CHECK (paso_slider_rd > 0),
  tiempo_preaprobacion_h SMALLINT NOT NULL DEFAULT 24 CHECK (tiempo_preaprobacion_h > 0),
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_porcentajes_inicial CHECK (inicial_minimo_pct <= inicial_defecto_pct AND inicial_defecto_pct <= inicial_maximo_pct)
);

-- 28. PLANES Y PLAZOS DE FINANCIAMIENTO (Cumple 1FN: elimina el array)
CREATE TABLE planes_financiamiento_plazos (
  id_plazo              SMALLSERIAL PRIMARY KEY,
  config_id             SMALLINT NOT NULL REFERENCES parametros_financiamiento(id_config) ON DELETE CASCADE,
  plazo_meses           SMALLINT NOT NULL CHECK (plazo_meses > 0),
  tasa_anual_especifica NUMERIC(5, 2) CHECK (tasa_anual_especifica >= 0),
  es_defecto            BOOLEAN NOT NULL DEFAULT FALSE,
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (config_id, plazo_meses)
);

-- 29. HISTORIAL DE SIMULACIONES FINANCIERAS (Sin atributos calculados redundantes)
CREATE TABLE simulaciones_financiamiento (
  id_simulacion         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE CASCADE,
  usuario_id            UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  plazo_id              SMALLINT NOT NULL REFERENCES planes_financiamiento_plazos(id_plazo) ON DELETE RESTRICT,
  precio_snapshot_rd    NUMERIC(14, 2) NOT NULL CHECK (precio_snapshot_rd > 0),
  entrada_inicial_rd    NUMERIC(14, 2) NOT NULL CHECK (entrada_inicial_rd >= 0),
  tasa_anual_aplicada   NUMERIC(5, 2) NOT NULL CHECK (tasa_anual_aplicada >= 0),
  cuota_mensual_calc_rd NUMERIC(14, 2) NOT NULL CHECK (cuota_mensual_calc_rd >= 0),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_entrada_no_excede_precio CHECK (entrada_inicial_rd <= precio_snapshot_rd)
);

-- 30. SOLICITUDES DE CONTACTO (3FN: datos personales vienen de usuario_id autenticado)
CREATE TABLE solicitudes_contacto (
  id_solicitud          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_seguimiento    VARCHAR(30) NOT NULL UNIQUE,
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  vehiculo_id           UUID REFERENCES vehiculos(id_vehiculo) ON DELETE SET NULL,
  sede_preferida_id     INT NOT NULL REFERENCES sedes_ateliers(id_sede) ON DELETE RESTRICT,
  asesor_asignado_id    UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  vehiculo_interes_ref  VARCHAR(150),
  tipo_solicitud        enum_tipo_solicitud NOT NULL DEFAULT 'INFORMACION',
  comentarios           TEXT,
  estado                enum_estado_solicitud NOT NULL DEFAULT 'PENDIENTE',
  origen_pagina         VARCHAR(60) NOT NULL DEFAULT 'contacto.html',
  respondido_en         TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 31. RESERVAS DE UNIDADES Y CITAS PRIVADAS
CREATE TABLE reservas_citas (
  id_reserva            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_reserva        VARCHAR(30) NOT NULL UNIQUE,
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE RESTRICT,
  sede_id               INT NOT NULL REFERENCES sedes_ateliers(id_sede) ON DELETE RESTRICT,
  asesor_id             UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  solicitud_contacto_id UUID REFERENCES solicitudes_contacto(id_solicitud) ON DELETE SET NULL,
  tipo_cita             enum_tipo_cita NOT NULL,
  fecha_hora_cita       TIMESTAMPTZ NOT NULL,
  monto_separacion_rd   NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (monto_separacion_rd >= 0),
  requiere_plataforma   BOOLEAN NOT NULL DEFAULT FALSE,
  provincia_entrega_id  INT REFERENCES provincias(id_provincia) ON DELETE RESTRICT,
  direccion_entrega     TEXT,
  estado                enum_estado_reserva NOT NULL DEFAULT 'SOLICITADA',
  notas_privadas        TEXT,
  expira_en             TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_entrega_plataforma_completa CHECK (
    requiere_plataforma = FALSE OR (provincia_entrega_id IS NOT NULL AND COALESCE(TRIM(direccion_entrega), '') <> '')
  )
);
```

### 4.5 Contenido Editorial y Auditoría Global

```sql
-- 32. CONFIGURACIÓN EDITORIAL Y MEDIA DEL SITIO
CREATE TABLE configuracion_editorial_sitio (
  clave                 VARCHAR(80) PRIMARY KEY,
  seccion               VARCHAR(60) NOT NULL,
  titulo                VARCHAR(180) NOT NULL,
  subtitulo             VARCHAR(180),
  contenido             TEXT,
  media_url_principal   TEXT,
  media_url_respaldo    TEXT,
  poster_url            TEXT,
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 33. BITÁCORA INMUTABLE DE AUDITORÍA DE TABLAS CRÍTICAS
CREATE TABLE auditoria_eventos (
  id_auditoria          BIGSERIAL PRIMARY KEY,
  tabla_afectada        VARCHAR(60) NOT NULL,
  registro_id           TEXT NOT NULL,
  operacion             VARCHAR(10) NOT NULL CHECK (operacion IN ('INSERT', 'UPDATE', 'DELETE')),
  usuario_actor_id      UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  datos_anteriores      JSONB,
  datos_nuevos          JSONB,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ÍNDICES ESTRATÉGICOS DE RENDIMIENTO
CREATE INDEX idx_vehiculos_catalogo ON vehiculos (condicion, estado_inventario, modelo_id, anio, precio_rd);
CREATE INDEX idx_vehiculos_tipo ON vehiculos (tipo_carroceria_id) WHERE estado_inventario = 'DISPONIBLE';
CREATE INDEX idx_vehiculos_destacados ON vehiculos (es_destacado_home, orden_destacado);
CREATE INDEX idx_sesiones_activas ON sesiones_usuario (access_token_hash) WHERE revocada = FALSE;
CREATE INDEX idx_auth_historial_fallos ON historial_accesos_auth (usuario_id, created_at DESC) WHERE tipo_evento = 'LOGIN_FALLIDO';
CREATE INDEX idx_solicitudes_bandeja ON solicitudes_contacto (estado, sede_preferida_id, created_at DESC);
CREATE INDEX idx_reservas_vehiculo ON reservas_citas (vehiculo_id, estado);
```

---

## 5. Vistas (`VIEW`) del Sistema (8 Vistas)

```sql
-- 1. CATÁLOGO MAESTRO CONSOLIDADO (Reconstruye todos los Joins 3FN en una vista lista para la API/Frontend)
CREATE OR REPLACE VIEW vw_catalogo_vehiculos_completo AS
SELECT
  v.id_vehiculo,
  v.sku,
  v.vin_chasis,
  v.titulo,
  v.titulo_corto,
  v.etiqueta_categoria_ui,
  m.nombre AS marca,
  m.slug AS marca_slug,
  mo.nombre AS modelo,
  mo.slug AS modelo_slug,
  mo.apodo_dominicano,
  tc.clave_filtro AS tipo_carroceria_clave,
  tc.nombre_mostrar AS tipo_carroceria,
  v.anio,
  v.condicion,
  v.estado_inventario,
  v.precio_rd,
  ROUND(v.precio_rd / mon_usd.tasa_respecto_rd, 2) AS precio_usd_referencial,
  CONCAT('RD$ ', TO_CHAR(v.precio_rd, 'FM999,999,999')) AS precio_rd_formateado,
  v.impuestos_incluidos,
  v.kilometraje_km,
  CASE WHEN v.kilometraje_km = 0 THEN '0 km' ELSE CONCAT(TO_CHAR(v.kilometraje_km, 'FM999,999'), ' km') END AS kilometraje_formateado,
  v.potencia_cv,
  v.torque_nm,
  tt.nombre AS transmision,
  ttr.nombre AS traccion,
  tco.nombre AS combustible,
  v.capacidad_pasajeros,
  v.capacidad_carga_kg,
  v.insignia_texto,
  v.insignia_color,
  v.badge_secundario,
  v.descripcion,
  v.garantia_meses,
  v.es_destacado_home,
  v.orden_destacado,
  img.url AS imagen_principal_url,
  img.texto_alternativo AS imagen_principal_alt,
  p.slug AS provincia_slug,
  p.nombre AS provincia,
  p.etiqueta_filtro AS provincia_filtro,
  s.id_sede,
  s.codigo_sede,
  s.nombre_comercial AS sede,
  pt.codigo_certificado AS codigo_peritaje,
  pt.estado AS peritaje_estado,
  pt.puntos_aprobados
FROM vehiculos v
JOIN modelos mo ON mo.id_modelo = v.modelo_id
JOIN marcas m ON m.id_marca = mo.marca_id
JOIN tipos_carroceria tc ON tc.id_tipo = v.tipo_carroceria_id
JOIN sedes_ateliers s ON s.id_sede = v.sede_id
JOIN provincias p ON p.id_provincia = s.provincia_id
JOIN tipos_transmision tt ON tt.id_transmision = v.transmision_id
JOIN tipos_traccion ttr ON ttr.id_traccion = v.traccion_id
JOIN tipos_combustible tco ON tco.id_combustible = v.combustible_id
JOIN monedas mon_usd ON mon_usd.codigo = 'USD'
LEFT JOIN vehiculo_imagenes img ON img.vehiculo_id = v.id_vehiculo AND img.es_principal = TRUE
LEFT JOIN LATERAL (
  SELECT
    p_tec.codigo_certificado,
    p_tec.estado,
    COUNT(ep.numero_punto) FILTER (WHERE ep.resultado = 'APROBADO')::SMALLINT AS puntos_aprobados
  FROM peritajes_tecnicos p_tec
  LEFT JOIN peritaje_evaluacion_puntos ep ON ep.peritaje_id = p_tec.id_peritaje
  WHERE p_tec.vehiculo_id = v.id_vehiculo
  GROUP BY p_tec.id_peritaje, p_tec.codigo_certificado, p_tec.estado, p_tec.fecha_inspeccion
  ORDER BY p_tec.fecha_inspeccion DESC
  LIMIT 1
) pt ON TRUE;

-- 2. VEHÍCULOS NUEVOS (0 KM)
CREATE OR REPLACE VIEW vw_vehiculos_nuevos_0km AS
SELECT *
FROM vw_catalogo_vehiculos_completo
WHERE condicion = 'Nuevo'
  AND estado_inventario IN ('DISPONIBLE', 'RESERVADO')
ORDER BY orden_destacado ASC, precio_rd DESC;

-- 3. VEHÍCULOS USADOS CERTIFICADOS
CREATE OR REPLACE VIEW vw_vehiculos_usados_certificados AS
SELECT *
FROM vw_catalogo_vehiculos_completo
WHERE condicion = 'Usado'
  AND estado_inventario IN ('DISPONIBLE', 'RESERVADO')
ORDER BY orden_destacado ASC, anio DESC;

-- 4. PANEL DE TIPOS Y RANGOS PARA BUSCADOR DOMINICANO
CREATE OR REPLACE VIEW vw_filtros_disponibles_dominicana AS
SELECT
  tc.clave_filtro,
  tc.nombre_mostrar,
  tc.columna_panel,
  tc.orden_panel,
  COUNT(v.id_vehiculo) FILTER (WHERE v.estado_inventario = 'DISPONIBLE') AS unidades_disponibles,
  MIN(v.precio_rd) FILTER (WHERE v.estado_inventario = 'DISPONIBLE') AS precio_min_rd,
  MAX(v.precio_rd) FILTER (WHERE v.estado_inventario = 'DISPONIBLE') AS precio_max_rd
FROM tipos_carroceria tc
LEFT JOIN vehiculos v ON v.tipo_carroceria_id = tc.id_tipo
WHERE tc.activo = TRUE
GROUP BY tc.id_tipo, tc.clave_filtro, tc.nombre_mostrar, tc.columna_panel, tc.orden_panel
ORDER BY tc.columna_panel, tc.orden_panel;

-- 5. CUOTA FINANCIERA REFERENCIAL POR DEFECTO EN RD$ (20% Inicial, Plazo Default)
CREATE OR REPLACE VIEW vw_resumen_financiamiento_vehiculos AS
SELECT
  v.id_vehiculo,
  v.sku,
  v.titulo,
  v.precio_rd,
  ROUND(v.precio_rd * (pf.inicial_defecto_pct / 100.0), 2) AS inicial_sugerido_rd,
  ROUND(v.precio_rd * (1 - pf.inicial_defecto_pct / 100.0), 2) AS monto_financiar_rd,
  COALESCE(pp.tasa_anual_especifica, pf.tasa_anual_defecto) AS tasa_anual_aplicada,
  pp.plazo_meses AS plazo_defecto_meses,
  ROUND(
    (
      (v.precio_rd * (1 - pf.inicial_defecto_pct / 100.0)) *
      ((COALESCE(pp.tasa_anual_especifica, pf.tasa_anual_defecto) / 100.0) / 12.0) *
      POWER(1 + ((COALESCE(pp.tasa_anual_especifica, pf.tasa_anual_defecto) / 100.0) / 12.0), pp.plazo_meses)
    ) /
    NULLIF(POWER(1 + ((COALESCE(pp.tasa_anual_especifica, pf.tasa_anual_defecto) / 100.0) / 12.0), pp.plazo_meses) - 1, 0),
    0
  ) AS cuota_mensual_estimada_rd
FROM vehiculos v
JOIN parametros_financiamiento pf ON pf.activo = TRUE
JOIN planes_financiamiento_plazos pp ON pp.config_id = pf.id_config AND pp.es_defecto = TRUE AND pp.activo = TRUE
WHERE v.estado_inventario = 'DISPONIBLE';

-- 6. BANDEJA DE SOLICITUDES DE CONTACTO (Reconstruye datos de usuario vía JOIN 3FN)
CREATE OR REPLACE VIEW vw_bandeja_solicitudes_contacto AS
SELECT
  sc.id_solicitud,
  sc.codigo_seguimiento,
  sc.estado,
  sc.tipo_solicitud,
  u.nombre_completo AS cliente_nombre,
  u.telefono_whatsapp AS cliente_telefono,
  u.correo_electronico AS cliente_correo,
  COALESCE(v.titulo, sc.vehiculo_interes_ref, 'Encargo Especial') AS vehiculo_solicitado,
  v.sku AS vehiculo_sku,
  s.nombre_comercial AS sede_preferida,
  asesor.nombre_completo AS asesor_asignado,
  sc.comentarios,
  sc.created_at,
  sc.respondido_en
FROM solicitudes_contacto sc
JOIN usuarios u ON u.id_usuario = sc.usuario_id
JOIN sedes_ateliers s ON s.id_sede = sc.sede_preferida_id
LEFT JOIN vehiculos v ON v.id_vehiculo = sc.vehiculo_id
LEFT JOIN usuarios asesor ON asesor.id_usuario = sc.asesor_asignado_id
ORDER BY sc.created_at DESC;

-- 7. AGENDA PRIVADA DE RESERVAS Y ENTREGAS EN PLATAFORMA
CREATE OR REPLACE VIEW vw_agenda_citas_reservas AS
SELECT
  rc.id_reserva,
  rc.codigo_reserva,
  rc.tipo_cita,
  rc.estado,
  rc.fecha_hora_cita,
  u.nombre_completo AS cliente_nombre,
  u.telefono_whatsapp AS cliente_telefono,
  u.correo_electronico AS cliente_correo,
  v.sku,
  v.titulo AS vehiculo,
  v.precio_rd,
  s.nombre_comercial AS sede,
  rc.requiere_plataforma,
  pe.nombre AS provincia_entrega,
  rc.direccion_entrega,
  rc.monto_separacion_rd
FROM reservas_citas rc
JOIN usuarios u ON u.id_usuario = rc.usuario_id
JOIN vehiculos v ON v.id_vehiculo = rc.vehiculo_id
JOIN sedes_ateliers s ON s.id_sede = rc.sede_id
LEFT JOIN provincias pe ON pe.id_provincia = rc.provincia_entrega_id
ORDER BY rc.fecha_hora_cita ASC;

-- 8. SESIONES REALES ACTIVAS CON ROLES Y PREFERENCIAS
CREATE OR REPLACE VIEW vw_sesiones_activas_usuarios AS
SELECT
  se.id_sesion,
  u.id_usuario,
  u.nombre_completo,
  u.correo_electronico,
  u.correo_verificado,
  r.codigo AS rol_codigo,
  r.nombre AS rol_nombre,
  pu.tema_visual,
  pu.moneda_preferida,
  se.ip_origen,
  se.created_at AS inicio_sesion,
  se.expira_en
FROM sesiones_usuario se
JOIN usuarios u ON u.id_usuario = se.usuario_id
JOIN roles r ON r.id_rol = u.rol_id
LEFT JOIN preferencias_usuario pu ON pu.usuario_id = u.id_usuario
WHERE se.revocada = FALSE
  AND se.expira_en > NOW();
```

---

## 6. Procedimientos Almacenados y Funciones (`PROCEDURE` / `FUNCTION`)

```sql
-- ============================================================================
-- 1. SP_REGISTRAR_USUARIO: Alta real con bcrypt + token de verificación de correo
-- ============================================================================
CREATE OR REPLACE PROCEDURE sp_registrar_usuario(
  IN  p_nombre_completo     VARCHAR(150),
  IN  p_correo              VARCHAR(180),
  IN  p_telefono            VARCHAR(40),
  IN  p_password_plano      TEXT,
  IN  p_cedula_rnc          VARCHAR(20) DEFAULT NULL,
  IN  p_tema_inicial        enum_tema_visual DEFAULT 'dark',
  OUT p_usuario_id          UUID,
  OUT p_token_verificacion  TEXT
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_rol_cliente SMALLINT;
BEGIN
  IF LENGTH(COALESCE(p_password_plano, '')) < 8 THEN
    RAISE EXCEPTION 'La contraseña debe tener al menos 8 caracteres';
  END IF;

  SELECT id_rol INTO v_rol_cliente FROM roles WHERE codigo = 'CLIENTE_VIP';
  IF v_rol_cliente IS NULL THEN
    RAISE EXCEPTION 'Rol CLIENTE_VIP no configurado';
  END IF;

  IF EXISTS (SELECT 1 FROM usuarios WHERE LOWER(correo_electronico) = LOWER(TRIM(p_correo))) THEN
    RAISE EXCEPTION 'El correo % ya está registrado', p_correo;
  END IF;

  INSERT INTO usuarios (
    rol_id, nombre_completo, correo_electronico, telefono_whatsapp,
    cedula_rnc, password_hash, correo_verificado, activo
  ) VALUES (
    v_rol_cliente,
    INITCAP(TRIM(p_nombre_completo)),
    LOWER(TRIM(p_correo)),
    TRIM(p_telefono),
    NULLIF(TRIM(p_cedula_rnc), ''),
    crypt(p_password_plano, gen_salt('bf', 12)),
    FALSE,
    TRUE
  )
  RETURNING id_usuario INTO p_usuario_id;

  UPDATE preferencias_usuario
  SET tema_visual = p_tema_inicial
  WHERE usuario_id = p_usuario_id;

  p_token_verificacion := encode(gen_random_bytes(32), 'hex');

  INSERT INTO tokens_verificacion_correo (usuario_id, token_hash, expira_en)
  VALUES (p_usuario_id, encode(digest(p_token_verificacion, 'sha256'), 'hex'), NOW() + INTERVAL '24 hours');

  INSERT INTO historial_accesos_auth (usuario_id, identificador_usado, tipo_evento, exitoso, detalle)
  VALUES (p_usuario_id, LOWER(TRIM(p_correo)), 'REGISTRO', TRUE, 'Cuenta registrada; verificación de correo emitida');
END;
$$;

-- ============================================================================
-- 2. SP_VERIFICAR_CORREO: Validación criptográfica del token de activación
-- ============================================================================
CREATE OR REPLACE PROCEDURE sp_verificar_correo(IN p_token_plano TEXT)
LANGUAGE plpgsql
AS $$
DECLARE
  v_token RECORD;
BEGIN
  SELECT * INTO v_token
  FROM tokens_verificacion_correo
  WHERE token_hash = encode(digest(p_token_plano, 'sha256'), 'hex')
    AND usado_en IS NULL
    AND expira_en > NOW()
  FOR UPDATE;

  IF v_token.id_token IS NULL THEN
    RAISE EXCEPTION 'Token de verificación inválido o expirado';
  END IF;

  UPDATE tokens_verificacion_correo SET usado_en = NOW() WHERE id_token = v_token.id_token;
  UPDATE usuarios SET correo_verificado = TRUE WHERE id_usuario = v_token.usuario_id;

  INSERT INTO historial_accesos_auth (usuario_id, identificador_usado, tipo_evento, exitoso, detalle)
  VALUES (v_token.usuario_id, v_token.usuario_id::TEXT, 'VERIFICACION_CORREO', TRUE, 'Correo verificado correctamente');
END;
$$;

-- ============================================================================
-- 3. SP_INICIAR_SESION: Autenticación real con bcrypt, bloqueo y Access/Refresh Token
-- ============================================================================
CREATE OR REPLACE PROCEDURE sp_iniciar_sesion(
  IN  p_correo              VARCHAR(180),
  IN  p_password_plano      TEXT,
  IN  p_ip_origen           INET DEFAULT NULL,
  IN  p_user_agent          TEXT DEFAULT NULL,
  OUT p_sesion_id           UUID,
  OUT p_usuario_id          UUID,
  OUT p_access_token        TEXT,
  OUT p_refresh_token       TEXT,
  OUT p_nombre_completo     VARCHAR(150),
  OUT p_rol_codigo          VARCHAR(40)
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_user RECORD;
BEGIN
  SELECT u.*, r.codigo AS rol_cod INTO v_user
  FROM usuarios u
  JOIN roles r ON r.id_rol = u.rol_id
  WHERE LOWER(u.correo_electronico) = LOWER(TRIM(p_correo));

  IF v_user.id_usuario IS NULL THEN
    INSERT INTO historial_accesos_auth (identificador_usado, tipo_evento, exitoso, ip_origen, user_agent, detalle)
    VALUES (LOWER(TRIM(p_correo)), 'LOGIN_FALLIDO', FALSE, p_ip_origen, p_user_agent, 'Correo no encontrado');
    RAISE EXCEPTION 'Credenciales inválidas';
  END IF;

  IF NOT v_user.activo THEN
    RAISE EXCEPTION 'Cuenta desactivada por administración';
  END IF;

  IF v_user.bloqueado_hasta IS NOT NULL AND v_user.bloqueado_hasta > NOW() THEN
    RAISE EXCEPTION 'Cuenta bloqueada temporalmente hasta %', v_user.bloqueado_hasta;
  END IF;

  IF v_user.password_hash <> crypt(p_password_plano, v_user.password_hash) THEN
    UPDATE usuarios SET intentos_fallidos = intentos_fallidos + 1 WHERE id_usuario = v_user.id_usuario;
    INSERT INTO historial_accesos_auth (usuario_id, identificador_usado, tipo_evento, exitoso, ip_origen, user_agent, detalle)
    VALUES (v_user.id_usuario, v_user.correo_electronico, 'LOGIN_FALLIDO', FALSE, p_ip_origen, p_user_agent, 'Contraseña incorrecta');
    RAISE EXCEPTION 'Credenciales inválidas';
  END IF;

  UPDATE usuarios
  SET intentos_fallidos = 0, bloqueado_hasta = NULL, ultimo_acceso_en = NOW()
  WHERE id_usuario = v_user.id_usuario;

  p_access_token := encode(gen_random_bytes(32), 'hex');
  p_refresh_token := encode(gen_random_bytes(48), 'hex');

  INSERT INTO sesiones_usuario (
    usuario_id, access_token_hash, refresh_token_hash, ip_origen, user_agent, expira_en
  ) VALUES (
    v_user.id_usuario,
    encode(digest(p_access_token, 'sha256'), 'hex'),
    encode(digest(p_refresh_token, 'sha256'), 'hex'),
    p_ip_origen,
    p_user_agent,
    NOW() + INTERVAL '7 days'
  )
  RETURNING id_sesion INTO p_sesion_id;

  p_usuario_id := v_user.id_usuario;
  p_nombre_completo := v_user.nombre_completo;
  p_rol_codigo := v_user.rol_cod;

  INSERT INTO historial_accesos_auth (usuario_id, identificador_usado, tipo_evento, exitoso, ip_origen, user_agent, detalle)
  VALUES (v_user.id_usuario, v_user.correo_electronico, 'LOGIN_EXITOSO', TRUE, p_ip_origen, p_user_agent, 'Sesión iniciada');
END;
$$;

-- ============================================================================
-- 4. SP_SOLICITAR_Y_RESTABLECER_PASSWORD: Flujo real de recuperación de clave
-- ============================================================================
CREATE OR REPLACE PROCEDURE sp_solicitar_recuperacion_password(
  IN  p_correo        VARCHAR(180),
  IN  p_ip_origen     INET DEFAULT NULL,
  OUT p_token_reset   TEXT
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_usuario_id UUID;
BEGIN
  SELECT id_usuario INTO v_usuario_id
  FROM usuarios
  WHERE LOWER(correo_electronico) = LOWER(TRIM(p_correo)) AND activo = TRUE;

  IF v_usuario_id IS NULL THEN
    RETURN; -- No revelar existencia de correo por seguridad
  END IF;

  p_token_reset := encode(gen_random_bytes(32), 'hex');

  INSERT INTO tokens_recuperacion_password (usuario_id, token_hash, ip_solicitud, expira_en)
  VALUES (v_usuario_id, encode(digest(p_token_reset, 'sha256'), 'hex'), p_ip_origen, NOW() + INTERVAL '30 minutes');

  INSERT INTO historial_accesos_auth (usuario_id, identificador_usado, tipo_evento, exitoso, ip_origen, detalle)
  VALUES (v_usuario_id, LOWER(TRIM(p_correo)), 'SOLICITUD_RECUPERACION', TRUE, p_ip_origen, 'Token de recuperación generado');
END;
$$;

CREATE OR REPLACE PROCEDURE sp_restablecer_password(
  IN p_token_reset     TEXT,
  IN p_nuevo_password  TEXT
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_tok RECORD;
BEGIN
  IF LENGTH(COALESCE(p_nuevo_password, '')) < 8 THEN
    RAISE EXCEPTION 'La nueva contraseña debe tener mínimo 8 caracteres';
  END IF;

  SELECT * INTO v_tok
  FROM tokens_recuperacion_password
  WHERE token_hash = encode(digest(p_token_reset, 'sha256'), 'hex')
    AND usado_en IS NULL
    AND expira_en > NOW()
  FOR UPDATE;

  IF v_tok.id_token IS NULL THEN
    RAISE EXCEPTION 'Token de recuperación inválido o expirado';
  END IF;

  UPDATE tokens_recuperacion_password SET usado_en = NOW() WHERE id_token = v_tok.id_token;
  UPDATE usuarios
  SET password_hash = crypt(p_nuevo_password, gen_salt('bf', 12)),
      intentos_fallidos = 0,
      bloqueado_hasta = NULL
  WHERE id_usuario = v_tok.usuario_id;

  -- Revocar sesiones anteriores por seguridad
  UPDATE sesiones_usuario SET revocada = TRUE, revocada_en = NOW()
  WHERE usuario_id = v_tok.usuario_id AND revocada = FALSE;

  INSERT INTO historial_accesos_auth (usuario_id, identificador_usado, tipo_evento, exitoso, detalle)
  VALUES (v_tok.usuario_id, v_tok.usuario_id::TEXT, 'CAMBIO_PASSWORD', TRUE, 'Contraseña restablecida y sesiones revocadas');
END;
$$;

-- ============================================================================
-- 5. SP_CERRAR_SESION: Revocación real de sesión
-- ============================================================================
CREATE OR REPLACE PROCEDURE sp_cerrar_sesion(IN p_access_token TEXT)
LANGUAGE plpgsql
AS $$
DECLARE
  v_usuario_id UUID;
BEGIN
  UPDATE sesiones_usuario
  SET revocada = TRUE, revocada_en = NOW()
  WHERE access_token_hash = encode(digest(p_access_token, 'sha256'), 'hex')
    AND revocada = FALSE
  RETURNING usuario_id INTO v_usuario_id;

  IF v_usuario_id IS NOT NULL THEN
    INSERT INTO historial_accesos_auth (usuario_id, identificador_usado, tipo_evento, exitoso, detalle)
    VALUES (v_usuario_id, v_usuario_id::TEXT, 'LOGOUT', TRUE, 'Cierre de sesión explícito');
  END IF;
END;
$$;

-- ============================================================================
-- 6. SP_ACTUALIZAR_PREFERENCIA_TEMA: Modo Claro / Oscuro y Moneda
-- ============================================================================
CREATE OR REPLACE PROCEDURE sp_actualizar_preferencia_tema(
  IN p_usuario_id UUID,
  IN p_tema enum_tema_visual,
  IN p_moneda enum_codigo_moneda DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE preferencias_usuario
  SET tema_visual = p_tema,
      moneda_preferida = COALESCE(p_moneda, moneda_preferida)
  WHERE usuario_id = p_usuario_id;
END;
$$;

-- ============================================================================
-- 7. FN_BUSCAR_VEHICULOS_FILTROS: Buscador Multi-Filtro Dominicano Exacto
-- ============================================================================
CREATE OR REPLACE FUNCTION fn_buscar_vehiculos_filtros(
  p_condicion           VARCHAR DEFAULT 'all',
  p_marca_slug          VARCHAR DEFAULT 'all',
  p_modelo_slug         VARCHAR DEFAULT 'all',
  p_anio_desde          INT DEFAULT NULL,
  p_anio_hasta          INT DEFAULT NULL,
  p_moneda              enum_codigo_moneda DEFAULT 'RD',
  p_precio_min          NUMERIC DEFAULT NULL,
  p_precio_max          NUMERIC DEFAULT NULL,
  p_provincia_slug      VARCHAR DEFAULT 'all',
  p_tipo_carroceria     VARCHAR DEFAULT 'all',
  p_codigo_sku          VARCHAR DEFAULT NULL,
  p_texto_busqueda      VARCHAR DEFAULT NULL
)
RETURNS SETOF vw_catalogo_vehiculos_completo
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT v.*
  FROM vw_catalogo_vehiculos_completo v
  WHERE v.estado_inventario IN ('DISPONIBLE', 'RESERVADO')
    AND (LOWER(COALESCE(p_condicion, 'all')) = 'all' OR LOWER(v.condicion::TEXT) = LOWER(p_condicion))
    AND (LOWER(COALESCE(p_marca_slug, 'all')) = 'all' OR LOWER(v.marca_slug) = LOWER(p_marca_slug))
    AND (LOWER(COALESCE(p_modelo_slug, 'all')) = 'all' OR LOWER(v.modelo_slug) = LOWER(p_modelo_slug))
    AND (p_anio_desde IS NULL OR v.anio >= p_anio_desde)
    AND (p_anio_hasta IS NULL OR v.anio <= p_anio_hasta)
    AND (p_precio_min IS NULL OR (CASE WHEN p_moneda = 'USD' THEN v.precio_usd_referencial ELSE v.precio_rd END) >= p_precio_min)
    AND (p_precio_max IS NULL OR (CASE WHEN p_moneda = 'USD' THEN v.precio_usd_referencial ELSE v.precio_rd END) <= p_precio_max)
    AND (LOWER(COALESCE(p_provincia_slug, 'all')) = 'all' OR LOWER(v.provincia_slug) = LOWER(p_provincia_slug) OR LOWER(v.codigo_sede) = LOWER(p_provincia_slug))
    AND (
      LOWER(COALESCE(p_tipo_carroceria, 'all')) = 'all'
      OR (LOWER(p_tipo_carroceria) IN ('jeepeta', 'suv') AND LOWER(v.tipo_carroceria_clave) IN ('jeepeta', 'suv'))
      OR (LOWER(p_tipo_carroceria) IN ('camioneta', 'pickup') AND LOWER(v.tipo_carroceria_clave) IN ('camioneta', 'pickup'))
      OR (LOWER(p_tipo_carroceria) IN ('coupe', 'deportivo') AND LOWER(v.tipo_carroceria_clave) IN ('coupe', 'deportivo'))
      OR (LOWER(p_tipo_carroceria) IN ('compacto', 'hibrido') AND (LOWER(v.tipo_carroceria_clave) IN ('compacto', 'hibrido') OR LOWER(v.combustible) LIKE '%híbrido%'))
      OR LOWER(v.tipo_carroceria_clave) = LOWER(p_tipo_carroceria)
    )
    AND (COALESCE(TRIM(p_codigo_sku), '') = '' OR LOWER(v.sku) LIKE '%' || LOWER(TRIM(p_codigo_sku)) || '%' OR LOWER(v.titulo) LIKE '%' || LOWER(TRIM(p_codigo_sku)) || '%')
    AND (
      COALESCE(TRIM(p_texto_busqueda), '') = ''
      OR unaccent(LOWER(v.titulo)) LIKE '%' || unaccent(LOWER(TRIM(p_texto_busqueda))) || '%'
      OR unaccent(LOWER(v.marca)) LIKE '%' || unaccent(LOWER(TRIM(p_texto_busqueda))) || '%'
      OR unaccent(LOWER(v.descripcion)) LIKE '%' || unaccent(LOWER(TRIM(p_texto_busqueda))) || '%'
    )
  ORDER BY v.es_destacado_home DESC, v.orden_destacado ASC, v.anio DESC;
END;
$$;

-- ============================================================================
-- 8. FN_CALCULAR_CUOTA_FINANCIAMIENTO: Calculadora Modal RD$ (3FN)
-- ============================================================================
CREATE OR REPLACE FUNCTION fn_calcular_cuota_financiamiento(
  p_vehiculo_id         UUID,
  p_entrada_inicial_rd  NUMERIC DEFAULT NULL,
  p_plazo_meses         SMALLINT DEFAULT 48,
  p_usuario_id          UUID DEFAULT NULL,
  p_guardar_simulacion  BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
  precio_rd             NUMERIC(14,2),
  entrada_inicial_rd    NUMERIC(14,2),
  porcentaje_inicial    NUMERIC(5,2),
  monto_financiar_rd    NUMERIC(14,2),
  plazo_meses           SMALLINT,
  tasa_anual_aplicada   NUMERIC(5,2),
  cuota_mensual_rd      NUMERIC(14,2)
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_precio       NUMERIC(14,2);
  v_config       RECORD;
  v_plan         RECORD;
  v_tasa_anual   NUMERIC(5,2);
  v_inicial      NUMERIC(14,2);
  v_pct          NUMERIC(5,2);
  v_financiar    NUMERIC(14,2);
  v_tasa_mensual NUMERIC(12,8);
  v_cuota        NUMERIC(14,2);
BEGIN
  SELECT v.precio_rd INTO v_precio FROM vehiculos v WHERE v.id_vehiculo = p_vehiculo_id;
  IF v_precio IS NULL THEN RAISE EXCEPTION 'Vehículo no encontrado'; END IF;

  SELECT * INTO v_config FROM parametros_financiamiento WHERE activo = TRUE LIMIT 1;
  SELECT * INTO v_plan FROM planes_financiamiento_plazos
  WHERE config_id = v_config.id_config AND plazo_meses = p_plazo_meses AND activo = TRUE;

  IF v_plan.id_plazo IS NULL THEN
    RAISE EXCEPTION 'Plazo de % meses no habilitado', p_plazo_meses;
  END IF;

  v_tasa_anual := COALESCE(v_plan.tasa_anual_especifica, v_config.tasa_anual_defecto);
  v_inicial := COALESCE(p_entrada_inicial_rd, ROUND(v_precio * (v_config.inicial_defecto_pct / 100.0), 2));

  IF v_inicial < 0 OR v_inicial > ROUND(v_precio * (v_config.inicial_maximo_pct / 100.0), 2) THEN
    RAISE EXCEPTION 'La entrada inicial debe estar entre 0 y % por ciento', v_config.inicial_maximo_pct;
  END IF;

  v_pct := ROUND((v_inicial / v_precio) * 100.0, 2);
  v_financiar := GREATEST(0, v_precio - v_inicial);
  v_tasa_mensual := (v_tasa_anual / 100.0) / 12.0;

  v_cuota := CASE
    WHEN v_financiar = 0 THEN 0
    ELSE ROUND(
      (v_financiar * v_tasa_mensual * POWER(1 + v_tasa_mensual, p_plazo_meses)) /
      (POWER(1 + v_tasa_mensual, p_plazo_meses) - 1),
      0
    )
  END;

  IF p_guardar_simulacion THEN
    INSERT INTO simulaciones_financiamiento (
      vehiculo_id, usuario_id, plazo_id, precio_snapshot_rd,
      entrada_inicial_rd, tasa_anual_aplicada, cuota_mensual_calc_rd
    ) VALUES (
      p_vehiculo_id, p_usuario_id, v_plan.id_plazo, v_precio,
      v_inicial, v_tasa_anual, v_cuota
    );
  END IF;

  RETURN QUERY SELECT v_precio, v_inicial, v_pct, v_financiar, p_plazo_meses, v_tasa_anual, v_cuota;
END;
$$;

-- ============================================================================
-- 9. SP_CREAR_SOLICITUD_CONTACTO: Requiere sesión real vigente (Contact Gate)
-- ============================================================================
CREATE OR REPLACE PROCEDURE sp_crear_solicitud_contacto(
  IN  p_access_token        TEXT,
  IN  p_codigo_sede         VARCHAR(30),
  IN  p_vehiculo_id         UUID DEFAULT NULL,
  IN  p_vehiculo_texto      VARCHAR(150) DEFAULT NULL,
  IN  p_tipo_solicitud      enum_tipo_solicitud DEFAULT 'INFORMACION',
  IN  p_comentarios         TEXT DEFAULT NULL,
  OUT p_solicitud_id        UUID,
  OUT p_codigo_seguimiento  VARCHAR(30)
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_usuario_id UUID;
  v_sede_id    INT;
  v_asesor_id  UUID;
BEGIN
  SELECT se.usuario_id INTO v_usuario_id
  FROM sesiones_usuario se
  JOIN usuarios u ON u.id_usuario = se.usuario_id
  WHERE se.access_token_hash = encode(digest(p_access_token, 'sha256'), 'hex')
    AND se.revocada = FALSE
    AND se.expira_en > NOW()
    AND u.activo = TRUE;

  IF v_usuario_id IS NULL THEN
    RAISE EXCEPTION 'Acceso denegado: sesión inválida o expirada';
  END IF;

  SELECT id_sede INTO v_sede_id FROM sedes_ateliers WHERE codigo_sede = p_codigo_sede AND activa = TRUE;
  IF v_sede_id IS NULL THEN
    SELECT id_sede INTO v_sede_id FROM sedes_ateliers WHERE es_sede_principal = TRUE LIMIT 1;
  END IF;

  SELECT u.id_usuario INTO v_asesor_id
  FROM usuarios u
  JOIN roles r ON r.id_rol = u.rol_id
  WHERE r.codigo = 'ASESOR_CONCIERGE' AND u.activo = TRUE
    AND (u.sede_asignada_id = v_sede_id OR u.sede_asignada_id IS NULL)
  ORDER BY RANDOM()
  LIMIT 1;

  INSERT INTO solicitudes_contacto (
    usuario_id, vehiculo_id, sede_preferida_id, asesor_asignado_id,
    vehiculo_interes_ref, tipo_solicitud, comentarios
  ) VALUES (
    v_usuario_id, p_vehiculo_id, v_sede_id, v_asesor_id,
    p_vehiculo_texto, p_tipo_solicitud, p_comentarios
  )
  RETURNING id_solicitud, codigo_seguimiento INTO p_solicitud_id, p_codigo_seguimiento;
END;
$$;

-- ============================================================================
-- 10. SP_RESERVAR_VEHICULO_CITA y SP_CANCELAR_RESERVA
-- ============================================================================
CREATE OR REPLACE PROCEDURE sp_reservar_vehiculo_cita(
  IN  p_access_token        TEXT,
  IN  p_vehiculo_id         UUID,
  IN  p_codigo_sede         VARCHAR(30),
  IN  p_tipo_cita           enum_tipo_cita,
  IN  p_fecha_hora          TIMESTAMPTZ,
  IN  p_monto_separacion_rd NUMERIC DEFAULT 0,
  IN  p_requiere_plataforma BOOLEAN DEFAULT FALSE,
  IN  p_provincia_entrega   INT DEFAULT NULL,
  IN  p_direccion_entrega   TEXT DEFAULT NULL,
  OUT p_reserva_id          UUID,
  OUT p_codigo_reserva      VARCHAR(30)
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_usuario_id    UUID;
  v_estado_actual enum_estado_inventario;
  v_sede_id       INT;
  v_estado_cita   enum_estado_reserva;
BEGIN
  SELECT usuario_id INTO v_usuario_id
  FROM sesiones_usuario
  WHERE access_token_hash = encode(digest(p_access_token, 'sha256'), 'hex')
    AND revocada = FALSE AND expira_en > NOW();

  IF v_usuario_id IS NULL THEN
    RAISE EXCEPTION 'Debe iniciar sesión para reservar o agendar cita';
  END IF;

  SELECT estado_inventario INTO v_estado_actual
  FROM vehiculos WHERE id_vehiculo = p_vehiculo_id FOR UPDATE;

  IF v_estado_actual IS NULL THEN RAISE EXCEPTION 'Vehículo no encontrado'; END IF;
  IF p_tipo_cita = 'RESERVA_COMPRA' AND v_estado_actual <> 'DISPONIBLE' THEN
    RAISE EXCEPTION 'La unidad no está disponible (Estado actual: %)', v_estado_actual;
  END IF;

  SELECT id_sede INTO v_sede_id FROM sedes_ateliers WHERE codigo_sede = p_codigo_sede;
  IF v_sede_id IS NULL THEN
    SELECT sede_id INTO v_sede_id FROM vehiculos WHERE id_vehiculo = p_vehiculo_id;
  END IF;

  v_estado_cita := CASE WHEN p_tipo_cita = 'RESERVA_COMPRA' THEN 'CONFIRMADA' ELSE 'SOLICITADA' END;
  p_codigo_reserva := 'RES-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || UPPER(SUBSTRING(gen_random_uuid()::TEXT FROM 1 FOR 6));

  INSERT INTO reservas_citas (
    codigo_reserva, usuario_id, vehiculo_id, sede_id,
    tipo_cita, fecha_hora_cita, monto_separacion_rd,
    requiere_plataforma, provincia_entrega_id, direccion_entrega,
    estado, expira_en
  ) VALUES (
    p_codigo_reserva, v_usuario_id, p_vehiculo_id, v_sede_id,
    p_tipo_cita, p_fecha_hora, COALESCE(p_monto_separacion_rd, 0),
    p_requiere_plataforma, p_provincia_entrega, p_direccion_entrega,
    v_estado_cita,
    CASE WHEN p_tipo_cita = 'RESERVA_COMPRA' THEN NOW() + INTERVAL '72 hours' ELSE NULL END
  )
  RETURNING id_reserva INTO p_reserva_id;
END;
$$;

CREATE OR REPLACE PROCEDURE sp_cancelar_reserva(
  IN p_reserva_id UUID,
  IN p_motivo     TEXT DEFAULT 'Cancelada por el usuario'
)
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE reservas_citas
  SET estado = 'CANCELADA',
      notas_privadas = COALESCE(notas_privadas || E'\n', '') || 'Cancelada: ' || p_motivo
  WHERE id_reserva = p_reserva_id AND estado IN ('SOLICITADA', 'CONFIRMADA');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reserva no encontrada o en estado no cancelable';
  END IF;
END;
$$;
```

---

## 7. Disparadores (`TRIGGER`) Automáticos (9 Triggers)

```sql
-- 1. ACTUALIZACIÓN AUTOMÁTICA DE updated_at
CREATE OR REPLACE FUNCTION fn_trg_actualizar_timestamp()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_usuarios_updated_at BEFORE UPDATE ON usuarios FOR EACH ROW EXECUTE FUNCTION fn_trg_actualizar_timestamp();
CREATE TRIGGER trg_vehiculos_updated_at BEFORE UPDATE ON vehiculos FOR EACH ROW EXECUTE FUNCTION fn_trg_actualizar_timestamp();
CREATE TRIGGER trg_preferencias_updated_at BEFORE UPDATE ON preferencias_usuario FOR EACH ROW EXECUTE FUNCTION fn_trg_actualizar_timestamp();
CREATE TRIGGER trg_solicitudes_updated_at BEFORE UPDATE ON solicitudes_contacto FOR EACH ROW EXECUTE FUNCTION fn_trg_actualizar_timestamp();
CREATE TRIGGER trg_reservas_updated_at BEFORE UPDATE ON reservas_citas FOR EACH ROW EXECUTE FUNCTION fn_trg_actualizar_timestamp();
CREATE TRIGGER trg_peritajes_updated_at BEFORE UPDATE ON peritajes_tecnicos FOR EACH ROW EXECUTE FUNCTION fn_trg_actualizar_timestamp();

-- 2. CREAR PREFERENCIAS POR DEFECTO AL REGISTRAR USUARIO
CREATE OR REPLACE FUNCTION fn_trg_usuario_preferencias_defecto()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO preferencias_usuario (usuario_id, tema_visual, moneda_preferida)
  VALUES (NEW.id_usuario, 'dark', 'RD')
  ON CONFLICT (usuario_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_usuario_crear_preferencias_defecto
  AFTER INSERT ON usuarios FOR EACH ROW EXECUTE FUNCTION fn_trg_usuario_preferencias_defecto();

-- 3. BLOQUEO AUTOMÁTICO TRAS 5 INTENTOS FALLIDOS EN 15 MINUTOS
CREATE OR REPLACE FUNCTION fn_trg_bloquear_por_intentos_fallidos()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_fallos_recientes INT;
BEGIN
  IF NEW.tipo_evento = 'LOGIN_FALLIDO' AND NEW.usuario_id IS NOT NULL THEN
    SELECT COUNT(*) INTO v_fallos_recientes
    FROM historial_accesos_auth
    WHERE usuario_id = NEW.usuario_id
      AND tipo_evento = 'LOGIN_FALLIDO'
      AND created_at >= NOW() - INTERVAL '15 minutes';

    IF v_fallos_recientes >= 5 THEN
      UPDATE usuarios SET bloqueado_hasta = NOW() + INTERVAL '15 minutes'
      WHERE id_usuario = NEW.usuario_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_limitar_intentos_login
  AFTER INSERT ON historial_accesos_auth FOR EACH ROW EXECUTE FUNCTION fn_trg_bloquear_por_intentos_fallidos();

-- 4. REGLA DE INTEGRIDAD 0 KM EN VEHÍCULOS NUEVOS
CREATE OR REPLACE FUNCTION fn_trg_vehiculo_regla_cero_km()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.condicion = 'Nuevo' THEN
    NEW.kilometraje_km := 0;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_vehiculo_regla_cero_km
  BEFORE INSERT OR UPDATE ON vehiculos FOR EACH ROW EXECUTE FUNCTION fn_trg_vehiculo_regla_cero_km();

-- 5. AUDITORÍA INMUTABLE DE CAMBIOS EN VEHÍCULOS
CREATE OR REPLACE FUNCTION fn_trg_auditoria_vehiculos()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO auditoria_eventos (tabla_afectada, registro_id, operacion, datos_nuevos)
    VALUES ('vehiculos', NEW.id_vehiculo::TEXT, 'INSERT', to_jsonb(NEW));
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.precio_rd <> OLD.precio_rd OR NEW.estado_inventario <> OLD.estado_inventario THEN
      INSERT INTO auditoria_eventos (tabla_afectada, registro_id, operacion, datos_anteriores, datos_nuevos)
      VALUES (
        'vehiculos', NEW.id_vehiculo::TEXT, 'UPDATE',
        jsonb_build_object('precio_rd', OLD.precio_rd, 'estado_inventario', OLD.estado_inventario),
        jsonb_build_object('precio_rd', NEW.precio_rd, 'estado_inventario', NEW.estado_inventario)
      );
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO auditoria_eventos (tabla_afectada, registro_id, operacion, datos_anteriores)
    VALUES ('vehiculos', OLD.id_vehiculo::TEXT, 'DELETE', to_jsonb(OLD));
    RETURN OLD;
  END IF;
END;
$$;

CREATE TRIGGER trg_vehiculo_auditoria_cambios
  AFTER INSERT OR UPDATE OR DELETE ON vehiculos FOR EACH ROW EXECUTE FUNCTION fn_trg_auditoria_vehiculos();

-- 6. AUTOGENERAR CÓDIGO DE SEGUIMIENTO EN SOLICITUDES DE CONTACTO
CREATE SEQUENCE IF NOT EXISTS seq_codigo_contacto START 1;

CREATE OR REPLACE FUNCTION fn_trg_contacto_codigo()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF COALESCE(TRIM(NEW.codigo_seguimiento), '') = '' THEN
    NEW.codigo_seguimiento := 'INQ-' || TO_CHAR(NOW(), 'YYYY') || '-' || LPAD(NEXTVAL('seq_codigo_contacto')::TEXT, 6, '0');
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_contacto_autogenerar_codigo
  BEFORE INSERT ON solicitudes_contacto FOR EACH ROW EXECUTE FUNCTION fn_trg_contacto_codigo();

-- 7. SINCRONIZACIÓN DE ESTADO DEL VEHÍCULO AL CONFIRMAR / CANCELAR RESERVA
CREATE OR REPLACE FUNCTION fn_trg_reserva_sync_vehiculo()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.tipo_cita = 'RESERVA_COMPRA' AND NEW.estado = 'CONFIRMADA' THEN
    UPDATE vehiculos SET estado_inventario = 'RESERVADO'
    WHERE id_vehiculo = NEW.vehiculo_id AND estado_inventario = 'DISPONIBLE';
  ELSIF NEW.tipo_cita = 'RESERVA_COMPRA' AND NEW.estado IN ('CANCELADA', 'EXPIRADA') THEN
    IF NOT EXISTS (
      SELECT 1 FROM reservas_citas
      WHERE vehiculo_id = NEW.vehiculo_id AND id_reserva <> NEW.id_reserva
        AND tipo_cita = 'RESERVA_COMPRA' AND estado = 'CONFIRMADA'
    ) THEN
      UPDATE vehiculos SET estado_inventario = 'DISPONIBLE'
      WHERE id_vehiculo = NEW.vehiculo_id AND estado_inventario = 'RESERVADO';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_reserva_actualizar_estado_vehiculo
  AFTER INSERT OR UPDATE OF estado ON reservas_citas FOR EACH ROW EXECUTE FUNCTION fn_trg_reserva_sync_vehiculo();

-- 8. CERTIFICACIÓN AUTOMÁTICA DE GARANTÍA TRAS APROBAR PERITAJE
CREATE OR REPLACE FUNCTION fn_trg_peritaje_certificar()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.estado = 'APROBADO_CERTIFICADO' THEN
    UPDATE vehiculos
    SET garantia_meses = GREATEST(garantia_meses, 24),
        badge_secundario = 'PERITAJE 150/150 OK'
    WHERE id_vehiculo = NEW.vehiculo_id AND condicion = 'Usado';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_peritaje_certificar_vehiculo
  AFTER INSERT OR UPDATE OF estado ON peritajes_tecnicos FOR EACH ROW EXECUTE FUNCTION fn_trg_peritaje_certificar();

-- 9. GARANTIZAR UN ÚNICO PLAN POR DEFECTO EN FINANCIAMIENTO
CREATE OR REPLACE FUNCTION fn_trg_unico_plazo_defecto()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.es_defecto = TRUE THEN
    UPDATE planes_financiamiento_plazos
    SET es_defecto = FALSE
    WHERE config_id = NEW.config_id AND id_plazo <> NEW.id_plazo AND es_defecto = TRUE;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_unico_plazo_defecto
  BEFORE INSERT OR UPDATE OF es_defecto ON planes_financiamiento_plazos
  FOR EACH ROW EXECUTE FUNCTION fn_trg_unico_plazo_defecto();
```

---

## 8. Datos Semilla (`SEED`) de Producción

```sql
-- 1. MONEDAS Y PROVINCIAS
INSERT INTO monedas (codigo, nombre, simbolo, tasa_respecto_rd, es_base) VALUES
  ('RD', 'Pesos Dominicanos', 'RD$', 1.0000, TRUE),
  ('USD', 'Dólares Americanos', 'US$', 60.0000, FALSE);

INSERT INTO provincias (slug, nombre, etiqueta_filtro, zona_geografica, orden_visual) VALUES
  ('santo-domingo', 'Santo Domingo', 'Distrito Nacional / Santo Domingo', 'Metropolitana', 1),
  ('santiago', 'Santiago', 'Santiago de los Caballeros', 'Cibao', 2),
  ('la-vega', 'La Vega', 'La Vega / Bonao', 'Cibao', 3),
  ('punta-cana', 'Punta Cana', 'La Altagracia / Punta Cana', 'Este', 4),
  ('la-romana', 'La Romana', 'La Romana / Casa de Campo', 'Este', 5);

-- 2. SEDES REALES
INSERT INTO sedes_ateliers (provincia_id, codigo_sede, nombre_comercial, etiqueta_ui, direccion, telefono, whatsapp_directo, correo, horario_atencion, superficie_m2, es_sede_principal) VALUES
  (1, 'santo-domingo', 'Atelier Piantini · Santo Domingo', 'SEDE SANTO DOMINGO', 'Av. Winston Churchill #1099, Ensanche Piantini, Distrito Nacional', '+1 (809) 555-2872', '+1 (809) 555-2873', 'contacto@auramotors.do', 'Lunes a Sábado de 9:00 AM a 7:00 PM', 1600, TRUE),
  (2, 'santiago', 'Atelier Metropolitano · Santiago de los Caballeros', 'SEDE SANTIAGO', 'Av. Juan Pablo Duarte, Villa Olga, Santiago', '+1 (809) 555-2874', '+1 (809) 555-2874', 'santiago@auramotors.do', 'Lunes a Viernes de 9:00 AM a 6:00 PM · Sábados de 9:00 AM a 2:00 PM', 950, FALSE);

-- 3. ROLES Y PERMISOS RBAC
INSERT INTO roles (codigo, nombre, nivel_privilegio) VALUES
  ('CLIENTE_VIP', 'Cliente Portal VIP', 1),
  ('ASESOR_CONCIERGE', 'Asesor Concierge de Atelier', 5),
  ('INSPECTOR_TECNICO', 'Inspector Forense 150 Puntos', 6),
  ('ADMIN', 'Administrador General', 10);

INSERT INTO permisos (clave, modulo, descripcion) VALUES
  ('contacto:crear', 'CONTACTO', 'Enviar consultas privadas al atelier'),
  ('reserva:crear', 'RESERVAS', 'Agendar citas privadas, pruebas y separar vehículos'),
  ('reserva:cancelar', 'RESERVAS', 'Cancelar citas o separaciones propias'),
  ('vehiculo:gestionar', 'INVENTARIO', 'Crear, editar y cambiar estado de inventario'),
  ('peritaje:certificar', 'PERITAJES', 'Emitir certificados de peritaje 150 puntos');

INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT r.id_rol, p.id_permiso FROM roles r JOIN permisos p ON p.clave IN ('contacto:crear', 'reserva:crear', 'reserva:cancelar') WHERE r.codigo = 'CLIENTE_VIP';
INSERT INTO rol_permisos (rol_id, permiso_id)
SELECT r.id_rol, p.id_permiso FROM roles r CROSS JOIN permisos p WHERE r.codigo = 'ADMIN';

-- 4. CATÁLOGOS AUTOMOTRICES (3FN)
INSERT INTO marcas (slug, nombre, etiqueta_filtro, pais_origen, orden_filtro) VALUES
  ('toyota', 'Toyota', 'Toyota (Líder en RD)', 'Japón', 1),
  ('hyundai', 'Hyundai', 'Hyundai', 'Corea del Sur', 2),
  ('kia', 'Kia', 'Kia', 'Corea del Sur', 3),
  ('honda', 'Honda', 'Honda', 'Japón', 4),
  ('mercedes-benz', 'Mercedes-Benz', 'Mercedes-Benz', 'Alemania', 5),
  ('bmw', 'BMW', 'BMW', 'Alemania', 6),
  ('porsche', 'Porsche', 'Porsche', 'Alemania', 7),
  ('ford', 'Ford', 'Ford', 'Estados Unidos', 8),
  ('daihatsu', 'Daihatsu', 'Daihatsu', 'Japón', 9),
  ('ferrari', 'Ferrari', 'Ferrari', 'Italia', 10),
  ('aston-martin', 'Aston Martin', 'Aston Martin', 'Reino Unido', 11),
  ('lamborghini', 'Lamborghini', 'Lamborghini', 'Italia', 12);

INSERT INTO modelos (marca_id, slug, nombre, etiqueta_filtro, apodo_dominicano) VALUES
  ((SELECT id_marca FROM marcas WHERE slug='hyundai'), 'sonata', 'Sonata', 'Sonata (Hyundai)', 'El Sonata LPi'),
  ((SELECT id_marca FROM marcas WHERE slug='toyota'), 'vitz', 'Vitz', 'Vitz (Toyota)', 'El Vitz'),
  ((SELECT id_marca FROM marcas WHERE slug='toyota'), 'hilux', 'Hilux', 'Hilux (Toyota 4x4)', 'La Hilux'),
  ((SELECT id_marca FROM marcas WHERE slug='toyota'), 'prado', 'Land Cruiser Prado', 'Land Cruiser Prado', 'La Prado'),
  ((SELECT id_marca FROM marcas WHERE slug='kia'), 'k5', 'K5', 'K5 (Kia)', 'El K5'),
  ((SELECT id_marca FROM marcas WHERE slug='honda'), 'cr-v', 'CR-V', 'CR-V (Honda)', 'La CR-V'),
  ((SELECT id_marca FROM marcas WHERE slug='honda'), 'civic', 'Civic', 'Civic (Honda)', 'El Civic'),
  ((SELECT id_marca FROM marcas WHERE slug='toyota'), '4runner', '4Runner', '4Runner (Toyota)', 'La 4Runner'),
  ((SELECT id_marca FROM marcas WHERE slug='toyota'), 'fortuner', 'Fortuner', 'Fortuner (Toyota)', 'La Fortuner'),
  ((SELECT id_marca FROM marcas WHERE slug='mercedes-benz'), 'gle-450', 'GLE 450', 'GLE 450 (Mercedes-Benz)', NULL),
  ((SELECT id_marca FROM marcas WHERE slug='bmw'), '330i', '330i', '330i M Sport (BMW)', NULL),
  ((SELECT id_marca FROM marcas WHERE slug='porsche'), '911', '911 GT3 RS', '911 GT3 RS (Porsche)', NULL),
  ((SELECT id_marca FROM marcas WHERE slug='daihatsu'), 'hijet', 'Hijet', 'Hijet Truck (Daihatsu)', 'El Platanerito'),
  ((SELECT id_marca FROM marcas WHERE slug='toyota'), 'camry', 'Camry XSE Hybrid', 'Camry XSE Hybrid (Toyota)', NULL),
  ((SELECT id_marca FROM marcas WHERE slug='ferrari'), '296-gtb', '296 GTB Assetto Fiorano', '296 GTB (Ferrari)', NULL),
  ((SELECT id_marca FROM marcas WHERE slug='aston-martin'), 'db12', 'DB12 Volante', 'DB12 Volante (Aston Martin)', NULL),
  ((SELECT id_marca FROM marcas WHERE slug='lamborghini'), 'urus', 'Urus Performante', 'Urus Performante (Lamborghini)', NULL),
  ((SELECT id_marca FROM marcas WHERE slug='bmw'), 'm8', 'M8 Competition Gran Coupé', 'M8 Competition (BMW)', NULL);

INSERT INTO tipos_carroceria (clave_filtro, nombre_mostrar, columna_panel, orden_panel) VALUES
  ('sedan', 'Sedán', 1, 1),
  ('compacto', 'Compacto', 1, 2),
  ('jeepeta', 'Jeepeta', 1, 3),
  ('camioneta', 'Camioneta', 1, 4),
  ('coupe', 'Coupé/Sport', 1, 5),
  ('motores', 'Motores', 2, 1),
  ('barcos', 'Barcos', 2, 2),
  ('camiones', 'Camiones', 2, 3),
  ('autobuses', 'Autobuses', 2, 4),
  ('pesados', 'V. Pesados', 2, 5),
  ('otros', 'Otros', 2, 6);

INSERT INTO tipos_transmision (nombre, velocidades, es_automatica) VALUES
  ('Automática Shiftronic 6 Vel.', 6, TRUE),
  ('Automática Super CVT-i', NULL, TRUE),
  ('Automática Secuencial 6 Vel.', 6, TRUE),
  ('Automática Direct Shift 6 Vel.', 6, TRUE),
  ('CVT con Modo Sport / Levas', NULL, TRUE),
  ('Automática ECT 5 Vel.', 5, TRUE),
  ('Manual 5 Vel. con 4x4', 5, FALSE),
  ('9G-TRONIC Automática 9 Vel.', 9, TRUE),
  ('PDK 7 Velocidades', 7, TRUE),
  ('e-CVT con Levas en Volante', NULL, TRUE);

INSERT INTO tipos_traccion (codigo, nombre) VALUES
  ('FWD', 'Delantera FWD'),
  ('RWD', 'Trasera RWD con Autoblocante'),
  ('AWD', 'Real Time AWD Inteligente'),
  ('4X4', '4x4 con Bloqueo y Reductora'),
  ('4MATIC', '4MATIC Tracción Integral'),
  ('4WD_TORSEN', '4WD Permanente con Bloqueo Torsen');

INSERT INTO tipos_combustible (codigo, nombre, es_ecologico) VALUES
  ('GLP_LPI', 'Gas Licuado LPi (Original de Fábrica)', TRUE),
  ('GASOLINA', 'Gasolina', FALSE),
  ('GASOLINA_TURBO', 'Gasolina Turbo', FALSE),
  ('DIESEL_D4D', 'Diésel 2.8 D-4D Turbo', FALSE),
  ('MILD_HYBRID', 'Gasolina Turbo + Microhíbrido 48V', TRUE),
  ('HYBRID', 'Híbrido Eléctrico Autorrecargable', TRUE);

-- 5. FINANCIAMIENTO (1FN / 3FN)
INSERT INTO parametros_financiamiento (moneda_codigo, tasa_anual_defecto, inicial_minimo_pct, inicial_defecto_pct, inicial_maximo_pct, paso_slider_rd)
VALUES ('RD', 8.90, 0.00, 20.00, 60.00, 25000.00);

INSERT INTO planes_financiamiento_plazos (config_id, plazo_meses, es_defecto) VALUES
  (1, 24, FALSE),
  (1, 36, FALSE),
  (1, 48, TRUE),
  (1, 60, FALSE);

-- 6. LOS 13 VEHÍCULOS DEL CATÁLOGO + IMÁGENES PRINCIPALES
INSERT INTO vehiculos (
  sku, modelo_id, tipo_carroceria_id, sede_id, transmision_id, traccion_id, combustible_id,
  titulo, titulo_corto, etiqueta_categoria_ui, anio, condicion, precio_rd,
  kilometraje_km, potencia_cv, torque_nm, capacidad_pasajeros, capacidad_carga_kg,
  insignia_texto, insignia_color, badge_secundario, descripcion, garantia_meses, es_destacado_home, orden_destacado
) VALUES
(
  'AM-2022-01',
  (SELECT id_modelo FROM modelos WHERE slug='sonata'),
  (SELECT id_tipo FROM tipos_carroceria WHERE clave_filtro='sedan'), 1,
  (SELECT id_transmision FROM tipos_transmision WHERE nombre='Automática Shiftronic 6 Vel.'),
  (SELECT id_traccion FROM tipos_traccion WHERE codigo='FWD'),
  (SELECT id_combustible FROM tipos_combustible WHERE codigo='GLP_LPI'),
  'Hyundai Sonata LF 2.0 LPi Smart', 'SONATA LF 2.0 LPi SMART', 'HYUNDAI · ÍCONO DOMINICANO',
  2022, 'Usado', 845000, 34200, 155, 196, 5, NULL,
  '★ GLP LPi ORIGINAL · USADO', 'VERDE', '34,200 KM',
  'El sedán por excelencia de República Dominicana con motor 2.0L a gas LPi original de fábrica, pantalla CarPlay y llave inteligente.',
  24, TRUE, 1
),
(
  'AM-2021-02',
  (SELECT id_modelo FROM modelos WHERE slug='vitz'),
  (SELECT id_tipo FROM tipos_carroceria WHERE clave_filtro='compacto'), 2,
  (SELECT id_transmision FROM tipos_transmision WHERE nombre='Automática Super CVT-i'),
  (SELECT id_traccion FROM tipos_traccion WHERE codigo='FWD'),
  (SELECT id_combustible FROM tipos_combustible WHERE codigo='GASOLINA'),
  'Toyota Vitz F 1.3L VVT-i Eco', 'VITZ F 1.3L VVT-i ECO', 'TOYOTA · COMPACTO URBANO',
  2021, 'Usado', 625000, 38500, 99, 125, 5, NULL,
  '★ RECIÉN IMPORTADO · USADO', 'AMARILLO', '22 KM/L',
  'Hatchback urbano japonés de mínimo consumo, aire acondicionado digital y cámara de retroceso.',
  24, TRUE, 2
),
(
  'AM-2025-03',
  (SELECT id_modelo FROM modelos WHERE slug='hilux'),
  (SELECT id_tipo FROM tipos_carroceria WHERE clave_filtro='camioneta'), 1,
  (SELECT id_transmision FROM tipos_transmision WHERE nombre='Automática Secuencial 6 Vel.'),
  (SELECT id_traccion FROM tipos_traccion WHERE codigo='4X4'),
  (SELECT id_combustible FROM tipos_combustible WHERE codigo='DIESEL_D4D'),
  'Toyota Hilux SR5 4x4 2.8 D-4D Doble Cabina', 'HILUX SR5 4X4 2.8 D-4D', 'TOYOTA · LA CAMIONETA DE RD',
  2025, 'Nuevo', 3450000, 0, 204, 500, 5, 1000,
  '0 KM · NUEVO', 'ROJO', '4X4 REDUCTORA',
  'Pickup 4x4 con caja reductora, bloqueo de diferencial trasero, bedliner y 3,500 kg de remolque.',
  60, TRUE, 3
),
(
  'AM-2025-04',
  (SELECT id_modelo FROM modelos WHERE slug='prado'),
  (SELECT id_tipo FROM tipos_carroceria WHERE clave_filtro='jeepeta'), 1,
  (SELECT id_transmision FROM tipos_transmision WHERE nombre='Automática Direct Shift 6 Vel.'),
  (SELECT id_traccion FROM tipos_traccion WHERE codigo='4WD_TORSEN'),
  (SELECT id_combustible FROM tipos_combustible WHERE codigo='DIESEL_D4D'),
  'Toyota Land Cruiser Prado TXL 2.8 D-4D', 'LAND CRUISER PRADO TXL', 'TOYOTA · ''LA PRADO''',
  2025, 'Nuevo', 5850000, 0, 204, 500, 7, NULL,
  '0 KM · NUEVO', 'ROJO', 'NEVERITA COOLBOX',
  'La Prado TXL con 3 filas de asientos en cuero, neverita CoolBox central, sunroof y climatizador trasero.',
  60, TRUE, 4
),
(
  'AM-2022-05',
  (SELECT id_modelo FROM modelos WHERE slug='k5'),
  (SELECT id_tipo FROM tipos_carroceria WHERE clave_filtro='sedan'), 1,
  (SELECT id_transmision FROM tipos_transmision WHERE nombre='Automática Shiftronic 6 Vel.'),
  (SELECT id_traccion FROM tipos_traccion WHERE codigo='FWD'),
  (SELECT id_combustible FROM tipos_combustible WHERE codigo='GLP_LPI'),
  'Kia K5 SX 2.0 Turbo GT-Line', 'K5 SX 2.0 GT-LINE', 'KIA · SEDÁN GT-LINE',
  2022, 'Usado', 895000, 29800, 160, 196, 5, NULL,
  '★ USADO CERTIFICADO', 'AMARILLO', '29,800 KM',
  'Sedán deportivo GT-Line con faros LED Heartbeat, rines de 18 pulgadas y techo panorámico doble.',
  24, TRUE, 5
),
(
  'AM-2022-06',
  (SELECT id_modelo FROM modelos WHERE slug='cr-v'),
  (SELECT id_tipo FROM tipos_carroceria WHERE clave_filtro='jeepeta'), 2,
  (SELECT id_transmision FROM tipos_transmision WHERE nombre='CVT con Modo Sport / Levas'),
  (SELECT id_traccion FROM tipos_traccion WHERE codigo='AWD'),
  (SELECT id_combustible FROM tipos_combustible WHERE codigo='GASOLINA_TURBO'),
  'Honda CR-V EX-L 1.5 Turbo AWD', 'CR-V EX-L 1.5 TURBO AWD', 'HONDA · JEEPETA FAMILIAR',
  2022, 'Usado', 1680000, 31200, 190, 243, 5, NULL,
  '★ USADO CERTIFICADO', 'AMARILLO', 'AWD INTEGRAL',
  'Jeepeta familiar EX-L con suite Honda Sensing, compuerta trasera eléctrica y techo solar.',
  24, TRUE, 6
),
(
  'AM-2023-07',
  (SELECT id_modelo FROM modelos WHERE slug='civic'),
  (SELECT id_tipo FROM tipos_carroceria WHERE clave_filtro='sedan'), 2,
  (SELECT id_transmision FROM tipos_transmision WHERE nombre='CVT con Modo Sport / Levas'),
  (SELECT id_traccion FROM tipos_traccion WHERE codigo='FWD'),
  (SELECT id_combustible FROM tipos_combustible WHERE codigo='GASOLINA_TURBO'),
  'Honda Civic Touring 1.5 Turbo', 'CIVIC TOURING 1.5 TURBO', 'HONDA · ''EL CIVIC''',
  2023, 'Usado', 1420000, 24500, 182, 240, 5, NULL,
  '★ USADO CERTIFICADO', 'AMARILLO', '1.5L VTEC TURBO',
  'Versión Touring con audio Bose de 12 bocinas, CarPlay inalámbrico y rines de 18 pulgadas.',
  24, TRUE, 7
),
(
  'AM-2022-08',
  (SELECT id_modelo FROM modelos WHERE slug='4runner'),
  (SELECT id_tipo FROM tipos_carroceria WHERE clave_filtro='jeepeta'), 1,
  (SELECT id_transmision FROM tipos_transmision WHERE nombre='Automática ECT 5 Vel.'),
  (SELECT id_traccion FROM tipos_traccion WHERE codigo='4X4'),
  (SELECT id_combustible FROM tipos_combustible WHERE codigo='GASOLINA'),
  'Toyota 4Runner Limited 4x4 V6', '4RUNNER LIMITED 4X4 V6', 'TOYOTA · ''LA 4RUNNER''',
  2022, 'Usado', 3150000, 36000, 270, 377, 7, NULL,
  '★ USADO CERTIFICADO', 'AMARILLO', '4.0L V6 4X4',
  'Jeepeta todoterreno 4.0L V6 con rines de 20 pulgadas, suspensión X-REAS y 3 filas en piel camel.',
  24, TRUE, 8
),
(
  'AM-2025-09',
  (SELECT id_modelo FROM modelos WHERE slug='fortuner'),
  (SELECT id_tipo FROM tipos_carroceria WHERE clave_filtro='jeepeta'), 1,
  (SELECT id_transmision FROM tipos_transmision WHERE nombre='Automática Secuencial 6 Vel.'),
  (SELECT id_traccion FROM tipos_traccion WHERE codigo='4X4'),
  (SELECT id_combustible FROM tipos_combustible WHERE codigo='DIESEL_D4D'),
  'Toyota Fortuner Legender 4x4 2.8 D-4D', 'FORTUNER LEGENDER 4X4', 'TOYOTA · SUV 7 PLAZAS',
  2025, 'Nuevo', 4650000, 0, 204, 500, 7, NULL,
  '0 KM · NUEVO', 'ROJO', '3 FILAS CUERO',
  'Paquete Legender Bi-LED con 3 filas en cuero bitono y seguridad activa Toyota Safety Sense.',
  60, TRUE, 9
),
(
  'AM-2021-10',
  (SELECT id_modelo FROM modelos WHERE slug='hijet'),
  (SELECT id_tipo FROM tipos_carroceria WHERE clave_filtro='camioneta'), 2,
  (SELECT id_transmision FROM tipos_transmision WHERE nombre='Manual 5 Vel. con 4x4'),
  (SELECT id_traccion FROM tipos_traccion WHERE codigo='4X4'),
  (SELECT id_combustible FROM tipos_combustible WHERE codigo='GASOLINA'),
  'Daihatsu Hijet Truck 4x4 Cabina A/C', 'HIJET TRUCK 4X4 A/C', 'DAIHATSU · ''EL PLATANERITO''',
  2021, 'Usado', 485000, 32000, 53, 60, 2, 350,
  '★ ULTRA ECONÓMICO · 4X4', 'VERDE', 'A/C CONGELANDO',
  'Utilitario liviano 4x4 con aire acondicionado original y compuertas abatibles a los 3 costados.',
  12, TRUE, 10
),
(
  'AM-2024-11',
  (SELECT id_modelo FROM modelos WHERE slug='gle-450'),
  (SELECT id_tipo FROM tipos_carroceria WHERE clave_filtro='jeepeta'), 1,
  (SELECT id_transmision FROM tipos_transmision WHERE nombre='9G-TRONIC Automática 9 Vel.'),
  (SELECT id_traccion FROM tipos_traccion WHERE codigo='4MATIC'),
  (SELECT id_combustible FROM tipos_combustible WHERE codigo='MILD_HYBRID'),
  'Mercedes-Benz GLE 450 4MATIC AMG Line', 'GLE 450 4MATIC AMG LINE', 'MERCEDES-BENZ · SUV',
  2024, 'Usado', 5850000, 18200, 381, 500, 7, NULL,
  '★ USADO CERTIFICADO', 'AMARILLO', '18,200 KM',
  'SUV AMG Line con suspensión neumática AIRMATIC, techo panorámico doble y sonido Burmester 3D.',
  24, TRUE, 11
),
(
  'AM-2025-12',
  (SELECT id_modelo FROM modelos WHERE slug='911'),
  (SELECT id_tipo FROM tipos_carroceria WHERE clave_filtro='coupe'), 1,
  (SELECT id_transmision FROM tipos_transmision WHERE nombre='PDK 7 Velocidades'),
  (SELECT id_traccion FROM tipos_traccion WHERE codigo='RWD'),
  (SELECT id_combustible FROM tipos_combustible WHERE codigo='GASOLINA'),
  'Porsche 911 GT3 RS Weissach', '911 GT3 RS WEISSACH', 'PORSCHE · SUPERDEPORTIVO',
  2025, 'Nuevo', 19850000, 0, 525, 465, 2, NULL,
  '0 KM · NUEVO', 'ROJO', 'WEISSACH',
  'Superdeportivo con paquete Weissach en fibra de carbono, sistema DRS activo y frenos PCCB.',
  36, TRUE, 12
),
(
  'AM-2025-13',
  (SELECT id_modelo FROM modelos WHERE slug='camry'),
  (SELECT id_tipo FROM tipos_carroceria WHERE clave_filtro='sedan'), 1,
  (SELECT id_transmision FROM tipos_transmision WHERE nombre='e-CVT con Levas en Volante'),
  (SELECT id_traccion FROM tipos_traccion WHERE codigo='FWD'),
  (SELECT id_combustible FROM tipos_combustible WHERE codigo='HYBRID'),
  'Toyota Camry XSE Hybrid 2.5L', 'TOYOTA CAMRY XSE HYBRID', 'TOYOTA · SEDÁN EJECUTIVO',
  2025, 'Nuevo', 2750000, 0, 225, 221, 5, NULL,
  'HÍBRIDO · AÑO 2025', 'VERDE', 'CUERO ROJO',
  'Sedán ejecutivo híbrido con interior en cuero Cockpit Red y consumo referencial de 25 km/l.',
  60, FALSE, 13
);

-- Imágenes principales (1 a 1 vía uq_vehiculo_imagen_principal)
INSERT INTO vehiculo_imagenes (vehiculo_id, url, texto_alternativo, es_principal, orden)
SELECT id_vehiculo,
  CASE sku
    WHEN 'AM-2022-01' THEN '/src/assets/images/hyundai_sonata_lf_1794259285846.jpg'
    WHEN 'AM-2021-02' THEN '/src/assets/images/toyota_vitz_hatch_1794259286877.jpg'
    WHEN 'AM-2025-03' THEN '/src/assets/images/toyota_hilux_truck_1794259286378.jpg'
    WHEN 'AM-2025-04' THEN '/src/assets/images/toyota_prado_txl_1794259287371.jpg'
    WHEN 'AM-2022-05' THEN '/src/assets/images/kia_k5_sedan_1794259289397.jpg'
    WHEN 'AM-2022-06' THEN '/src/assets/images/honda_crv_suv_1794259290558.jpg'
    WHEN 'AM-2023-07' THEN '/src/assets/images/honda_civic_sedan_1794259289266.jpg'
    WHEN 'AM-2022-08' THEN '/src/assets/images/toyota_4runner_suv_1794259290664.jpg'
    WHEN 'AM-2025-09' THEN '/src/assets/images/toyota_fortuner_suv_1794259290778.jpg'
    WHEN 'AM-2021-10' THEN '/src/assets/images/daihatsu_hijet_truck_1794259288390.jpg'
    WHEN 'AM-2024-11' THEN '/src/assets/images/mercedes_gle_suv_1794259292066.jpg'
    WHEN 'AM-2025-12' THEN '/src/assets/images/porsche_911_gt3rs_1794259292474.jpg'
    WHEN 'AM-2025-13' THEN '/src/assets/images/toyota_camry_xse_1794259738036.jpg'
  END,
  titulo,
  TRUE,
  1
FROM vehiculos;
```
