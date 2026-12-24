package com.tmbcworks.freq.listener

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class HostingRulesTest {
    @Test
    fun statusMappingCoversServerValuesAndUnknownData() {
        assertEquals(HostingStatus.NOT_REQUESTED, HostingRules.statusFromWire(null))
        assertEquals(HostingStatus.NOT_REQUESTED, HostingRules.statusFromWire(""))
        assertEquals(HostingStatus.NOT_REQUESTED, HostingRules.statusFromWire("not_requested"))
        assertEquals(HostingStatus.PENDING, HostingRules.statusFromWire("pending"))
        assertEquals(HostingStatus.PENDING, HostingRules.statusFromWire(" WAITING "))
        assertEquals(HostingStatus.APPROVED, HostingRules.statusFromWire("approved"))
        assertEquals(HostingStatus.DECLINED, HostingRules.statusFromWire("declined"))
        assertEquals(HostingStatus.NOT_REQUESTED, HostingRules.statusFromWire("something-else"))

        assertEquals("Not requested", HostingStatus.NOT_REQUESTED.label)
        assertEquals("Waiting", HostingStatus.PENDING.label)
        assertEquals("Approved", HostingStatus.APPROVED.label)
        assertEquals("Declined", HostingStatus.DECLINED.label)
    }

    @Test
    fun onlyApprovedShowsTheTwoStudioDownloads() {
        for (status in HostingStatus.values()) {
            val ui = HostingRules.uiFor(status)
            assertEquals(HostingRules.EXPLAIN, ui.line)
            assertEquals(status.label, ui.statusLabel)
            assertFalse("listener app never starts a show", ui.canStartShow)
            if (status == HostingStatus.APPROVED) {
                assertEquals(
                    listOf("Download FREQ Studio for Windows", "Get FREQ Studio for Chromebook"),
                    ui.downloads.map { it.label },
                )
                assertEquals(HostingRules.WINDOWS_URL, ui.downloads[0].url)
                assertEquals(HostingRules.CHROMEBOOK_URL, ui.downloads[1].url)
                assertTrue(ui.downloads[0].url.endsWith("FREQ-Studio-1.4.20-Setup.exe"))
                assertEquals("https://freq.themarkkbrandoncollective.workers.dev/desk", ui.downloads[1].url)
            } else {
                assertTrue("${status.wire} must not show downloads", ui.downloads.isEmpty())
            }
        }
    }

    @Test
    fun requestButtonIsDisabledWhileSendingPendingSignedOutOrAfterDecline() {
        val fresh = HostingRules.uiFor(HostingStatus.NOT_REQUESTED)
        assertTrue(fresh.showRequestButton)
        assertTrue(fresh.requestEnabled)
        assertEquals("Request to host", fresh.requestLabel)

        val sending = HostingRules.uiFor(HostingStatus.NOT_REQUESTED, inFlight = true)
        assertFalse(sending.requestEnabled)
        assertEquals("Sending…", sending.requestLabel)

        val signedOut = HostingRules.uiFor(HostingStatus.NOT_REQUESTED, signedIn = false)
        assertFalse(signedOut.requestEnabled)
        assertEquals("Request to host", signedOut.requestLabel)

        val pending = HostingRules.uiFor(HostingStatus.PENDING)
        assertTrue(pending.showRequestButton)
        assertFalse(pending.requestEnabled)
        assertEquals("Request sent. We will review it.", pending.requestLabel)

        val declined = HostingRules.uiFor(HostingStatus.DECLINED)
        assertFalse(declined.showRequestButton)
        assertFalse(declined.requestEnabled)
        assertTrue(declined.showDeclinedLine)

        val approved = HostingRules.uiFor(HostingStatus.APPROVED)
        assertFalse(approved.showRequestButton)
        assertFalse(approved.requestEnabled)
    }

    @Test
    fun plainLineIsExactAndHasNoHostControlWording() {
        assertEquals("Hosting runs in the FREQ Studio app on a laptop.", HostingRules.EXPLAIN)
        assertEquals(HostingRules.EXPLAIN, HostingRules.HOST_LINE)
        for (text in listOf(
            HostingRules.EXPLAIN,
            HostingRules.REQUEST_BUTTON,
            HostingRules.REQUEST_SENT,
            HostingRules.WINDOWS_BUTTON,
            HostingRules.CHROMEBOOK_BUTTON,
            HostingRules.DECLINED_LINE,
        )) {
            assertFalse(Regex("(?i)go[\\s_-]+live|go[\\s_-]+on[\\s_-]+air|start[\\s_-]+show|broadcaster|creator").containsMatchIn(text))
        }
    }
}
