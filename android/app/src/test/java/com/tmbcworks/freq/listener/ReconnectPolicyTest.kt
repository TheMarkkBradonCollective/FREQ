package com.tmbcworks.freq.listener

import androidx.media3.common.Player
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ReconnectPolicyTest {
    @Test
    fun backoffStartsQuickAndCapsAtFifteenSeconds() {
        assertEquals(1_000L, ReconnectPolicy.delayMs(0))
        assertEquals(1_000L, ReconnectPolicy.delayMs(1))
        assertEquals(2_000L, ReconnectPolicy.delayMs(2))
        assertEquals(4_000L, ReconnectPolicy.delayMs(3))
        assertEquals(8_000L, ReconnectPolicy.delayMs(4))
        assertEquals(15_000L, ReconnectPolicy.delayMs(5))
        assertEquals(15_000L, ReconnectPolicy.delayMs(30))
    }

    @Test
    fun droppedStreamStaysBufferingForTheSessionWhileListenerWantsTheShow() {
        // ExoPlayer reports IDLE after an error and ENDED when the connection closes.
        // The session must see BUFFERING so the foreground card stays alive.
        assertEquals(
            Player.STATE_BUFFERING,
            ReconnectPolicy.sessionPlaybackState(Player.STATE_IDLE, true, true, false),
        )
        assertEquals(
            Player.STATE_BUFFERING,
            ReconnectPolicy.sessionPlaybackState(Player.STATE_IDLE, true, true, true),
        )
        assertEquals(
            Player.STATE_BUFFERING,
            ReconnectPolicy.sessionPlaybackState(Player.STATE_ENDED, true, true, false),
        )
        assertEquals(
            Player.STATE_READY,
            ReconnectPolicy.sessionPlaybackState(Player.STATE_READY, true, true, false),
        )
        assertEquals(
            Player.STATE_IDLE,
            ReconnectPolicy.sessionPlaybackState(Player.STATE_IDLE, false, true, false),
        )
        assertEquals(
            Player.STATE_IDLE,
            ReconnectPolicy.sessionPlaybackState(Player.STATE_IDLE, true, false, true),
        )
    }

    @Test
    fun sessionReportsPlayIntentOnlyWhileTheListenerWantsSound() {
        assertTrue(ReconnectPolicy.sessionPlayWhenReady(false, true, true, true))
        assertTrue(ReconnectPolicy.sessionPlayWhenReady(true, true, true, false))
        assertFalse(ReconnectPolicy.sessionPlayWhenReady(true, false, true, false))
        assertFalse(ReconnectPolicy.sessionPlayWhenReady(false, false, true, false))
    }

    @Test
    fun pauseHeadphonesAndPermanentFocusLossClearPlayIntent() {
        assertTrue(ReconnectPolicy.clearsUserIntent(Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST))
        assertTrue(ReconnectPolicy.clearsUserIntent(Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS))
        assertTrue(ReconnectPolicy.clearsUserIntent(Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_BECOMING_NOISY))
        assertFalse(ReconnectPolicy.clearsUserIntent(Player.PLAY_WHEN_READY_CHANGE_REASON_REMOTE))
        assertFalse(ReconnectPolicy.clearsUserIntent(Player.PLAY_WHEN_READY_CHANGE_REASON_SUPPRESSED_TOO_LONG))
    }

    @Test
    fun onlyAutoReconnectsWithAStationAndListenerIntent() {
        assertTrue(ReconnectPolicy.shouldAutoReconnect(wantsPlayback = true, hasStation = true))
        assertFalse(ReconnectPolicy.shouldAutoReconnect(wantsPlayback = false, hasStation = true))
        assertFalse(ReconnectPolicy.shouldAutoReconnect(wantsPlayback = true, hasStation = false))
    }
}
