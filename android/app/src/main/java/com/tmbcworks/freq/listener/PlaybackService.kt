package com.tmbcworks.freq.listener

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionError
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture

/**
 * FREQ playback owned by Android, not the WebView.
 *
 * Holding the player in a [MediaLibraryService] is what makes background audio,
 * lock-screen controls, Bluetooth/headset buttons, the media notification and
 * Android Auto browsing work: the WebView only renders the interface and sends
 * play/pause intents here.
 *
 * Browsing exposes the same station list the website and Studio publish
 * (`GET /api/stations`) plus the optional LAN Studio entry.
 */
@OptIn(UnstableApi::class)
class PlaybackService : MediaLibraryService() {

    private lateinit var player: ExoPlayer
    private lateinit var session: MediaLibrarySession
    private lateinit var catalog: StationCatalog

    override fun onCreate() {
        super.onCreate()
        catalog = StationCatalog(this)

        val audioAttributes = AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .build()

        val httpFactory = DefaultHttpDataSource.Factory()
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(15_000)
            .setReadTimeoutMs(30_000)

        player = ExoPlayer.Builder(this)
            .setMediaSourceFactory(
                DefaultMediaSourceFactory(httpFactory)
                    .setLoadErrorHandlingPolicy(DefaultLoadErrorHandlingPolicy(RETRY_COUNT)),
            )
            .setAudioAttributes(audioAttributes, /* handleAudioFocus = */ true)
            .setHandleAudioBecomingNoisy(true)
            .build()
        // Keep a live stream running with the screen off, on WiFi or mobile data.
        player.setWakeMode(C.WAKE_MODE_NETWORK)

        session = MediaLibrarySession.Builder(this, player, LibraryCallback()).build()

        val notificationProvider = DefaultMediaNotificationProvider.Builder(this)
            .setChannelId(NOTIFICATION_CHANNEL_ID)
            .setChannelName(R.string.notification_channel_name)
            .build()
        notificationProvider.setSmallIcon(R.drawable.ic_stat_freq)
        setMediaNotificationProvider(notificationProvider)

        catalog.refresh(force = true)
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession = session

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Swiping FREQ away while silent should not leave a service running.
        // A live stream keeps playing, which is what listeners expect.
        if (!player.playWhenReady) stopSelf()
    }

    override fun onDestroy() {
        player.release()
        session.release()
        super.onDestroy()
    }

    /** Remember the last station so a car head unit can resume after a reconnect. */
    fun rememberStation(stationId: String) {
        getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_LAST_STATION, stationId)
            .apply()
    }

    private fun lastStation(): StationCatalog.Station? {
        val id = getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_LAST_STATION, null)
            ?: return null
        return catalog.snapshot().firstOrNull { it.id == id && it.playable }
    }

    private inner class LibraryCallback : MediaLibrarySession.Callback {

        override fun onGetLibraryRoot(
            mediaSession: MediaLibrarySession,
            browser: MediaSession.ControllerInfo,
            params: MediaLibraryService.LibraryParams?,
        ): ListenableFuture<LibraryResult<MediaItem>> {
            catalog.refresh()
            return Futures.immediateFuture(LibraryResult.ofItem(rootItem(), params))
        }

        override fun onGetChildren(
            mediaSession: MediaLibrarySession,
            browser: MediaSession.ControllerInfo,
            parentId: String,
            page: Int,
            pageSize: Int,
            params: MediaLibraryService.LibraryParams?,
        ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
            val children = when (parentId) {
                ROOT_ID -> listOf(folderItem(LIVE_ID, getString(R.string.browse_live_stations)))
                LIVE_ID -> {
                    catalog.refresh()
                    catalog.snapshot().filter { it.playable }.map { it.toMediaItem() }
                }
                else -> emptyList()
            }
            return Futures.immediateFuture(
                LibraryResult.ofItemList(ImmutableList.copyOf(children), params),
            )
        }

        override fun onGetItem(
            mediaSession: MediaLibrarySession,
            browser: MediaSession.ControllerInfo,
            mediaId: String,
        ): ListenableFuture<LibraryResult<MediaItem>> {
            val match = catalog.snapshot().firstOrNull { it.mediaId() == mediaId }
                ?: return Futures.immediateFuture(LibraryResult.ofError(SessionError.ERROR_BAD_VALUE))
            return Futures.immediateFuture(LibraryResult.ofItem(match.toMediaItem(), null))
        }

        /** Android Auto can hand back a bare media id; resolve it to a playable URI. */
        override fun onAddMediaItems(
            mediaSession: MediaSession,
            controller: MediaSession.ControllerInfo,
            mediaItems: MutableList<MediaItem>,
        ): ListenableFuture<MutableList<MediaItem>> {
            val resolved = mediaItems.map { item ->
                val uri = item.localConfiguration?.uri
                if (uri != null && uri.toString().isNotEmpty()) {
                    item
                } else {
                    catalog.snapshot()
                        .firstOrNull { it.mediaId() == item.mediaId }
                        ?.toMediaItem()
                        ?: item
                }
            }
            return Futures.immediateFuture(resolved.toMutableList())
        }

        override fun onPlaybackResumption(
            mediaSession: MediaSession,
            controller: MediaSession.ControllerInfo,
        ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
            val previous = lastStation()
                ?: return Futures.immediateFuture(
                    MediaSession.MediaItemsWithStartPosition(
                        ImmutableList.of(),
                        C.INDEX_UNSET,
                        C.TIME_UNSET,
                    ),
                )
            return Futures.immediateFuture(
                MediaSession.MediaItemsWithStartPosition(
                    ImmutableList.of(previous.toMediaItem()),
                    C.INDEX_UNSET,
                    C.TIME_UNSET,
                ),
            )
        }

        private fun rootItem(): MediaItem = folderItem(ROOT_ID, getString(R.string.app_name))

        private fun folderItem(id: String, title: String): MediaItem =
            MediaItem.Builder()
                .setMediaId(id)
                .setMediaMetadata(
                    MediaMetadata.Builder()
                        .setTitle(title)
                        .setIsBrowsable(true)
                        .setIsPlayable(false)
                        .build(),
                )
                .build()
    }

    companion object {
        const val ROOT_ID = "freq_root"
        const val LIVE_ID = "freq_live"
        const val NOTIFICATION_CHANNEL_ID = "freq_playback"
        private const val RETRY_COUNT = 8
        private const val PREFS = "freq_playback"
        private const val KEY_LAST_STATION = "last_station_id"
    }
}

internal fun StationCatalog.Station.mediaId(): String = "freq-station:$id"

internal fun StationCatalog.Station.toMediaItem(): MediaItem {
    val metadata = MediaMetadata.Builder()
        .setTitle(name)
        .setArtist(currentTrack?.takeIf { it.isNotBlank() } ?: host.ifBlank { genre })
        .setIsBrowsable(false)
        .setIsPlayable(playable)
        .setExtras(Bundle().apply { putString("freq_host", relayKey.ifBlank { host }) })
    return MediaItem.Builder()
        .setMediaId(mediaId())
        .setUri(listenUrl)
        .setMediaMetadata(metadata.build())
        .build()
}
