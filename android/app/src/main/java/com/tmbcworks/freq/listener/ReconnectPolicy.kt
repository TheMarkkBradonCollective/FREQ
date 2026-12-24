package com.tmbcworks.freq.listener

import androidx.media3.common.Player

/**
 * Pure reconnect and session-state rules. Kept separate from Android services so
 * unit tests can verify the backoff, the plain connection state and the state the
 * notification sees while a stream reconnects.
 */
internal object ReconnectPolicy {
    const val BASE_DELAY_MS = 1_000L
    const val MAX_DELAY_MS = 15_000L

    enum class ConnectionState { IDLE, CONNECTING, LIVE, RECONNECTING, OFFLINE, ERROR }

    /** Plain player state words the listener sees: Connecting, Live, Reconnecting, Offline. */
    fun connectionLabel(state: ConnectionState): String = when (state) {
        ConnectionState.IDLE -> "Stopped"
        ConnectionState.CONNECTING -> "Connecting"
        ConnectionState.LIVE -> "Live"
        ConnectionState.RECONNECTING -> "Reconnecting"
        ConnectionState.OFFLINE -> "Offline"
        ConnectionState.ERROR -> "Can’t play"
    }

    fun connectionState(
        playing: Boolean,
        buffering: Boolean,
        reconnecting: Boolean,
        offline: Boolean,
        hasError: Boolean,
    ): ConnectionState = when {
        playing -> ConnectionState.LIVE
        offline -> ConnectionState.OFFLINE
        reconnecting -> ConnectionState.RECONNECTING
        buffering -> ConnectionState.CONNECTING
        hasError -> ConnectionState.ERROR
        else -> ConnectionState.IDLE
    }

    /** Delay before reconnect attempt [attempt] (1-based): 1s, 2s, 4s, 8s, then 15s. */
    fun delayMs(attempt: Int): Long {
        if (attempt <= 1) return BASE_DELAY_MS
        var delay = BASE_DELAY_MS
        repeat((attempt - 1).coerceAtMost(8)) {
            delay = (delay * 2).coerceAtMost(MAX_DELAY_MS)
        }
        return delay
    }

    fun shouldAutoReconnect(wantsPlayback: Boolean, hasStation: Boolean): Boolean =
        wantsPlayback && hasStation

    /** On WiFi to 5G or signal return, reconnect at once instead of waiting out the backoff. */
    fun shouldReconnectOnNetworkReturn(wantsPlayback: Boolean, hasStation: Boolean, networkAvailable: Boolean): Boolean =
        wantsPlayback && hasStation && networkAvailable

    /** After a call or another app releases audio, resume if the listener still wants the show. */
    fun shouldResumeAfterSuppression(
        wantsPlayback: Boolean,
        playWhenReady: Boolean,
        suppressionReason: Int,
    ): Boolean = wantsPlayback &&
        !playWhenReady &&
        suppressionReason == Player.PLAYBACK_SUPPRESSION_REASON_NONE

    /**
     * Playback state reported to the media session and notification.
     *
     * ExoPlayer moves to IDLE after a stream error and to ENDED when a live
     * connection closes. While the listener still wants the show, report
     * BUFFERING so the foreground notification and controls stay alive until the
     * next reconnect attempt succeeds.
     */
    fun sessionPlaybackState(
        rawState: Int,
        wantsPlayback: Boolean,
        hasStation: Boolean,
        reconnecting: Boolean,
    ): Int {
        if (!hasStation) return rawState
        if (!wantsPlayback) return rawState
        if (reconnecting) return Player.STATE_BUFFERING
        if (rawState == Player.STATE_IDLE || rawState == Player.STATE_ENDED) return Player.STATE_BUFFERING
        return rawState
    }

    /**
     * Play intent reported to the media session. While the listener wants the
     * show and a station is loaded, keep playWhenReady true so Media3 keeps the
     * service in the foreground during reconnect and buffering.
     */
    fun sessionPlayWhenReady(
        rawPlayWhenReady: Boolean,
        wantsPlayback: Boolean,
        hasStation: Boolean,
        reconnecting: Boolean,
    ): Boolean {
        if (hasStation) return wantsPlayback
        return rawPlayWhenReady
    }

    /**
     * What a playWhenReady=false event means for user intent.
     * Audio focus loss (permanent), headphones pulled and an explicit pause stop
     * the "wants to play" state. Transient focus loss does not change playWhenReady.
     */
    fun clearsUserIntent(reason: Int): Boolean = when (reason) {
        Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST,
        Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS,
        Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_BECOMING_NOISY,
        -> true
        else -> false
    }
}

/**
 * Process-wide view of the playback connection, read by MainActivity when it
 * builds the JSON state for the web UI. Same process as PlaybackService.
 */
internal object PlaybackStatus {
    @Volatile var reconnecting: Boolean = false
    @Volatile var offline: Boolean = false

    fun reset() {
        reconnecting = false
        offline = false
    }
}
