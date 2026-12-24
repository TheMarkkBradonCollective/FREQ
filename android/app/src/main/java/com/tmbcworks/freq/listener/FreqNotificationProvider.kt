package com.tmbcworks.freq.listener

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.os.Bundle
import androidx.annotation.OptIn
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.core.graphics.drawable.IconCompat
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.common.util.Util
import androidx.media3.session.CommandButton
import androidx.media3.session.MediaNotification
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaStyleNotificationHelper
import com.google.common.collect.ImmutableList

/**
 * FREQ media card: FREQ app icon, current track as title, station name as
 * artist, faded-green accent, and play/pause + stop buttons. Swiping the card
 * away sends Stop. The service keeps this card posted while the stream
 * reconnects.
 */
@OptIn(UnstableApi::class)
internal class FreqNotificationProvider(
    private val appContext: Context,
) : MediaNotification.Provider {

    private val artwork: Bitmap? by lazy {
        try {
            appContext.resources.openRawResource(R.raw.freq_cover).use { BitmapFactory.decodeStream(it) }
        } catch (_: Exception) {
            null
        }
    }

    override fun createNotification(
        mediaSession: MediaSession,
        customLayout: ImmutableList<CommandButton>,
        actionFactory: MediaNotification.ActionFactory,
        onNotificationChangedCallback: MediaNotification.Provider.Callback,
    ): MediaNotification {
        ensureChannel()
        val player = mediaSession.player
        val metadata = player.mediaMetadata
        val showPause = !Util.shouldShowPlayButton(player, mediaSession.showPlayButtonIfPlaybackIsSuppressed)
        val builder = NotificationCompat.Builder(appContext, CHANNEL_ID)
        val style = MediaStyleNotificationHelper.MediaStyle(mediaSession)
        val compact = mutableListOf<Int>()

        if (player.isCommandAvailable(Player.COMMAND_PLAY_PAUSE)) {
            compact.add(compact.size)
            builder.addAction(
                actionFactory.createMediaAction(
                    mediaSession,
                    IconCompat.createWithResource(appContext, if (showPause) R.drawable.ic_pause_freq else R.drawable.ic_play_freq),
                    appContext.getString(if (showPause) R.string.pause_playback else R.string.play_playback),
                    Player.COMMAND_PLAY_PAUSE,
                ),
            )
        }
        if (player.isCommandAvailable(Player.COMMAND_STOP)) {
            compact.add(compact.size)
            builder.addAction(
                actionFactory.createMediaAction(
                    mediaSession,
                    IconCompat.createWithResource(appContext, R.drawable.ic_stop_freq),
                    appContext.getString(R.string.stop_playback),
                    Player.COMMAND_STOP,
                ),
            )
            style.setCancelButtonIntent(
                actionFactory.createMediaActionPendingIntent(mediaSession, Player.COMMAND_STOP.toLong()),
            )
        }
        if (compact.isNotEmpty()) style.setShowActionsInCompactView(*compact.toIntArray())

        val title = metadata.title?.toString()?.takeIf { it.isNotBlank() }
            ?: appContext.getString(R.string.app_name)
        val stationLine = metadata.artist?.toString()?.takeIf { it.isNotBlank() }
            ?: appContext.getString(R.string.notification_live_label)
        val showTitle = metadata.extras?.getString(PlaybackCard.EXTRA_SHOW_TITLE)?.trim().orEmpty()
        val text = if (showTitle.isNotEmpty()) "$stationLine · On air: $showTitle" else stationLine
        val status = when {
            player.isPlaying -> ""
            PlaybackStatus.offline -> appContext.getString(R.string.notification_offline)
            PlaybackStatus.reconnecting -> appContext.getString(R.string.notification_reconnecting)
            player.playbackState == Player.STATE_BUFFERING && player.playWhenReady -> appContext.getString(R.string.notification_connecting)
            else -> ""
        }

        builder
            .setStyle(style)
            .setContentTitle(title)
            .setContentText(text)
            .setSubText(status.takeIf { it.isNotBlank() })
            .setContentIntent(mediaSession.sessionActivity)
            .setDeleteIntent(
                actionFactory.createMediaActionPendingIntent(mediaSession, Player.COMMAND_STOP.toLong()),
            )
            .setSmallIcon(R.drawable.ic_stat_freq)
            .setColor(ContextCompat.getColor(appContext, R.color.freq_faded_green))
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setUsesChronometer(false)
            .setOngoing(false)
            .setGroup(GROUP_KEY)
            .setCategory(NotificationCompat.CATEGORY_TRANSPORT)

        artwork?.let { builder.setLargeIcon(it) }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
        }
        return MediaNotification(NOTIFICATION_ID, builder.build())
    }

    override fun handleCustomCommand(session: MediaSession, action: String, extras: Bundle): Boolean = false

    private fun ensureChannel() {
        val manager = appContext.getSystemService(NotificationManager::class.java) ?: return
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return
        val channel = NotificationChannel(
            CHANNEL_ID,
            appContext.getString(R.string.notification_channel_name),
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = appContext.getString(R.string.notification_channel_description)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            setShowBadge(false)
        }
        manager.createNotificationChannel(channel)
    }

    companion object {
        const val CHANNEL_ID = "freq_playback"
        const val NOTIFICATION_ID = 1001
        private const val GROUP_KEY = "freq_playback_group"
    }
}
