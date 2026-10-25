package com.tmbcworks.freq.listener

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class BundledWebTest {
    @Test
    fun mapsIndexHtmlOntoPackagedAsset() {
        assertEquals("freq-web/index.html", BundledWeb.assetPath("/freq-web/index.html"))
    }

    @Test
    fun mapsHashedBundleFiles() {
        assertEquals(
            "freq-web/assets/index-DEM-VcrD.js",
            BundledWeb.assetPath("/freq-web/assets/index-DEM-VcrD.js"),
        )
        assertEquals("text/javascript", BundledWeb.mimeFor("freq-web/assets/index-DEM-VcrD.js"))
        assertEquals("text/css", BundledWeb.mimeFor("freq-web/assets/index-DWd4EhMn.css"))
        assertEquals("font/woff2", BundledWeb.mimeFor("freq-web/assets/inter.woff2"))
    }

    @Test
    fun rejectsTraversalAndUnrelatedPaths() {
        assertNull(BundledWeb.assetPath("/freq-web/../secret.txt"))
        assertNull(BundledWeb.assetPath("/index.html"))
        assertNull(BundledWeb.assetPath(null))
    }
}
