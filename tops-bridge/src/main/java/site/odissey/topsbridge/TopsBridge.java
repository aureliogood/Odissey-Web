package site.odissey.topsbridge;

import com.blakube.bktops.api.TopAPI;
import com.blakube.bktops.api.TopAPIProvider;
import com.blakube.bktops.api.top.Top;
import com.blakube.bktops.api.top.TopEntry;
import net.luckperms.api.LuckPerms;
import org.bukkit.Bukkit;
import org.bukkit.OfflinePlayer;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.plugin.RegisteredServiceProvider;
import org.bukkit.plugin.java.JavaPlugin;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/**
 * Lee los tops de BK-Tops (en memoria, sin tocar MySQL) y los envia a la
 * tabla server_tops de Supabase. La web lee de ahi mediante /api/tops.
 */
public final class TopsBridge extends JavaPlugin {

    private HttpClient http;
    private LuckPerms luckPerms;
    private String supabaseUrl;
    private String serviceKey;
    private List<String> topIds = new ArrayList<>();
    private int limit = 10;

    private static final class DatosJugador {
        private final long firstJoinedAt;
        private final long lastLoginAt;
        private final boolean premium;

        private DatosJugador(long firstJoinedAt, long lastLoginAt, boolean premium) {
            this.firstJoinedAt = firstJoinedAt;
            this.lastLoginAt = lastLoginAt;
            this.premium = premium;
        }
    }

    @Override
    public void onEnable() {
        saveDefaultConfig();
        recargarAjustes();

        RegisteredServiceProvider<LuckPerms> luckPermsProvider = Bukkit.getServicesManager().getRegistration(LuckPerms.class);
        luckPerms = luckPermsProvider == null ? null : luckPermsProvider.getProvider();
        if (luckPerms == null) {
            getLogger().severe("LuckPerms no esta disponible. El plugin necesita LuckPerms para sincronizar prefijos.");
            Bukkit.getPluginManager().disablePlugin(this);
            return;
        }

        http = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();

        long minutos = Math.max(1, getConfig().getInt("sync.minutes", 5));
        long ticks = minutos * 60L * 20L;

        // Primera pasada a los 30 s de arrancar, luego cada X minutos.
        Bukkit.getScheduler().runTaskLater(this, this::recogerYEnviar, 20L * 30L);
        Bukkit.getScheduler().runTaskTimer(this, this::recogerYEnviar, ticks, ticks);

        getLogger().info("Activo. Tops: " + String.join(", ", topIds) + " | cada " + minutos + " min");
    }

    private void recargarAjustes() {
        supabaseUrl = String.valueOf(getConfig().getString("supabase.url", "")).replaceAll("/+$", "");
        serviceKey = String.valueOf(getConfig().getString("supabase.service-key", ""));
        limit = Math.max(1, Math.min(100, getConfig().getInt("sync.limit", 10)));
        topIds = new ArrayList<>(getConfig().getStringList("tops"));
        if (topIds.isEmpty()) {
            topIds.add("kills_perma");
            topIds.add("money");
            topIds.add("play_time");
        }
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!command.getName().equalsIgnoreCase("odtops")) {
            return false;
        }
        sender.sendMessage("[OdisseyTopsBridge] Sincronizando...");
        recogerYEnviar();
        return true;
    }

    /**
     * Se ejecuta en el hilo principal porque lee datos del plugin BK-Tops.
     * El envio HTTP se lanza aparte para no bloquear el servidor.
     */
    private void recogerYEnviar() {
        if (supabaseUrl.isBlank() || serviceKey.isBlank() || serviceKey.startsWith("PEGA")) {
            getLogger().warning("Falta configurar supabase.url / supabase.service-key en config.yml");
            return;
        }
        if (!TopAPIProvider.isAvailable()) {
            getLogger().warning("BK-Tops no esta disponible todavia.");
            return;
        }

        TopAPI api = TopAPIProvider.getInstance();
        if (api == null) {
            getLogger().warning("La API de BK-Tops no esta inicializada.");
            return;
        }

        String ahora = Instant.now().toString();
        Map<String, List<Map<String, Object>>> datos = new LinkedHashMap<>();
        Map<UUID, DatosJugador> datosJugadores = new HashMap<>();

        for (String topId : topIds) {
            Top<?> top = api.getTop(topId);
            if (top == null) {
                getLogger().warning("El top '" + topId + "' no existe en BK-Tops (revisa tops.yml).");
                continue;
            }

            List<? extends TopEntry<?>> entradas;
            try {
                entradas = top.getEntries();
            } catch (RuntimeException ex) {
                getLogger().warning("No se pudo leer el top '" + topId + "': " + ex.getMessage());
                continue;
            }

            List<Map<String, Object>> filas = new ArrayList<>();
            int total = Math.min(limit, entradas == null ? 0 : entradas.size());
            for (int i = 0; i < total; i++) {
                TopEntry<?> entrada = entradas.get(i);
                if (entrada == null) continue;

                Map<String, Object> fila = new LinkedHashMap<>();
                fila.put("top_id", topId);
                fila.put("position", entrada.getPosition() > 0 ? entrada.getPosition() : i + 1);
                fila.put("player_name", limpiarNombre(entrada.getDisplayName()));
                Object id = entrada.getIdentifier();
                UUID uuid = leerUuid(id);
                fila.put("player_uuid", uuid == null ? (id == null ? null : String.valueOf(id)) : uuid.toString());
                fila.put("rank_prefix", null);
                DatosJugador datosJugador = uuid == null ? null : datosJugadores.computeIfAbsent(uuid,
                        clave -> leerDatosJugador(clave, limpiarNombre(entrada.getDisplayName())));
                fila.put("first_joined_at", datosJugador == null || datosJugador.firstJoinedAt <= 0 ? null : datosJugador.firstJoinedAt);
                fila.put("last_login_at", datosJugador == null || datosJugador.lastLoginAt <= 0 ? null : datosJugador.lastLoginAt);
                fila.put("is_premium", datosJugador == null ? null : datosJugador.premium);
                double valor = entrada.getValue();
                fila.put("value", Double.isFinite(valor) ? valor : 0d);
                fila.put("updated_at", ahora);
                filas.add(fila);
            }
            datos.put(topId, filas);
        }

        if (datos.isEmpty()) {
            return;
        }
        Bukkit.getScheduler().runTaskAsynchronously(this, () -> resolverPrefijosYEnviar(datos));
    }

    /** Resuelve los prefijos fuera del hilo principal y solo reemplaza tops si LuckPerms respondió bien. */
    private void resolverPrefijosYEnviar(Map<String, List<Map<String, Object>>> datos) {
        Map<UUID, CompletableFuture<String>> consultas = new LinkedHashMap<>();
        for (List<Map<String, Object>> filas : datos.values()) {
            for (Map<String, Object> fila : filas) {
                UUID uuid = leerUuid(fila.get("player_uuid"));
                if (uuid == null || consultas.containsKey(uuid)) continue;
                consultas.put(uuid, luckPerms.getUserManager().loadUser(uuid).thenApply(user -> {
                    if (user == null) return "";
                    try {
                        String prefijo = user.getCachedData().getMetaData().getPrefix();
                        return prefijo == null ? "" : limpiarColores(prefijo);
                    } finally {
                        luckPerms.getUserManager().cleanupUser(user);
                    }
                }));
            }
        }

        try {
            CompletableFuture.allOf(consultas.values().toArray(new CompletableFuture<?>[0]))
                    .get(25, TimeUnit.SECONDS);
            for (List<Map<String, Object>> filas : datos.values()) {
                for (Map<String, Object> fila : filas) {
                    UUID uuid = leerUuid(fila.get("player_uuid"));
                    CompletableFuture<String> consulta = uuid == null ? null : consultas.get(uuid);
                    String prefijo = consulta == null ? "" : consulta.join();
                    fila.put("rank_prefix", prefijo.isBlank() ? null : prefijo);
                }
            }
            int esquema = peticion("server_tops?select=rank_prefix,first_joined_at,last_login_at,is_premium&limit=0", "GET", null);
            if (esquema < 200 || esquema >= 300) {
                getLogger().warning("Supabase no confirma las columnas de perfil; no se modificaron los tops existentes. Ejecuta la migracion 13.");
                return;
            }
            enviar(datos);
        } catch (Exception ex) {
            getLogger().warning("No se sincronizaron los tops porque LuckPerms no pudo resolver todos los prefijos; se conservaron los datos anteriores: " + ex.getMessage());
        }
    }

    private static UUID leerUuid(Object valor) {
        if (valor == null) return null;
        try {
            return UUID.fromString(String.valueOf(valor).trim());
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private static DatosJugador leerDatosJugador(UUID uuid, String nombreTop) {
        OfflinePlayer jugador = Bukkit.getOfflinePlayer(uuid);
        String nombre = jugador.getName();
        if (nombre == null || nombre.isBlank()) nombre = nombreTop;
        long primeraConexion = jugador.getFirstPlayed();
        long ultimaConexion = jugador.getLastLogin();
        UUID uuidOffline = UUID.nameUUIDFromBytes(("OfflinePlayer:" + nombre).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        boolean premium = Bukkit.getOnlineMode() || !uuid.equals(uuidOffline);
        return new DatosJugador(primeraConexion, ultimaConexion, premium);
    }

    private static String limpiarColores(String texto) {
        return texto.replaceAll("(?i)[§&][0-9A-FK-ORX]", "").trim();
    }

    private void enviar(Map<String, List<Map<String, Object>>> datos) {
        for (Map.Entry<String, List<Map<String, Object>>> entrada : datos.entrySet()) {
            String topId = entrada.getKey();
            List<Map<String, Object>> filas = entrada.getValue();
            try {
                // Se reemplaza el top completo: borrar y volver a insertar.
                int borrado = peticion("server_tops?top_id=eq." + codificar(topId), "DELETE", null);
                if (borrado < 200 || borrado >= 300) {
                    getLogger().warning("No se pudo limpiar el top '" + topId + "' (HTTP " + borrado + ")");
                    continue;
                }
                if (!filas.isEmpty()) {
                    int insertado = peticion("server_tops", "POST", construirJson(filas));
                    if (insertado < 200 || insertado >= 300) {
                        getLogger().warning("No se pudo insertar el top '" + topId + "' (HTTP " + insertado + ")");
                        continue;
                    }
                }
                getLogger().info(topId + ": " + filas.size() + " posiciones sincronizadas");
            } catch (Exception ex) {
                getLogger().warning("Error enviando '" + topId + "': " + ex.getMessage());
            }
        }
    }

    private int peticion(String ruta, String metodo, String cuerpo) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create(supabaseUrl + "/rest/v1/" + ruta))
                .timeout(Duration.ofSeconds(20))
                .header("apikey", serviceKey)
                .header("Content-Type", "application/json")
                .header("Prefer", "return=minimal");

        // Las claves nuevas (sb_secret_...) no son JWT: van SOLO en `apikey`.
        // Las antiguas (service_role, empiezan por eyJ) si necesitan el Bearer.
        if (!serviceKey.startsWith("sb_")) {
            builder.header("Authorization", "Bearer " + serviceKey);
        }

        if ("POST".equals(metodo)) {
            builder.POST(HttpRequest.BodyPublishers.ofString(cuerpo == null ? "[]" : cuerpo));
        } else if ("DELETE".equals(metodo)) {
            builder.DELETE();
        } else if ("GET".equals(metodo)) {
            builder.GET();
        } else {
            throw new IllegalArgumentException("Metodo HTTP no soportado: " + metodo);
        }

        HttpResponse<String> respuesta = http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
        if (respuesta.statusCode() >= 300) {
            getLogger().warning("Supabase " + respuesta.statusCode() + ": " + recortar(respuesta.body()));
        }
        return respuesta.statusCode();
    }

    private static String construirJson(List<Map<String, Object>> filas) {
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < filas.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append('{');
            int j = 0;
            for (Map.Entry<String, Object> campo : filas.get(i).entrySet()) {
                if (j++ > 0) sb.append(',');
                sb.append('"').append(campo.getKey()).append("\":");
                Object v = campo.getValue();
                if (v == null) {
                    sb.append("null");
                } else if (v instanceof Number || v instanceof Boolean) {
                    sb.append(v);
                } else {
                    sb.append('"').append(escapar(String.valueOf(v))).append('"');
                }
            }
            sb.append('}');
        }
        return sb.append(']').toString();
    }

    private static String escapar(String texto) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < texto.length(); i++) {
            char c = texto.charAt(i);
            switch (c) {
                case '"': sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                default:
                    if (c < 0x20) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
            }
        }
        return sb.toString();
    }

    private static String limpiarNombre(String nombre) {
        if (nombre == null || nombre.isBlank()) return "Desconocido";
        String limpio = nombre.replaceAll("[\\u00a7&][0-9a-fk-orx]", "").trim();
        return limpio.isEmpty() ? "Desconocido" : limpio;
    }

    private static String codificar(String texto) {
        return texto.replace("%", "%25").replace(" ", "%20").replace("&", "%26");
    }

    private static String recortar(String texto) {
        if (texto == null) return "";
        return texto.length() <= 300 ? texto : texto.substring(0, 300);
    }
}
