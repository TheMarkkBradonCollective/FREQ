package com.tmbcworks.freq.listener

import org.junit.Assert.assertEquals
import org.junit.Test

class ListenerDeepLinkTest {
    @Test
    fun addsTheStationToABareUrl() {
        assertEquals(
            "https://freq.example/?station=station-1",
            ListenerDeepLink.urlWithStation("https://freq.example/", "station-1"),
        )
    }

    @Test
    fun keepsExistingQueryAndFragment() {
        assertEquals(
            "https://freq.example/listen?theme=dark&station=station-1#top",
            ListenerDeepLink.urlWithStation("https://freq.example/listen?theme=dark#top", "station-1"),
        )
    }

    @Test
    fun replacesAnOldStationParameter() {
        assertEquals(
            "https://freq.example/?theme=dark&station=station-2",
            ListenerDeepLink.urlWithStation("https://freq.example/?theme=dark&station=station-1", "station-2"),
        )
    }

    @Test
    fun encodesSpacesAndIgnoresBlankIds() {
        assertEquals(
            "https://freq.example/?station=Night%20Drive",
            ListenerDeepLink.urlWithStation("https://freq.example/", "Night Drive"),
        )
        assertEquals("https://freq.example/", ListenerDeepLink.urlWithStation("https://freq.example/", null))
        assertEquals("https://freq.example/", ListenerDeepLink.urlWithStation("https://freq.example/", "  "))
    }
}
