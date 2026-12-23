package com.tmbcworks.freq.listener

import java.net.URLEncoder

/** Links from the media notification back to the station page. */
internal object ListenerDeepLink {
    const val ACTION_OPEN_STATION = "com.tmbcworks.freq.listener.action.OPEN_STATION"
    const val EXTRA_STATION_ID = "freq_station_id"

    /**
     * Add or replace the `station` query parameter on a listener URL.
     * Keeps fragments and other query parameters intact.
     */
    fun urlWithStation(baseUrl: String, stationId: String?): String {
        val base = baseUrl.trim()
        val id = stationId?.trim().orEmpty()
        if (id.isEmpty()) return base
        val hash = base.indexOf('#')
        val beforeFragment = if (hash >= 0) base.substring(0, hash) else base
        val fragment = if (hash >= 0) base.substring(hash) else ""
        val encoded = encode(id)
        val parts = beforeFragment.split("?", limit = 2)
        val kept = parts.getOrNull(1)
            ?.split("&")
            ?.filter { it.isNotEmpty() && !it.startsWith("station=") }
            .orEmpty()
        val query = (kept + "station=$encoded").joinToString("&")
        return "${parts[0]}?$query$fragment"
    }

    private fun encode(value: String): String =
        URLEncoder.encode(value, Charsets.UTF_8.name()).replace("+", "%20")
}
