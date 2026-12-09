# OdisseyTopsBridge

Este plugin sincroniza BK-Tops con Supabase y escribe también el prefijo
resuelto por LuckPerms (`rank_prefix`) en cada jugador. El servidor solo
necesita este plugin además de sus dependencias normales: BK-Tops y LuckPerms.

## Instalar la versión unificada

1. En el SQL Editor de Supabase ejecuta
   `Odissey-Web/supabase/13-player-profile-metadata.sql` si aún no lo hiciste.
   La migración 12 para `rank_prefix` también debe estar aplicada.
2. Reemplaza `OdisseyTopsBridge.jar` en `plugins/` con la versión 1.2.0 compilada
   desde este proyecto.
3. Quita de `plugins/` el antiguo `OdisseyRankPrefixBridge.jar`; ya no hace
   falta un segundo plugin ni un token HTTP para los rangos.
4. Conserva la configuración existente de `plugins/OdisseyTopsBridge/`. No
   cambies la URL ni la service key de Supabase.
5. Reinicia Paper. El primer envío ocurre a los 30 segundos; también puedes
   usar `/odtops` como operador para sincronizarlo manualmente.

El plugin agrega a cada fila el prefijo, el primer ingreso, la última conexión
y si el UUID corresponde a una sesión premium del servidor. Las fechas se
guardan como milisegundos Unix UTC. Si LuckPerms no puede resolver algún
prefijo, o Supabase no tiene alguna columna requerida, conserva los tops
anteriores en lugar de borrarlos.

## Compilar

Requiere Java 21 o superior y conexión a internet para descargar las APIs de
Paper, BK-Tops y LuckPerms:

```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

El JAR se genera como `OdisseyTopsBridge.jar` en la raíz del proyecto. El
plugin compila contra Paper 1.21.11, BK-Tops 1.9.0 y LuckPerms API 5.5; BK-Tops
y LuckPerms se mantienen como plugins separados del servidor.
