package com.tmbcworks.freq.listener

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HostingControllerTest {
    private class FakeCache(initial: HostingState = HostingState()) : HostingCache {
        var current: HostingState = initial
        var saves: Int = 0
        override fun load(): HostingState = current
        override fun save(state: HostingState) {
            current = state
            saves += 1
        }
    }

    private class FakeTransport : HostingTransport {
        var statusCalls = 0
        var requestCalls = 0
        var statusResponse = HostingFetch(200, """{"ok":true,"status":"not_requested","canRequest":true}""")
        var requestResponse = HostingFetch(
            201,
            """{"ok":true,"status":"pending","request":{"status":"pending","requestedAt":"2026-12-24T01:00:00.000Z"}}""",
        )
        override fun fetchStatus(baseUrl: String, token: String): HostingFetch {
            statusCalls += 1
            return statusResponse
        }
        override fun requestHosting(baseUrl: String, token: String): HostingFetch {
            requestCalls += 1
            return requestResponse
        }
    }

    @Test
    fun requestIsSentOnlyOnceEvenWhenTappedAgain() {
        val cache = FakeCache()
        val transport = FakeTransport()
        val controller = HostingController(cache, transport, "https://freq.test")

        val first = controller.request("token")
        assertEquals(HostingStatus.PENDING, first.status)
        assertEquals("2026-12-24T01:00:00.000Z", first.requestedAt)
        assertEquals(1, transport.requestCalls)
        assertTrue(cache.saves >= 1)
        assertEquals("pending", cache.current.status.wire)

        val second = controller.request("token")
        val third = controller.request("token")
        assertEquals(HostingStatus.PENDING, second.status)
        assertEquals(HostingStatus.PENDING, third.status)
        assertEquals("the request button cannot send a second POST", 1, transport.requestCalls)
        assertFalse(controller.canRequest("token"))
    }

    @Test
    fun pendingApprovedDeclinedAndSignedOutNeverSendARequest() {
        for (status in listOf(HostingStatus.PENDING, HostingStatus.APPROVED, HostingStatus.DECLINED)) {
            val transport = FakeTransport()
            val controller = HostingController(
                FakeCache(HostingState(status = status)),
                transport,
                "https://freq.test",
            )
            controller.request("token")
            assertEquals("${status.wire} must not POST", 0, transport.requestCalls)
        }
        val transport = FakeTransport()
        val controller = HostingController(FakeCache(), transport, "https://freq.test")
        controller.request("")
        controller.request(null)
        assertEquals(0, transport.requestCalls)
    }

    @Test
    fun serverConflictAlreadyRequestedUsesRealServerStateInsteadOfAskingTwice() {
        val cache = FakeCache()
        val transport = FakeTransport().apply {
            requestResponse = HostingFetch(409, """{"error":"You already asked to host.","code":"already_requested"}""")
            // Follow-up status read also fails: the one-way pending state still holds.
            statusResponse = HostingFetch(0, "", "Could not reach FREQ. Try again.")
        }
        val controller = HostingController(cache, transport, "https://freq.test")
        val state = controller.request("token")
        assertEquals(HostingStatus.PENDING, state.status)
        assertEquals(1, transport.requestCalls)
        assertEquals(1, transport.statusCalls)
        assertFalse(controller.canRequest("token"))
    }

    @Test
    fun serverConflictAlreadyApprovedShowsApprovedDownloads() {
        val transport = FakeTransport().apply {
            requestResponse = HostingFetch(409, """{"error":"Already approved.","code":"already_approved"}""")
            statusResponse = HostingFetch(0, "", "offline")
        }
        val controller = HostingController(FakeCache(), transport, "https://freq.test")
        val state = controller.request("token")
        assertEquals(HostingStatus.APPROVED, state.status)
        assertEquals(1, transport.requestCalls)
        assertTrue(HostingRules.uiFor(state.status).downloads.isNotEmpty())
    }

    @Test
    fun cachedStatusPaintsFirstThenRefreshReadsTheServerAndUpdatesCache() {
        val cache = FakeCache(HostingState(status = HostingStatus.PENDING))
        val transport = FakeTransport().apply {
            statusResponse = HostingFetch(
                200,
                """{"ok":true,"status":"approved","approved":true,"canRequest":false,"request":{"status":"approved","requestedAt":"2026-12-24T01:00:00.000Z","reviewedAt":"2026-12-24T02:00:00.000Z"}}""",
            )
        }
        val controller = HostingController(cache, transport, "https://freq.test")
        assertEquals("Waiting", HostingRules.uiFor(controller.state.status).statusLabel)

        val refreshed = controller.refresh("token")
        assertEquals(HostingStatus.APPROVED, refreshed.status)
        assertEquals("Approved", HostingRules.uiFor(refreshed.status).statusLabel)
        assertEquals("2026-12-24T01:00:00.000Z", refreshed.requestedAt)
        assertEquals(1, transport.statusCalls)
        assertEquals(HostingStatus.APPROVED, cache.current.status)
        assertTrue(HostingRules.uiFor(refreshed.status).downloads.isNotEmpty())
    }

    @Test
    fun failedRefreshKeepsTheCachedStatusAndShowsAPlainError() {
        val cache = FakeCache(HostingState(status = HostingStatus.APPROVED))
        val transport = FakeTransport().apply {
            statusResponse = HostingFetch(0, "", "Could not reach FREQ. Try again.")
        }
        val controller = HostingController(cache, transport, "https://freq.test")
        val state = controller.refresh("token")
        assertEquals(HostingStatus.APPROVED, state.status)
        assertEquals("Could not reach FREQ. Try again.", state.error)
        assertTrue(HostingRules.uiFor(state.status).downloads.isNotEmpty())
    }

    @Test
    fun jsonStatusMappingReadsNestedRequestAndUnknownStatusIsNotRequested() {
        val waiting = HostingJson.parseState(
            """{"ok":true,"status":"pending","request":{"status":"pending","requestedAt":"2026-12-24T01:00:00.000Z"}}""",
        )
        assertEquals(HostingStatus.PENDING, waiting.status)
        assertEquals("2026-12-24T01:00:00.000Z", waiting.requestedAt)

        val declined = HostingJson.parseState("""{"ok":true,"status":"declined","request":null}""")
        assertEquals(HostingStatus.DECLINED, declined.status)
        assertEquals(null, declined.requestedAt)

        val weird = HostingJson.parseState("""{"ok":true,"status":"mystery"}""", HostingState(HostingStatus.APPROVED))
        assertEquals(HostingStatus.NOT_REQUESTED, weird.status)

        val broken = HostingJson.parseState("not json", HostingState(HostingStatus.PENDING))
        assertEquals(HostingStatus.PENDING, broken.status)

        val error = HostingJson.parseState("""{"error":"Sign in again","code":"not_signed_in"}""")
        assertEquals("Sign in again", error.error)
    }

    @Test
    fun signedOutOpenStillShowsCachedStatusDone() {
        val cache = FakeCache(HostingState(status = HostingStatus.DECLINED))
        val transport = FakeTransport()
        val controller = HostingController(cache, transport, "https://freq.test")
        controller.refresh(null)
        assertEquals(0, transport.statusCalls)
        assertEquals(HostingStatus.DECLINED, controller.state.status)
        assertNotNull(HostingRules.uiFor(controller.state.status).statusLabel)
    }
}
