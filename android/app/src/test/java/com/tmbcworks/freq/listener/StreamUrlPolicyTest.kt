package com.tmbcworks.freq.listener

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StreamUrlPolicyTest {
    private val base = "https://freq.themarkkbrandoncollective.workers.dev"

    @Test
    fun privateLocalBareIpAndAssetHostsAreNeverPublic() {
        for (host in listOf("localhost", "127.0.0.1", "::1", "studio.local", "192.168.1.10", "10.0.0.5", "172.16.0.4", "172.31.9.9", "169.254.1.2", "appassets.androidplatform.net")) {
            assertFalse(host, StreamUrlPolicy.isPublicHost(host))
        }
        for (host in listOf("192.168.1.10", "10.0.0.5", "8.8.8.8", "1.1.1.1", "2001:db8::1")) {
            assertTrue(host, StreamUrlPolicy.isBareIpAddress(host))
        }
        assertFalse(StreamUrlPolicy.isBareIpAddress("freq.themarkkbrandoncollective.workers.dev"))
        assertTrue(StreamUrlPolicy.isPublicHost("freq.themarkkbrandoncollective.workers.dev"))
        assertTrue(StreamUrlPolicy.isPublicHost("freq.example"))
    }

    @Test
    fun publicStationStreamLinksUseOurRelayDomainNeverALocalIp() {
        assertEquals(
            "$base/api/relay/stream?station=thefrequency",
            StreamUrlPolicy.publicStreamUrl("http://192.168.1.10:8787/live.mp3", base, "thefrequency"),
        )
        assertEquals(
            "$base/api/relay/stream?station=thefrequency",
            StreamUrlPolicy.publicStreamUrl("http://8.8.8.8:8787/live.mp3", base, "thefrequency"),
        )
        assertEquals("", StreamUrlPolicy.publicStreamUrl("http://192.168.1.10:8787/live.mp3", base, ""))
        assertEquals("", StreamUrlPolicy.publicStreamUrl("http://10.0.0.8:8787/live.mp3", base, ""))
        assertEquals("", StreamUrlPolicy.publicStreamUrl("http://localhost:8787/live.mp3", base, ""))
        assertEquals(
            StreamUrlPolicy.PUBLIC_SITE_URL + "/api/relay/stream?station=thefrequency",
            StreamUrlPolicy.publicStreamUrl("http://192.168.1.10:8787/live.mp3", "http://192.168.1.10:8787", "thefrequency"),
        )
        assertEquals(
            "$base/api/relay/stream?station=thefrequency",
            StreamUrlPolicy.publicStreamUrl("https://appassets.androidplatform.net/api/relay/stream?station=thefrequency", "https://appassets.androidplatform.net", "thefrequency"),
        )
        assertEquals("https://freq.example/live.mp3", StreamUrlPolicy.publicStreamUrl("https://freq.example/live.mp3", base, ""))
        // Never downgrade an https public origin to a plain http stream.
        assertEquals("", StreamUrlPolicy.safeStoredStreamUrl("http://freq.example/live.mp3", base))
        assertEquals("https://freq.example/live.mp3", StreamUrlPolicy.safeStoredStreamUrl("https://freq.example/live.mp3", "http://freq.example"))
        assertEquals(StreamUrlPolicy.PUBLIC_SITE_URL, StreamUrlPolicy.publicOrigin("http://192.168.1.10:8787"))
        assertEquals(StreamUrlPolicy.PUBLIC_SITE_URL, StreamUrlPolicy.publicOrigin("https://appassets.androidplatform.net"))
        assertEquals(base, StreamUrlPolicy.publicOrigin(base))
    }
}
