-- ============================================================================
--  Odissey — endurecer pedidos, valoraciones y alta de perfil
--  Ejecutar UNA vez en Supabase > SQL Editor.
--
--  Este fichero cierra los puntos de la auditoría que solo se pueden
--  arreglar en la base de datos:
--
--    · Un pedido no puede entrar ya como "pagado" o "entregado": el
--      estado se fuerza a 'pendiente' en el servidor.
--    · La cantidad tiene que estar entre 1 y 99 (antes se aceptaba una
--      cantidad negativa o enorme).
--    · El precio se recalcula contra la tabla products. El navegador ya
--      no decide cuánto cuesta un pedido.
--    · Al registrarse, el perfil solo puede crearse con rol 'user'.
--    · Una valoración por cuenta y miembro del staff (además de la
--      comprobación que ya hace la web).
--
--  Es idempotente: se puede ejecutar más de una vez sin duplicar nada.
-- ============================================================================


-- ============================================================================
--  1. CATÁLOGO DE LA TIENDA
--  ---------------------------------------------------------------------------
--  El precio de un pedido se valida contra esta tabla. Si la tabla está
--  vacía, el trigger solo comprueba límites razonables (ver más abajo),
--  así que estos productos tienen que existir para que la validación de
--  precio sea estricta.
--
--  Son los mismos productos y precios que shop-config.js. ON CONFLICT DO
--  NOTHING: si ya los editaste desde el panel, no se pisan.
-- ============================================================================
INSERT INTO public.products (id, name, price, category, icon, badge, image, sort_order)
VALUES
  ('dios-del-mar',  'Kit Dios Del Mar', 9.99, 'Rangos', '🌊', 'POPULAR', 'img/diosdelmar.webp', 0),
  ('semidios',      'Kit SemiDios',     7.99, 'Rangos', '⚡', NULL,      'img/semidios.webp',   1),
  ('heroe',         'Kit Heroe',        5.99, 'Rangos', '🦸', NULL,      'img/heroe.webp',      2),
  ('capitan',       'Kit Capitan',      4.99, 'Rangos', '⚓', NULL,      'img/capitan.webp',    3),
  ('llave-infernal','Llave Infernal',   2.99, 'Llaves', '🔥', NULL,      NULL,                  4)
ON CONFLICT (id) DO NOTHING;


-- ============================================================================
--  2. TRIGGER DE PEDIDOS
--  ---------------------------------------------------------------------------
--  BEFORE INSERT: se ejecuta antes de que la RLS compruebe la fila, así
--  que aunque el navegador mande status='pagado', la fila entra como
--  'pendiente'. Es la única forma de que el estado no sea falsificable:
--  una comprobación en JavaScript se salta llamando a Supabase directo.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.preparar_pedido()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_nombre text;
  v_precio numeric(10,2);
  v_hay_catalogo boolean;
BEGIN
  -- El id lo pone la web, pero si falta se genera uno aquí para no romper
  -- el NOT NULL de la clave primaria.
  IF NEW.id IS NULL OR btrim(NEW.id) = '' THEN
    NEW.id := 'ord_' || substr(md5(random()::text || clock_timestamp()::text), 1, 20);
  END IF;

  -- El dueño del pedido es siempre la sesión, nunca lo que mande el cliente.
  IF auth.uid() IS NOT NULL THEN
    NEW.user_id := auth.uid();
  END IF;

  -- Estado: solo el staff puede cambiarlo después. Al crear, pendiente.
  NEW.status := 'pendiente';

  -- Fecha: la pone el servidor si el cliente no manda una válida.
  IF NEW.date IS NULL OR btrim(NEW.date) = '' THEN
    NEW.date := to_char(now(), 'YYYY-MM-DD');
  END IF;

  IF NEW.product IS NULL OR btrim(NEW.product) = '' OR char_length(NEW.product) > 120 THEN
    RAISE EXCEPTION 'producto_invalido';
  END IF;

  IF NEW.qty IS NULL OR NEW.qty < 1 OR NEW.qty > 99 THEN
    RAISE EXCEPTION 'cantidad_invalida';
  END IF;

  IF NEW.usd IS NULL OR NEW.usd < 0 OR NEW.usd > 1000 THEN
    RAISE EXCEPTION 'precio_invalido';
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.products) INTO v_hay_catalogo;

  SELECT p.name, p.price
    INTO v_nombre, v_precio
    FROM public.products p
   WHERE p.id = NEW.product OR p.name = NEW.product
   ORDER BY (p.id = NEW.product) DESC
   LIMIT 1;

  IF v_nombre IS NOT NULL THEN
    -- El nombre guardado es el del catálogo y el total se recalcula.
    IF v_precio IS NULL OR v_precio < 0 THEN
      RAISE EXCEPTION 'precio_invalido';
    END IF;
    NEW.product := v_nombre;
    IF NEW.usd <> round(v_precio * NEW.qty, 2) THEN
      RAISE EXCEPTION 'precio_no_coincide';
    END IF;
  ELSIF v_hay_catalogo THEN
    -- Hay catálogo y este producto no está: no se acepta.
    RAISE EXCEPTION 'producto_invalido';
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_preparar_pedido ON public.orders;
CREATE TRIGGER trg_preparar_pedido
  BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.preparar_pedido();


-- ============================================================================
--  3. LÍMITES DE LA TABLA ORDERS
--  ---------------------------------------------------------------------------
--  NOT VALID: no se revisan las filas antiguas (podría haber pedidos
--  históricos raros), pero las nuevas sí se comprueban siempre.
-- ============================================================================
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_qty_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_qty_check CHECK (qty BETWEEN 1 AND 99) NOT VALID;

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_usd_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_usd_check CHECK (usd >= 0 AND usd <= 1000) NOT VALID;

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_status_check
  CHECK (status IN ('pendiente', 'pagado', 'entregado', 'cancelado')) NOT VALID;

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_product_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_product_check
  CHECK (product IS NOT NULL AND char_length(product) BETWEEN 1 AND 120) NOT VALID;


-- ============================================================================
--  4. POLÍTICA DE ALTA DE PEDIDOS
--  ---------------------------------------------------------------------------
--  Se vuelve a crear con las mismas condiciones de propiedad, más el
--  estado y la cantidad. El trigger ya los normaliza, pero la policy es
--  la segunda barrera si alguien la toca sin querer.
-- ============================================================================
DROP POLICY IF EXISTS orders_crear ON public.orders;
CREATE POLICY orders_crear ON public.orders
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL
    AND user_id = auth.uid()
    AND status = 'pendiente'
    AND qty BETWEEN 1 AND 99
    AND usd >= 0
  );


-- ============================================================================
--  5. ALTA DE PERFIL: SOLO ROL 'user'
--  ---------------------------------------------------------------------------
--  El trigger crear_perfil() ya crea el perfil con rol 'user'. Esta
--  policy cierra la puerta a que alguien llame a la API con
--  rol='admin' y se salte el trigger.
-- ============================================================================
DROP POLICY IF EXISTS perfiles_insertar ON public.profiles;
CREATE POLICY perfiles_insertar ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id AND rol = 'user');


-- ============================================================================
--  6. VALORACIONES: UNA POR CUENTA Y STAFF
--  ---------------------------------------------------------------------------
--  La web ya lo comprueba, pero se puede saltar llamando a Supabase
--  directamente. Este índice lo impide en la base. Si ya hubiera
--  duplicados históricos, se avisa y se salta el índice en vez de tirar
--  abajo el resto de la migración:
--
--    SELECT user_id, staff, count(*) FROM public.ratings
--    GROUP BY user_id, staff HAVING count(*) > 1;
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.ratings GROUP BY user_id, staff HAVING count(*) > 1
  ) THEN
    RAISE NOTICE 'Hay valoraciones duplicadas: no se creó ratings_user_staff_uniq. Bórralas y vuelve a ejecutar esta sección.';
  ELSE
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS ratings_user_staff_uniq ON public.ratings (user_id, staff)';
  END IF;
END $$;

ALTER TABLE public.ratings DROP CONSTRAINT IF EXISTS ratings_stars_check;
ALTER TABLE public.ratings
  ADD CONSTRAINT ratings_stars_check CHECK (stars BETWEEN 1 AND 5) NOT VALID;


-- ============================================================================
--  7. REPORTES: AL CREAR, SIEMPRE 'nuevo'
--  ---------------------------------------------------------------------------
--  El estado lo cambia el staff. Un usuario no puede crear un reporte
--  que ya salga como resuelto.
-- ============================================================================
DROP POLICY IF EXISTS reports_crear ON public.reports;
CREATE POLICY reports_crear ON public.reports
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL
    AND user_id = auth.uid()
    AND status = 'nuevo'
  );


-- ============================================================================
--  8. COMPROBACIÓN
--  ---------------------------------------------------------------------------
--  Debe devolver tres filas con listo = true.
-- ============================================================================
SELECT 'pedidos: trigger' AS comprobacion,
       EXISTS (
         SELECT 1 FROM pg_trigger
          WHERE tgname = 'trg_preparar_pedido' AND NOT tgisinternal
       ) AS listo
UNION ALL
SELECT 'pedidos: politica',
       EXISTS (
         SELECT 1 FROM pg_policies
          WHERE schemaname = 'public' AND tablename = 'orders'
            AND policyname = 'orders_crear'
       )
UNION ALL
SELECT 'perfiles: alta solo user',
       EXISTS (
         SELECT 1 FROM pg_policies
          WHERE schemaname = 'public' AND tablename = 'profiles'
            AND policyname = 'perfiles_insertar'
       );
