package com.tmbcworks.freq.listener

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PlaybackCardTest {
    @Test
    fun stationIsTheArtistAndCurrentTrackIsTheTitle() {
        val card = PlaybackCard.fromFields(
            id = "station-1",
            stationName = "TheFrequency",
            trackTitle = "Midnight City",
            showTitle = "Late Drive",
            host = "TheFrequency",
            stationHost = "thefrequency",
            streamUrl = "https://freq.example/api/relay/stream?station=thefrequency",
        )
        assertEquals("Midnight City", card.title)
        assertEquals("TheFrequency", card.artist)
        assertEquals("Radio, Live. Own the Air", card.album)
        assertEquals("thefrequency", card.stationHost)
    }

    @Test
    fun titleFallsBackToShowThenLiveLabel() {
        val showTitle = PlaybackCard.fromFields(id = "1", stationName = "TheFrequency", showTitle = "Late Drive")
        assertEquals("Late Drive", showTitle.title)
        val fallback = PlaybackCard.fromFields(id = "1", stationName = "TheFrequency", trackTitle = "   ")
        assertEquals("Live on FREQ", fallback.title)
    }

    @Test
    fun blankStationNameFallsBackToFreq() {
        assertEquals("FREQ", PlaybackCard.fromFields(id = "1", stationName = "  ").artist)
    }

    @Test
    fun metadataTextCollapsesWhitespace() {
        val card = PlaybackCard.fromFields(
            id = " 1 ",
            stationName = "  The   Frequency ",
            trackTitle = "  Song   Name  ",
            stationHost = " TheFrequency_2 ",
        )
        assertEquals("1", card.stationId)
        assertEquals("The Frequency", card.artist)
        assertEquals("Song Name", card.title)
        assertEquals("thefrequency_2", card.stationHost)
    }

    @Test
    fun mediaIdCarriesTheStationId() {
        assertEquals("freq-station:abc", PlaybackCard.mediaId("abc"))
        assertEquals("abc", PlaybackCard.stationIdFromMediaId("freq-station:abc"))
        assertNull(PlaybackCard.stationIdFromMediaId("freq_root"))
        assertNull(PlaybackCard.stationIdFromMediaId("freq-station:"))
        assertNull(PlaybackCard.stationIdFromMediaId(null))
    }
}
