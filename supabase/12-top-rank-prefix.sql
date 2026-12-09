-- Adds LuckPerms' resolved prefix (e.g. "Náufrago") to each BK-Tops entry.
-- Run once in Supabase SQL Editor before enabling the updated synchronizer.
ALTER TABLE public.server_tops
  ADD COLUMN IF NOT EXISTS rank_prefix text;
