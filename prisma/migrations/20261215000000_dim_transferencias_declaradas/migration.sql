-- G-J1: transferencias declaradas antes de aparecer en el padrón.
-- Estados: declarada -> en_padron -> confirmada. Sin FKs duras (se validan en el service).
CREATE TABLE dim_transferencias_declaradas (
  id                     UUID         NOT NULL DEFAULT gen_random_uuid(),
  apellido               VARCHAR(120) NOT NULL,
  nombre                 VARCHAR(120) NOT NULL,
  cuil                   VARCHAR(11)  NOT NULL,
  sigla_origen           VARCHAR(20)  NOT NULL,
  sigla_destino          VARCHAR(20)  NOT NULL,
  estado                 VARCHAR(20)  NOT NULL DEFAULT 'declarada',
  declarada_por_id       UUID,
  aparecio_en_padron_at  TIMESTAMPTZ(6),
  aparecio_sesion_id     UUID,
  id_sial_rol_padron     VARCHAR(12),
  codigo_cargo           VARCHAR(30),
  confirmada_por_id      UUID,
  confirmada_at          TIMESTAMPTZ(6),
  created_at             TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT dim_transferencias_declaradas_pkey PRIMARY KEY (id)
);

CREATE INDEX dim_transferencias_declaradas_cuil_idx ON dim_transferencias_declaradas(cuil);
CREATE INDEX dim_transferencias_declaradas_estado_idx ON dim_transferencias_declaradas(estado);
CREATE INDEX dim_transferencias_declaradas_sigla_destino_idx ON dim_transferencias_declaradas(sigla_destino);
