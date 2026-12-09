package site.odissey.rankprefix;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import net.luckperms.api.LuckPerms;
import org.bukkit.plugin.RegisteredServiceProvider;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.configuration.file.FileConfiguration;
import org.bukkit.configuration.file.YamlConfiguration;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Local-only bridge from the Paper LuckPerms API to sync-tops.cjs. */
public final class RankPrefixBridge extends JavaPlugin {
    private static final Pattern UUID_PATTERN = Pattern.compile(
            "(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
    );
    private static final int MAX_BODY_BYTES = 16_384;
    private static final int MAX_UUIDS = 100;

    private HttpServer httpServer;
    private ExecutorService executor;
    private LuckPerms luckPerms;
    private byte[] tokenBytes;

    @Override
    public void onEnable() {
        saveDefaultConfig();
        if (!mergeMissingConfigDefaults()) {
            getServer().getPluginManager().disablePlugin(this);
            return;
        }

        String token = getConfig().getString("api-token", "").trim();
        if (token.length() < 32 || token.toLowerCase().contains("change-me")) {
            getLogger().severe("Set api-token in plugins/OdisseyRankPrefixBridge/config.yml (32+ characters). Bridge disabled.");
            getServer().getPluginManager().disablePlugin(this);
            return;
        }
        tokenBytes = token.getBytes(StandardCharsets.UTF_8);

        RegisteredServiceProvider<LuckPerms> provider = getServer().getServicesManager().getRegistration(LuckPerms.class);
        if (provider == null) {
            getLogger().severe("LuckPerms API was not registered. Bridge disabled.");
            getServer().getPluginManager().disablePlugin(this);
            return;
        }
        luckPerms = provider.getProvider();

        try {
            int port = Math.max(1024, Math.min(65535, getConfig().getInt("port", 8765)));
            httpServer = HttpServer.create(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), port), 0);
            executor = Executors.newFixedThreadPool(2, runnable -> {
                Thread thread = new Thread(runnable, "odissey-rank-prefix-http");
                thread.setDaemon(true);
                return thread;
            });
            httpServer.setExecutor(executor);
            httpServer.createContext("/ranks", this::handleRanks);
            httpServer.start();
            getLogger().info("Local prefix bridge listening on 127.0.0.1:" + port + "/ranks");
        } catch (IOException exception) {
            getLogger().severe("Could not start local prefix bridge: " + exception.getMessage());
            getServer().getPluginManager().disablePlugin(this);
        }
    }

    /** Adds new settings from the jar without replacing values in an existing config.yml. */
    private boolean mergeMissingConfigDefaults() {
        File configFile = new File(getDataFolder(), "config.yml");
        try (InputStream defaultsStream = Objects.requireNonNull(getResource("config.yml"));
             InputStreamReader defaultsReader = new InputStreamReader(defaultsStream, StandardCharsets.UTF_8)) {
            FileConfiguration existing = YamlConfiguration.loadConfiguration(configFile);
            FileConfiguration defaults = YamlConfiguration.loadConfiguration(defaultsReader);
            if (mergeMissingValues(existing, defaults)) {
                existing.save(configFile);
                reloadConfig();
                getLogger().info("Added new default settings to config.yml; existing values were kept.");
            }
            return true;
        } catch (IOException | RuntimeException exception) {
            getLogger().severe("Could not update config.yml while preserving existing values: " + exception.getMessage());
            return false;
        }
    }

    private static boolean mergeMissingValues(ConfigurationSection existing, ConfigurationSection defaults) {
        boolean changed = false;
        for (String key : defaults.getKeys(false)) {
            ConfigurationSection defaultSection = defaults.getConfigurationSection(key);
            if (defaultSection != null) {
                ConfigurationSection currentSection = existing.getConfigurationSection(key);
                if (currentSection == null && !existing.contains(key)) {
                    currentSection = existing.createSection(key);
                    changed = true;
                }
                if (currentSection != null) changed |= mergeMissingValues(currentSection, defaultSection);
            } else if (!existing.contains(key)) {
                existing.set(key, defaults.get(key));
                changed = true;
            }
        }
        return changed;
    }

    private void handleRanks(HttpExchange exchange) throws IOException {
        try {
            if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                respond(exchange, 405, "{\"error\":\"method_not_allowed\"}");
                return;
            }
            String authorization = exchange.getRequestHeaders().getFirst("Authorization");
            String supplied = authorization != null && authorization.startsWith("Bearer ")
                    ? authorization.substring(7) : "";
            if (!MessageDigest.isEqual(tokenBytes, supplied.getBytes(StandardCharsets.UTF_8))) {
                respond(exchange, 401, "{\"error\":\"unauthorized\"}");
                return;
            }

            byte[] body = readBounded(exchange.getRequestBody(), MAX_BODY_BYTES);
            String json = new String(body, StandardCharsets.UTF_8);
            Matcher matcher = UUID_PATTERN.matcher(json);
            LinkedHashSet<UUID> ids = new LinkedHashSet<>();
            while (matcher.find() && ids.size() < MAX_UUIDS) {
                try { ids.add(UUID.fromString(matcher.group())); } catch (IllegalArgumentException ignored) { }
            }

            List<CompletableFuture<Map.Entry<UUID, String>>> futures = new ArrayList<>();
            for (UUID id : ids) {
                futures.add(luckPerms.getUserManager().loadUser(id).thenApply(user -> {
                    if (user == null) throw new IllegalStateException("LuckPerms no encontró " + id);
                    try {
                        String prefix = user.getCachedData().getMetaData().getPrefix();
                        return Map.entry(id, prefix == null ? "" : prefix);
                    } finally {
                        luckPerms.getUserManager().cleanupUser(user);
                    }
                }));
            }

            CompletableFuture.allOf(futures.toArray(new CompletableFuture[0])).get(25, TimeUnit.SECONDS);
            StringBuilder result = new StringBuilder("{\"ranks\":{");
            boolean first = true;
            for (CompletableFuture<Map.Entry<UUID, String>> future : futures) {
                Map.Entry<UUID, String> entry = future.join();
                if (!first) result.append(',');
                first = false;
                result.append('"').append(entry.getKey()).append("\":\"")
                        .append(escapeJson(entry.getValue())).append('"');
            }
            result.append("}}");
            respond(exchange, 200, result.toString());
        } catch (Exception exception) {
            getLogger().warning("Prefix lookup failed: " + exception.getMessage());
            respond(exchange, 503, "{\"error\":\"prefix_lookup_failed\"}");
        } finally {
            exchange.close();
        }
    }

    private static byte[] readBounded(InputStream input, int limit) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[2048];
        int total = 0;
        int read;
        while ((read = input.read(buffer)) != -1) {
            total += read;
            if (total > limit) throw new IOException("request_too_large");
            output.write(buffer, 0, read);
        }
        return output.toByteArray();
    }

    private static String escapeJson(String value) {
        StringBuilder escaped = new StringBuilder();
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '"': escaped.append("\\\""); break;
                case '\\': escaped.append("\\\\"); break;
                case '\b': escaped.append("\\b"); break;
                case '\f': escaped.append("\\f"); break;
                case '\n': escaped.append("\\n"); break;
                case '\r': escaped.append("\\r"); break;
                case '\t': escaped.append("\\t"); break;
                default:
                    if (c < 0x20) escaped.append(String.format("\\u%04x", (int)c));
                    else escaped.append(c);
            }
        }
        return escaped.toString();
    }

    private static void respond(HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        exchange.getResponseHeaders().set("Cache-Control", "no-store");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
    }

    @Override
    public void onDisable() {
        if (httpServer != null) httpServer.stop(0);
        if (executor != null) executor.shutdownNow();
    }
}
