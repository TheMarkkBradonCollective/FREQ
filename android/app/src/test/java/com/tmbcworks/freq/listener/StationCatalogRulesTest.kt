package com.tmbcworks.freq.listener

import org.junit.Assert.assertEquals
import org.junit.Test

class StationCatalogRulesTest {
    private data class Row(
        override val id: String,
        override val name: String,
        override val host: String,
        override val relayKey: String,
        override val isLive: Boolean,
        override val listeners: Int,
        override val listenUrl: String? = null,
        override val currentTrack: String? = null,
        override val genre: String = "",
    ) : CatalogStationLike

    @Test
    fun oneStationListedOnceBySameId() {
        val rows = listOf(
            Row("a", "TheFrequency", "thefrequency", "thefrequency", isLive = true, listeners = 3),
            Row("b", "TMBC Works", "markk", "markk", isLive = true, listeners = 8),
            Row("a", "TheFrequency", "thefrequency", "thefrequency", isLive = true, listeners = 9),
        )
        val out = StationCatalogRules.dedupe(rows)
        assertEquals(listOf("a", "b"), out.map { it.id })
        // The busier fresher row wins in the same position.
        assertEquals(9, out[0].listeners)
    }

    @Test
    fun oneChannelListedOnceByHandleButExtraChannelsStay() {
        val rows = listOf(
            Row("old", "TheFrequency", "@TheFrequency", "TheFrequency", isLive = false, listeners = 0),
            Row("new", "TheFrequency", "thefrequency", "thefrequency", isLive = true, listeners = 12),
            Row("second", "TheFrequency 2", "thefrequency", "thefrequency_2", isLive = true, listeners = 2),
        )
        val out = StationCatalogRules.dedupe(rows)
        assertEquals(listOf("new", "second"), out.map { it.id })
        assertEquals("thefrequency_2", StationCatalogRules.channelKey(rows[2]))
        assertEquals(listOf("id:old", "ch:thefrequency"), StationCatalogRules.keys(rows[0]))
    }

    @Test
    fun localStudioAndCloudRowsStaySeparateUnlessTheyShareAHandle() {
        val separate = StationCatalogRules.dedupe(
            listOf(
                Row(StationCatalog.LOCAL_STUDIO_ID, "Studio on this network", "192.168.1.5:8787", "", isLive = true, listeners = 0),
                Row("cloud", "TheFrequency", "thefrequency", "thefrequency", isLive = true, listeners = 4),
            ),
        )
        assertEquals(2, separate.size)
        val clash = StationCatalogRules.dedupe(
            listOf(
                Row(StationCatalog.LOCAL_STUDIO_ID, "Studio on this network", "thefrequency", "", isLive = true, listeners = 0),
                Row("cloud", "TheFrequency", "thefrequency", "thefrequency", isLive = true, listeners = 4),
            ),
        )
        assertEquals(listOf("cloud"), clash.map { it.id })
    }

    @Test
    fun rowsWithoutIdOrHandleAreDropped() {
        val out = StationCatalogRules.dedupe(
            listOf(
                Row("", "Broken", "", "", isLive = true, listeners = 0),
                Row("ok", "Good", "good", "good", isLive = true, listeners = 1),
            ),
        )
        assertEquals(listOf("ok"), out.map { it.id })
    }
}
