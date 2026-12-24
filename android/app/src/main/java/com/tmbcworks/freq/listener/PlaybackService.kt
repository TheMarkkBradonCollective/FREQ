package com.tmbcworks.freq.listener

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import androidx.annotation.OptIn
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.common.PlaybackException
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionError
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import java.util.concurrent.Executors
import org.json.JSONObject

/**
 * FREQ playback owned by Android, not the WebView.
 *
 * A [MediaLibraryService] with a foreground media notification, media session
 * and ExoPlayer. The service keeps playing with the screen off, when another
 * app is open and through Doze for as long as the listener wants the show:
 *  - audio focus pause/resume and headphones-pulled pause come from ExoPlayer;
 *  - the session keeps reporting BUFFERING with playWhenReady while a dropped
 *    stream reconnects, so the notification and lock-screen controls stay alive;
 *  - the listener presence ping lives here too, so counts stay right when the
 *    activity is gone;
 *  - everything stops only on user pause, Stop, or swiping the notification.
 *
 * Browsing exposes the same station list the website and Studio publish
 * (`GET /api/stations`) plus the optional LAN Studio entry.
 */
@OptIn(UnstableApi::class)
class PlaybackService : MediaLibraryService() {

    private lateinit var player: ExoPlayer
    private lateinit var sessionPlayer: ReconnectPlayer
    private lateinit var session: MediaLibrarySession
    private lateinit var catalog: StationCatalog

    private val mainHandler = Handler(Looper.getMainLooper())
    /** True while the listener wants sound (play, buffering or reconnect). */
    private var wantsPlayback = false
    private var reconnecting = false
    private var reconnectAttempt = 0
    private var reconnectRunnable: Runnable? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null
    @Volatile private var networkAvailable = true
    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    // Listener presence: survives the activity leaving the foreground.
    private val presenceIo = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "freq-presence").apply { isDaemon = true }
    }
    private var presenceHost: String? = null
    private var presenceActive = false
    private val presenceTick = object : Runnable {
        override fun run() {
            if (!presenceActive) return
            sendPresence(presenceHost, leave = false)
            mainHandler.postDelayed(this, PRESENCE_PING_MS)
        }
    }

    private val playerListener = object : Player.Listener {
        override fun onPlaybackStateChanged(playbackState: Int) {
            when (playbackState) {
                Player.STATE_READY -> {
                    reconnectAttempt = 0
                    reconnecting = false
                    cancelReconnect()
                    if (wantsPlayback) acquirePlaybackLocks()
                }
                Player.STATE_ENDED -> {
                    if (ReconnectPolicy.shouldAutoReconnect(wantsPlayback, player.currentMediaItem != null)) {
                        scheduleReconnect()
                    }
                }
            }
            syncStatus()
            updatePresence()
        }

        override fun onIsPlayingChanged(isPlaying: Boolean) {
            if (isPlaying) {
                reconnectAttempt = 0
                reconnecting = false
                cancelReconnect()
            }
            syncStatus()
            updatePresence()
        }

        override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
            if (!playWhenReady && ReconnectPolicy.clearsUserIntent(reason)) {
                wantsPlayback = false
                reconnecting = false
                reconnectAttempt = 0
                cancelReconnect()
                releasePlaybackLocks()
                stopPresence()
            }
            syncStatus()
            updatePresence()
        }

        override fun onPlaybackSuppressionReasonChanged(playbackSuppressionReason: Int) {
            // A call or another app taking audio suppresses playback briefly;
            // ExoPlayer resumes when focus returns. If the player stayed paused
            // after a long suppression, resume the same station when audio is free.
            if (ReconnectPolicy.shouldResumeAfterSuppression(wantsPlayback, player.playWhenReady, playbackSuppressionReason)) {
                player.play()
            }
            syncStatus()
            updatePresence()
        }

        override fun onPlayerError(error: PlaybackException) {
            Log.i(TAG, "Stream error: ${error.errorCodeName}. Reconnecting=${wantsPlayback}")
            if (ReconnectPolicy.shouldAutoReconnect(wantsPlayback, player.currentMediaItem != null)) {
                scheduleReconnect()
            } else {
                syncStatus()
            }
        }

        override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
            val stationId = PlaybackCard.stationIdFromMediaId(mediaItem?.mediaId)
            if (::session.isInitialized) session.setSessionActivity(openStationPendingIntent(stationId))
            if (mediaItem != null) {
                reconnecting = false
                reconnectAttempt = 0
                cancelReconnect()
                if (wantsPlayback) acquirePlaybackLocks()
            } else {
                stopPresence()
            }
            syncStatus()
            updatePresence()
        }
    }

    /**
     * Player wrapper handed to MediaSession. Media3 reads the notification and
     * foreground state from here, so while a live stream reconnects the service
     * sees BUFFERING + playWhenReady and keeps the notification alive.
     */
    private inner class ReconnectPlayer(delegate: Player) : ForwardingPlayer(delegate) {
        override fun getPlaybackState(): Int = ReconnectPolicy.sessionPlaybackState(
            rawState = super.getPlaybackState(),
            wantsPlayback = wantsPlayback,
            hasStation = hasStation(),
            reconnecting = reconnecting,
        )

        override fun getPlayWhenReady(): Boolean = ReconnectPolicy.sessionPlayWhenReady(
            rawPlayWhenReady = super.getPlayWhenReady(),
            wantsPlayback = wantsPlayback,
            hasStation = hasStation(),
            reconnecting = reconnecting,
        )

        override fun play() {
            userPlay()
        }

        override fun pause() {
            userPause()
        }

        override fun stop() {
            stopFromUser()
        }

        override fun setPlayWhenReady(playWhenReady: Boolean) {
            if (playWhenReady) userPlay() else userPause()
        }
    }

    private fun hasStation(): Boolean = ::player.isInitialized && player.currentMediaItem != null

    override fun onCreate() {
        super.onCreate()
        catalog = StationCatalog(this)

        val audioAttributes = AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .build()

        val httpFactory = DefaultHttpDataSource.Factory()
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(10_000)
            .setReadTimeoutMs(15_000)
            .setUserAgent("FREQListener-Android")

        player = ExoPlayer.Builder(this)
            .setMediaSourceFactory(
                DefaultMediaSourceFactory(httpFactory)
                    .setLoadErrorHandlingPolicy(DefaultLoadErrorHandlingPolicy(RETRY_COUNT)),
            )
            .setAudioAttributes(audioAttributes, /* handleAudioFocus = */ true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build()
        player.addListener(playerListener)

        sessionPlayer = ReconnectPlayer(player)
        session = MediaLibrarySession.Builder(this, sessionPlayer, LibraryCallback())
            .setSessionActivity(openStationPendingIntent(null))
            .build()

        setMediaNotificationProvider(FreqNotificationProvider(applicationContext))
        startNetworkWatch()
        catalog.refresh(force = true)
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession = session

    // ------------------------------------------------------------- user actions

    private fun userPlay() {
        val hasItem = hasStation()
        wantsPlayback = true
        acquirePlaybackLocks()
        if (hasItem) {
            cancelReconnect()
            if (player.playbackState == Player.STATE_ENDED) player.seekToDefaultPosition()
            if (player.playbackState == Player.STATE_IDLE) {
                reconnecting = true
                player.prepare()
            }
        }
        player.play()
        syncStatus()
        updatePresence()
    }

    private fun userPause() {
        wantsPlayback = false
        reconnecting = false
        reconnectAttempt = 0
        cancelReconnect()
        releasePlaybackLocks()
        stopPresence()
        player.pause()
        syncStatus()
    }

    private fun stopFromUser() {
        wantsPlayback = false
        reconnecting = false
        reconnectAttempt = 0
        cancelReconnect()
        releasePlaybackLocks()
        stopPresence()
        player.stop()
        player.clearMediaItems()
        NotificationManagerCompat.from(this).cancel(FreqNotificationProvider.NOTIFICATION_ID)
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        syncStatus()
        stopSelf()
    }

    // ----------------------------------------------------------- network watch

    private fun startNetworkWatch() {
        try {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
            networkAvailable = networkOnlineNow(cm)
            val callback = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    mainHandler.post { onNetworkChanged(true) }
                }

                override fun onLost(network: Network) {
                    val cmNow = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                    mainHandler.post { onNetworkChanged(cmNow?.let { networkOnlineNow(it) } ?: false) }
                }

                override fun onCapabilitiesChanged(network: Network, networkCapabilities: NetworkCapabilities) {
                    val ok = networkCapabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    mainHandler.post { onNetworkChanged(ok) }
                }
            }
            networkCallback = callback
            cm.registerDefaultNetworkCallback(callback)
        } catch (t: Throwable) {
            Log.w(TAG, "Network watch could not start", t)
        }
    }

    private fun stopNetworkWatch() {
        try {
            networkCallback?.let { callback ->
                val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                cm?.unregisterNetworkCallback(callback)
            }
        } catch (_: Throwable) {
            // Already unregistered.
        }
        networkCallback = null
    }

    private fun networkOnlineNow(cm: ConnectivityManager): Boolean =
        try {
            val caps = cm.getNetworkCapabilities(cm.activeNetwork)
            caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
        } catch (_: Throwable) {
            true
        }

    /** WiFi to 5G, signal loss and signal return: keep the same station, retry at once when back. */
    private fun onNetworkChanged(online: Boolean) {
        if (online == networkAvailable) {
            syncStatus()
            return
        }
        networkAvailable = online
        if (!online) {
            if (wantsPlayback && hasStation()) {
                reconnecting = true
                cancelReconnect()
                Log.i(TAG, "Network lost. Waiting for it to return before reconnecting.")
            }
            syncStatus()
            updatePresence()
            return
        }
        Log.i(TAG, "Network is back. Reconnecting now.")
        if (ReconnectPolicy.shouldReconnectOnNetworkReturn(wantsPlayback, hasStation(), online)) {
            reconnectAttempt = 0
            reconnecting = false
            reconnectRunnable?.let { mainHandler.removeCallbacks(it) }
            reconnectRunnable = null
            acquirePlaybackLocks()
            try {
                if (player.playbackState == Player.STATE_ENDED) player.seekToDefaultPosition()
                if (player.playbackState == Player.STATE_IDLE || player.playbackState == Player.STATE_ENDED) player.prepare()
                player.play()
            } catch (t: Throwable) {
                Log.w(TAG, "Immediate reconnect failed", t)
                scheduleReconnect()
            }
        }
        syncStatus()
        updatePresence()
    }

    private fun syncStatus() {
        PlaybackStatus.reconnecting = wantsPlayback && hasStation() && reconnecting
        PlaybackStatus.offline = wantsPlayback && hasStation() && !networkAvailable
    }

    // ---------------------------------------------------------------- reconnect

    private fun scheduleReconnect() {
        if (!ReconnectPolicy.shouldAutoReconnect(wantsPlayback, hasStation())) return
        reconnecting = true
        cancelReconnect()
        reconnectAttempt += 1
        val delayMs = ReconnectPolicy.delayMs(reconnectAttempt)
        Log.i(TAG, "Stream dropped. Reconnect attempt $reconnectAttempt in ${delayMs}ms")
        val runnable = Runnable { attemptReconnect() }
        reconnectRunnable = runnable
        mainHandler.postDelayed(runnable, delayMs)
        syncStatus()
    }

    private fun cancelReconnect() {
        reconnectRunnable?.let { mainHandler.removeCallbacks(it) }
        reconnectRunnable = null
    }

    private fun attemptReconnect() {
        reconnectRunnable = null
        if (!ReconnectPolicy.shouldAutoReconnect(wantsPlayback, hasStation())) {
            reconnecting = false
            return
        }
        val item = player.currentMediaItem ?: run {
            reconnecting = false
            return
        }
        if (!networkAvailable) {
            // Wait for the network callback; keep the notification in the offline look.
            Log.i(TAG, "Reconnect waiting for network for ${item.mediaId}")
            reconnecting = true
            syncStatus()
            scheduleReconnect()
            updatePresence()
            return
        }
        Log.i(TAG, "Reconnecting to ${item.mediaId}")
        reconnecting = true
        acquirePlaybackLocks()
        try {
            if (player.playbackState == Player.STATE_ENDED) player.seekToDefaultPosition()
            player.prepare()
            player.play()
        } catch (t: Throwable) {
            Log.w(TAG, "Reconnect attempt failed", t)
            scheduleReconnect()
        }
        syncStatus()
        updatePresence()
    }

    // ------------------------------------------------------------ wake / Wi-Fi

    private fun acquirePlaybackLocks() {
        try {
            if (wakeLock == null) {
                val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
                wakeLock = pm?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Freq:Playback")?.apply {
                    setReferenceCounted(false)
                }
            }
            if (wakeLock?.isHeld != true) wakeLock?.acquire()
        } catch (t: Throwable) {
            Log.w(TAG, "Could not acquire wake lock", t)
        }
        try {
            if (wifiLock == null) {
                val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
                wifiLock = wm?.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "Freq:PlaybackWifi")?.apply {
                    setReferenceCounted(false)
                }
            }
            if (wifiLock?.isHeld != true) wifiLock?.acquire()
        } catch (t: Throwable) {
            Log.w(TAG, "Could not acquire Wi-Fi lock", t)
        }
    }

    private fun releasePlaybackLocks() {
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (_: Throwable) {
            // Already released.
        }
        try {
            if (wifiLock?.isHeld == true) wifiLock?.release()
        } catch (_: Throwable) {
            // Already released.
        }
    }

    // --------------------------------------------------------------- presence

    private fun currentPresenceHost(): String =
        player.currentMediaItem?.mediaMetadata?.extras?.getString(PlaybackCard.EXTRA_HOST)
            ?.trim()?.lowercase().orEmpty()

    private fun shouldCountListener(): Boolean {
        if (!wantsPlayback || player.currentMediaItem == null) return false
        if (!player.isPlaying && !reconnecting) return false
        return player.playbackSuppressionReason == Player.PLAYBACK_SUPPRESSION_REASON_NONE
    }

    private fun updatePresence() {
        val host = currentPresenceHost()
        val shouldPing = host.isNotEmpty() && shouldCountListener()
        if (shouldPing) {
            if (presenceActive && presenceHost == host) return
            if (presenceActive) sendPresence(presenceHost, leave = true)
            presenceHost = host
            presenceActive = true
            mainHandler.removeCallbacks(presenceTick)
            presenceTick.run()
        } else if (presenceActive) {
            stopPresence()
        }
    }

    private fun stopPresence() {
        if (!presenceActive && presenceHost == null) return
        presenceActive = false
        mainHandler.removeCallbacks(presenceTick)
        sendPresence(presenceHost, leave = true)
    }

    private fun listenerId(): String {
        val prefs = getSharedPreferences("freq_presence", Context.MODE_PRIVATE)
        var id = prefs.getString("listener_id", null)
        if (id.isNullOrBlank()) {
            id = "android_" + UUID.randomUUID().toString()
            prefs.edit().putString("listener_id", id).apply()
        }
        return id
    }

    /** Public presence ping, same endpoint the website player uses. */
    private fun sendPresence(host: String?, leave: Boolean) {
        val station = host?.trim()?.lowercase().orEmpty()
        val base = BuildConfig.FREQ_API_BASE.trimEnd('/')
        if (station.isEmpty() || base.isEmpty()) return
        val id = listenerId()
        presenceIo.execute {
            var connection: HttpURLConnection? = null
            try {
                connection = (URL("$base/api/relay/presence?station=" + Uri.encode(station)).openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    doOutput = true
                    connectTimeout = 8_000
                    readTimeout = 8_000
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("User-Agent", "FREQListener-Android")
                }
                val body = JSONObject().put("id", id).put("leave", leave).toString()
                connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                connection.responseCode
            } catch (_: Exception) {
                // Presence is best effort; playback must never be affected.
            } finally {
                connection?.disconnect()
            }
        }
    }

    // ------------------------------------------------------------- navigation

    private fun openStationPendingIntent(stationId: String?): PendingIntent {
        val intent = Intent(this, MainActivity::class.java).apply {
            action = ListenerDeepLink.ACTION_OPEN_STATION
            putExtra(ListenerDeepLink.EXTRA_STATION_ID, stationId.orEmpty())
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        return PendingIntent.getActivity(
            this,
            REQ_OPEN_STATION,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Swiping FREQ from recents does not stop a live show. If the listener
        // already paused, close cleanly.
        if (!wantsPlayback) {
            stopFromUser()
        }
    }

    override fun onDestroy() {
        cancelReconnect()
        stopNetworkWatch()
        stopPresence()
        presenceIo.shutdown()
        releasePlaybackLocks()
        wantsPlayback = false
        reconnecting = false
        PlaybackStatus.reset()
        session.release()
        player.release()
        super.onDestroy()
    }

    // ------------------------------------------------------------ Android Auto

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
                    catalog.snapshot().filter { it.playable }.map { it.toMediaItem(this@PlaybackService) }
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
            return Futures.immediateFuture(LibraryResult.ofItem(match.toMediaItem(this@PlaybackService), null))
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
                        ?.toMediaItem(this@PlaybackService)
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
                    ImmutableList.of(previous.toMediaItem(this@PlaybackService)),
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
        private const val TAG = "FreqPlayback"
        // Let our own backoff (1, 2, 4, 8, 15s) own reconnects after one quick load retry.
        private const val RETRY_COUNT = 1
        private const val PREFS = "freq_playback"
        private const val KEY_LAST_STATION = "last_station_id"
        private const val PRESENCE_PING_MS = 5_000L
        private const val REQ_OPEN_STATION = 2001
    }
}

internal fun StationCatalog.Station.mediaId(): String = PlaybackCard.mediaId(id)

/** Card metadata + FREQ icon for Android Auto / Bluetooth browsing. */
internal fun StationCatalog.Station.toMediaItem(context: Context): MediaItem =
    PlaybackCard.fromFields(
        id = id,
        stationName = name,
        trackTitle = currentTrack.orEmpty(),
        host = host,
        stationHost = relayKey.ifBlank { host },
        streamUrl = listenUrl.orEmpty(),
    ).toMediaItem(context)
