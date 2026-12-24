package com.tmbcworks.freq.listener

import java.net.URI
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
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

    @Test
    fun chromebookDeskLinkOpensInTheExternalBrowserAsAbsoluteHttps() {
        // A /desk click inside the APK can resolve to the reserved appassets host. It must go to the real Studio page.
        val fromBundle = ListenerShellRules.externalBrowserUrl("https://appassets.androidplatform.net/desk")
        assertEquals("https://freq.themarkkbrandoncollective.workers.dev/desk", fromBundle)
        assertEquals(BundledWeb.CHROMEBOOK_DESK_URL, fromBundle)
        assertTrue(ListenerShellRules.isHostToolUrl("https://appassets.androidplatform.net/desk"))
        assertNull("desk never stays in the WebView", ListenerShellRules.bundledTarget("https://appassets.androidplatform.net/desk"))

        val fromHostingLink = ListenerShellRules.externalBrowserUrl(BundledWeb.CHROMEBOOK_DESK_URL)
        assertEquals("https://freq.themarkkbrandoncollective.workers.dev/desk", fromHostingLink)
        assertEquals(
            "https://freq.themarkkbrandoncollective.workers.dev/desk",
            ListenerShellRules.externalBrowserUrl("/desk"),
        )
        assertTrue(ListenerShellRules.isAbsoluteHttps(fromBundle!!))
        assertTrue(ListenerShellRules.isAbsoluteHttps(fromHostingLink!!))
    }

    @Test
    fun externalHostsOpenAsAbsoluteHttpsAndHttpIsUpgraded() {
        val github = ListenerShellRules.externalBrowserUrl(
            "https://github.com/TheMarkkBradonCollective/FREQ/releases/download/v1.4.21/FREQ-Studio-1.4.21-Setup.exe",
        )
        assertEquals(
            "https://github.com/TheMarkkBradonCollective/FREQ/releases/download/v1.4.21/FREQ-Studio-1.4.21-Setup.exe",
            github,
        )
        assertTrue(ListenerShellRules.isAbsoluteHttps(github!!))
        val upgraded = ListenerShellRules.externalBrowserUrl("http://freq.themarkkbrandoncollective.workers.dev/desk")
        assertEquals("https://freq.themarkkbrandoncollective.workers.dev/desk", upgraded)
        assertNull(ListenerShellRules.externalBrowserUrl("mailto:listen@freq.example"))
        assertFalse(ListenerShellRules.isAbsoluteHttps("/desk"))
        assertFalse(ListenerShellRules.isAbsoluteHttps("http://github.com"))
    }

    @Test
    fun internalNavigationStaysInsideTheServedBundle() {
        val entry = BundledWeb.ENTRY_URL
        assertEquals(entry, ListenerShellRules.bundledTarget("https://appassets.androidplatform.net/"))
        assertEquals(entry, ListenerShellRules.bundledTarget("https://appassets.androidplatform.net/index.html"))
        assertEquals(entry, ListenerShellRules.bundledTarget("https://appassets.androidplatform.net/freq-web"))
        assertEquals(
            "$entry?station=abc",
            ListenerShellRules.bundledTarget("https://appassets.androidplatform.net/?station=abc"),
        )
        assertEquals(entry, ListenerShellRules.bundledTarget("https://appassets.androidplatform.net/unexpected/path"))
        val station = "https://appassets.androidplatform.net/freq-web/station/abc"
        assertEquals(station, ListenerShellRules.bundledTarget(station))
        assertNull(ListenerShellRules.bundledTarget("https://github.com/TheMarkkBradonCollective/FREQ"))

        // Every internal target is an absolute https bundle path that BundledWeb can serve.
        for (raw in listOf(
            "https://appassets.androidplatform.net/",
            "https://appassets.androidplatform.net/index.html",
            "https://appassets.androidplatform.net/freq-web/station/abc",
            entry,
        )) {
            val target = ListenerShellRules.bundledTarget(raw)
            assertNotNull(target)
            assertTrue("internal target must be absolute https: $target", ListenerShellRules.isAbsoluteHttps(target!!))
            val uri = URI(target)
            assertEquals(BundledWeb.HOST, uri.host)
            assertNotNull("served path missing for $target", BundledWeb.assetPath(uri.path))
        }
    }

    @Test
    fun hostingDownloadsAreAbsoluteHttpsExternalUrls() {
        val approved = HostingRules.uiFor(HostingStatus.APPROVED)
        assertEquals(2, approved.downloads.size)
        for (download in approved.downloads) {
            assertTrue("${download.label} must be absolute https", ListenerShellRules.isAbsoluteHttps(download.url))
            assertFalse("${download.label} is a browser link, not a bundled path", ListenerShellRules.isBundledHostUrl(download.url))
            assertEquals(download.url, ListenerShellRules.externalBrowserUrl(download.url))
        }
        assertTrue(approved.downloads[0].url.endsWith("FREQ-Studio-1.4.21-Setup.exe"))
    }
}
