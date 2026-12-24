package com.tmbcworks.freq.listener

import android.content.Context
import android.os.Bundle
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import org.json.JSONObject

/**
 * Text and artwork for the lock-screen / notification card.
 *
 * Station name is the artist, the current track is the title, and the album line
 * is the FREQ tagline. Mirrors shared/mediaCard.ts on the website.
 */
internal data class PlaybackCard(
    val stationId: String,
    val stationName: String,
    val trackTitle: String,
    val showTitle: String,
    val host: String,
    val stationHost: String,
    val streamUrl: String,
) {
    val artist: String get() = stationName.ifBlank { "FREQ" }
    val title: String get() = trackTitle.ifBlank { showTitle.ifBlank { MEDIA_FALLBACK_TITLE } }
    val album: String get() = MEDIA_ALBUM

    fun toMediaItem(context: Context, overrideUri: String? = null): MediaItem {
        val uri = overrideUri?.takeIf { it.isNotBlank() } ?: streamUrl
        val metadata = MediaMetadata.Builder()
            .setTitle(title)
            .setArtist(artist)
            .setAlbumTitle(album)
            .setSubtitle(showTitle.takeIf { it.isNotBlank() }?.let { "On air: $it" })
            .setArtworkData(PlaybackArtwork.bytes(context), MediaMetadata.PICTURE_TYPE_FRONT_COVER)
            .setIsBrowsable(false)
            .setIsPlayable(true)
            .setExtras(
                Bundle().apply {
                    putString(EXTRA_HOST, stationHost)
                    putString(EXTRA_STATION_ID, stationId)
                    putString(EXTRA_SHOW_TITLE, showTitle)
                },
            )
            .build()
        return MediaItem.Builder()
            .setMediaId(mediaId(stationId))
            .setUri(uri)
            .setMediaMetadata(metadata)
            .build()
    }

    companion object {
        const val MEDIA_ALBUM = "Radio, Live. Own the Air"
        const val MEDIA_FALLBACK_TITLE = "Live on FREQ"
        const val EXTRA_HOST = "freq_host"
        const val EXTRA_STATION_ID = "freq_station_id"
        const val EXTRA_SHOW_TITLE = "freq_show_title"
        private const val MEDIA_ID_PREFIX = "freq-station:"

        private val whitespace = Regex("\\s+")

        private fun clean(value: String?): String = value.orEmpty().replace(whitespace, " ").trim()

        fun fromFields(
            id: String,
            stationName: String,
            trackTitle: String = "",
            showTitle: String = "",
            host: String = "",
            stationHost: String = "",
            streamUrl: String = "",
        ): PlaybackCard = PlaybackCard(
            stationId = id.trim(),
            stationName = clean(stationName),
            trackTitle = clean(trackTitle),
            showTitle = clean(showTitle),
            host = clean(host),
            stationHost = clean(stationHost).lowercase(),
            streamUrl = streamUrl.trim(),
        )

        /** Reads the web bridge payload. Also accepts the older `name`/`host` keys. */
        fun fromPayload(json: JSONObject): PlaybackCard {
            val station = json.optString("stationName").ifBlank { json.optString("name") }
            val newPayload = json.has("stationName")
            // Older APK bundles sent the track in `host`; the 1.4.9 bridge sends
            // separate stationName, trackTitle and showTitle fields.
            val track = if (newPayload) json.optString("trackTitle") else json.optString("host")
            val hostName = if (newPayload) json.optString("host") else ""
            return fromFields(
                id = json.optString("id"),
                stationName = station,
                trackTitle = track,
                showTitle = if (newPayload) json.optString("showTitle") else "",
                host = hostName,
                stationHost = json.optString("stationHost"),
                streamUrl = json.optString("url"),
            )
        }

        fun mediaId(stationId: String): String = "$MEDIA_ID_PREFIX$stationId"

        fun stationIdFromMediaId(mediaId: String?): String? {
            val value = mediaId ?: return null
            if (!value.startsWith(MEDIA_ID_PREFIX)) return null
            return value.removePrefix(MEDIA_ID_PREFIX).takeIf { it.isNotBlank() }
        }
    }
}

/** The FREQ app icon as PNG bytes, loaded once from res/raw/freq_cover.png. */
internal object PlaybackArtwork {
    @Volatile private var cached: ByteArray? = null

    fun bytes(context: Context): ByteArray {
        cached?.let { return it }
        val data = context.applicationContext.resources.openRawResource(R.raw.freq_cover).use { it.readBytes() }
        cached = data
        return data
    }
}
