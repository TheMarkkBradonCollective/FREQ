package com.tmbcworks.freq.listener

import android.content.Context
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import org.json.JSONArray
import org.json.JSONObject

/**
 * Station catalog shared by the native player and Android Auto browsing.
 *
 * It reads the same FREQ API the website uses (`GET /api/stations`), so the APK
 * never carries its own catalog or database. Rows are deduped by station id and
 * channel handle, and every stream link is rebuilt on our public relay domain —
 * a stored private or local address never reaches the native player.
 *
 * The optional "Studio on this network" entry comes from the Studio address in
 * FREQ settings and streams `/live.mp3` from the LAN, exactly like the web UI.
 */
internal class StationCatalog(private val context: Context) {

    data class Station(
        override val id: String,
        override val name: String,
        override val host: String,
        /** Relay key for this channel: handle, handle_2 or handle_3. */
        override val relayKey: String = "",
        override val genre: String,
        override val listeners: Int,
        override val isLive: Boolean,
        override val currentTrack: String?,
        override val listenUrl: String?,
    ) : CatalogStationLike {
        val playable: Boolean get() = !listenUrl.isNullOrBlank() && isLive
    }

    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private val io = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "freq-catalog").apply { isDaemon = true }
    }

    @Volatile private var stations: List<Station> = emptyList()
    @Volatile private var loaded = false
    @Volatile private var lastRefreshMs = 0L

    init {
        stations = readCache()
        loaded = stations.isNotEmpty()
    }

    /** Cloud stations followed by the optional local Studio entry, one row per station and channel. */
    fun snapshot(): List<Station> = StationCatalogRules.dedupe(
        buildList {
            localStudio()?.let { add(it) }
            addAll(stations)
        },
    )

    fun isLoaded(): Boolean = loaded

    /**
     * Refresh the cloud catalog. Safe to call often: requests inside
     * [MIN_REFRESH_MS] are skipped unless [force] is set.
     */
    fun refresh(force: Boolean = false, onDone: (() -> Unit)? = null) {
        val base = BuildConfig.FREQ_API_BASE.trimEnd('/')
        if (base.isEmpty()) {
            loaded = true
            onDone?.invoke()
            return
        }
        val now = System.currentTimeMillis()
        if (!force && now - lastRefreshMs < MIN_REFRESH_MS) {
            onDone?.invoke()
            return
        }
        lastRefreshMs = now
        io.execute {
            val fetched = fetch("$base/api/stations", base).ifEmpty { readCache() }
            if (fetched.isNotEmpty()) {
                stations = StationCatalogRules.dedupe(fetched)
                writeCache(stations)
            }
            loaded = true
            onDone?.invoke()
        }
    }

    /** One quiet retry for a slow mobile network, then fall back to saved rows. */
    private fun fetch(url: String, base: String): List<Station> {
        repeat(2) { attempt ->
            val rows = fetchOnce(url, base)
            if (rows.isNotEmpty()) return rows
            if (attempt == 0) {
                try {
                    Thread.sleep(450)
                } catch (_: InterruptedException) {
                    Thread.currentThread().interrupt()
                    return emptyList()
                }
            }
        }
        return emptyList()
    }

    private fun fetchOnce(url: String, base: String): List<Station> {
        var connection: HttpURLConnection? = null
        return try {
            connection = (URL(url).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 6_000
                readTimeout = 8_000
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "FREQListener-Android")
            }
            if (connection.responseCode !in 200..299) return emptyList()
            parse(connection.inputStream.bufferedReader().use { it.readText() }, base)
        } catch (_: Exception) {
            emptyList()
        } finally {
            connection?.disconnect()
        }
    }

    private fun parse(body: String, base: String): List<Station> {
        return try {
            val rows = JSONObject(body).optJSONArray("stations") ?: return emptyList()
            val parsed = (0 until rows.length()).mapNotNull { index ->
                val row = rows.optJSONObject(index) ?: return@mapNotNull null
                val name = row.optString("name").trim()
                if (name.isEmpty()) return@mapNotNull null
                val id = row.optString("id").trim()
                val host = row.optString("host_name").trim()
                val relayKey = row.optString("relay_key")
                    .takeIf { it.isNotBlank() && it != "null" }
                    ?.trim()
                    ?: host
                val storedListen = row.optString("listen_url").takeIf { it.isNotBlank() && it != "null" }
                Station(
                    id = id,
                    name = name,
                    host = host,
                    relayKey = relayKey,
                    genre = row.optString("genre"),
                    listeners = row.optInt("listeners"),
                    isLive = row.optBoolean("is_live"),
                    currentTrack = row.optString("current_track").takeIf { it.isNotBlank() && it != "null" },
                    // Public relay link on our own domain from the API. Never a local IP.
                    listenUrl = StreamUrlPolicy.publicStreamUrl(storedListen, base, relayKey).takeIf { it.isNotEmpty() },
                )
            }
            StationCatalogRules.dedupe(parsed)
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun localStudio(): Station? {
        val host = context.getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE)
            .getString(MainActivity.KEY_LISTENER_URL, null)
            ?.trim()
            ?.takeIf { it.isNotEmpty() }
            ?: return null
        return Station(
            id = LOCAL_STUDIO_ID,
            name = "Studio on this network",
            host = host.removePrefix("http://").removePrefix("https://"),
            relayKey = "",
            genre = "Local WiFi",
            listeners = 0,
            isLive = true,
            currentTrack = null,
            listenUrl = "${host.trimEnd('/')}/live.mp3",
        )
    }

    private fun readCache(): List<Station> {
        val raw = prefs.getString(KEY_CACHE, null) ?: return emptyList()
        return parse(raw, BuildConfig.FREQ_API_BASE.trimEnd('/'))
    }

    private fun writeCache(rows: List<Station>) {
        val array = JSONArray()
        rows.forEach { station ->
            array.put(
                JSONObject()
                    .put("id", station.id)
                    .put("name", station.name)
                    .put("host_name", station.host)
                    .put("relay_key", station.relayKey)
                    .put("genre", station.genre)
                    .put("listeners", station.listeners)
                    .put("is_live", station.isLive)
                    .put("current_track", station.currentTrack ?: JSONObject.NULL)
                    .put("listen_url", station.listenUrl ?: JSONObject.NULL),
            )
        }
        prefs.edit().putString(KEY_CACHE, JSONObject().put("stations", array).toString()).apply()
    }

    companion object {
        const val LOCAL_STUDIO_ID = "freq-studio-local"
        private const val PREFS = "freq_catalog"
        private const val KEY_CACHE = "stations_json"
        private const val MIN_REFRESH_MS = 15_000L
    }
}
