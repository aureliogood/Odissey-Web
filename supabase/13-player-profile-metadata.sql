-- Datos de perfil de Minecraft sincronizados por OdisseyTopsBridge desde Paper.
-- Las fechas se guardan como milisegundos Unix UTC.
ALTER TABLE public.server_tops
  ADD COLUMN IF NOT EXISTS first_joined_at bigint,
  ADD COLUMN IF NOT EXISTS last_login_at bigint,
  ADD COLUMN IF NOT EXISTS is_premium boolean;
