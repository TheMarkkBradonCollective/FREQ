package com.tmbcworks.freq.listener

/**
 * Pure catalog rules shared by StationCatalog and unit tests.
 * One station listed once by id and one channel listed once by handle.
 */
internal interface CatalogStationLike {
    val id: String
    val host: String
    val relayKey: String
    val isLive: Boolean
    val listeners: Int
    val listenUrl: String?
    val currentTrack: String?
    val genre: String
    val name: String
}

internal object StationCatalogRules {
    fun stationIdKey(station: CatalogStationLike): String = station.id.trim().lowercase()

    /** Channel handle key: relay key first (handle, handle_2, handle_3), then host. */
    fun channelKey(station: CatalogStationLike): String =
        (station.relayKey.trim().ifEmpty { station.host.trim() })
            .lowercase()
            .trimStart('@')
            .removePrefix("http://")
            .removePrefix("https://")
            .trimEnd('/')

    fun keys(station: CatalogStationLike): List<String> {
        val out = mutableListOf<String>()
        stationIdKey(station).takeIf { it.isNotEmpty() }?.let { out.add("id:$it") }
        channelKey(station).takeIf { it.isNotEmpty() }?.let { out.add("ch:$it") }
        return out
    }

    private fun score(station: CatalogStationLike): Int {
        val live = if (station.isLive) 1_000_000 else 0
        val listeners = station.listeners.coerceAtLeast(0).coerceAtMost(100_000)
        val hasStream = if (!station.listenUrl.isNullOrBlank()) 100 else 0
        val hasTrack = if (!station.currentTrack.isNullOrBlank()) 10 else 0
        return live + listeners + hasStream + hasTrack
    }

    /** First position is kept; when two rows clash, the live / busier row wins. */
    fun <T : CatalogStationLike> dedupe(stations: List<T>): List<T> {
        val out = mutableListOf<T>()
        val indexByKey = mutableMapOf<String, Int>()
        for (station in stations) {
            val keys = keys(station)
            if (keys.isEmpty()) continue
            var existing = -1
            for (key in keys) {
                val found = indexByKey[key]
                if (found != null) {
                    existing = found
                    break
                }
            }
            if (existing < 0) {
                val index = out.size
                out.add(station)
                keys.forEach { indexByKey[it] = index }
                continue
            }
            if (score(station) > score(out[existing])) {
                out[existing] = station
                keys(station).forEach { indexByKey[it] = existing }
            }
        }
        return out
    }
}
