-- ============================================================================
--  Odissey — Snapshots temporales de inventarios ([inv] -> Discord -> Web)
--  Ejecutar en el SQL Editor de Supabase.
--
--  QUÉ HACE
--  ---------------------------------------------------------------------------
--  Crea la tabla donde MeteoriteDrop guarda snapshots temporales de 10 minutos
--  cuando un jugador escribe [inv] en el chat de Minecraft.
--  La web (odisseymc.site/inventario?id=...) lee únicamente snapshots NO
--  expirados gracias a la política RLS (expires_at > now()).
--  La escritura la hace únicamente el servidor de Minecraft con service_role.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.player_inventories (
  id             text        PRIMARY KEY,
  player_name    text        NOT NULL,
  player_uuid    text,
  inventory_json jsonb       NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS player_inventories_expires_idx
  ON public.player_inventories (expires_at);

ALTER TABLE public.player_inventories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "player_inventories_lectura_vigente" ON public.player_inventories;
CREATE POLICY "player_inventories_lectura_vigente"
  ON public.player_inventories
  FOR SELECT
  TO anon, authenticated
  USING (expires_at > now());

GRANT SELECT ON public.player_inventories TO anon, authenticated;
