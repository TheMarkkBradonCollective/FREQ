package com.tmbcworks.freq.listener

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ListenerShellRulesTest {
    @Test
    fun cohostAndHostParametersNeverReachTheBundledListener() {
        val cleaned = ListenerShellRules.cleanUrl(
            "https://appassets.androidplatform.net/freq-web/index.html?station=abc&cohost=secret&console=1&host=desk",
        )
        assertEquals("https://appassets.androidplatform.net/freq-web/index.html?station=abc", cleaned)
        assertEquals(
            "https://freq.example/?station=abc",
            ListenerShellRules.cleanUrl("https://freq.example/?station=abc&desk=1"),
        )
    }

    @Test
    fun deskPagesAndCohostLinksLeaveTheAppForTheBrowser() {
        assertTrue(ListenerShellRules.isHostToolUrl("https://freq.themarkkbrandoncollective.workers.dev/desk"))
        assertTrue(ListenerShellRules.isHostToolUrl("https://appassets.androidplatform.net/freq-web/desk"))
        assertTrue(ListenerShellRules.isHostToolUrl("https://freq.example/?station=abc&cohost=token"))
        assertTrue(ListenerShellRules.isHostToolUrl("https://freq.example/?console=1"))
        assertFalse(ListenerShellRules.isHostToolUrl("https://freq.example/?station=abc"))
        assertFalse(ListenerShellRules.isHostToolUrl("https://appassets.androidplatform.net/freq-web/index.html?station=abc"))
        assertFalse(ListenerShellRules.isHostToolUrl("http://192.168.1.10:8787/"))
    }
}
