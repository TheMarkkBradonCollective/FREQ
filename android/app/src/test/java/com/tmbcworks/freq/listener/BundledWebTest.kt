package com.tmbcworks.freq.listener

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BundledWebTest {
    @Test
    fun mapsIndexHtmlOntoPackagedAsset() {
        assertEquals("freq-web/index.html", BundledWeb.assetPath("/freq-web/index.html"))
        assertEquals("https://appassets.androidplatform.net/freq-web/index.html", BundledWeb.ENTRY_URL)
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
    fun bundleRoutesAndRootFallBackToListenerEntry() {
        // The APK entry /freq-web/index.html, bundle roots and SPA navigation routes all serve index.html.
        for (path in listOf(
            "/freq-web/index.html",
            "/freq-web/",
            "/freq-web",
            "/freq-web/station/abc",
            "/freq-web/charts",
            "/freq-web/anything/deep",
            "/",
            "/index.html",
            "/index.html?station=abc",
            "/freq-web/index.html?station=abc#top",
        )) {
            assertEquals("expected listener entry for $path", "freq-web/index.html", BundledWeb.assetPath(path))
        }
    }

    @Test
    fun rootRelativeAssetsAlsoMapIntoTheBundle() {
        assertEquals("freq-web/assets/index-DEM.js", BundledWeb.assetPath("/assets/index-DEM.js"))
        assertEquals("freq-web/icons/icon-32.png", BundledWeb.assetPath("/icons/icon-32.png"))
    }

    @Test
    fun rejectsTraversalAndUnrelatedPaths() {
        assertNull(BundledWeb.assetPath("/freq-web/../secret.txt"))
        assertNull(BundledWeb.assetPath("/freq-web/%2e%2e/secret.txt/"))
        assertNull(BundledWeb.assetPath("/api/stations"))
        assertNull(BundledWeb.assetPath("/desk"))
        assertNull(BundledWeb.assetPath(null))
        assertNull(BundledWeb.assetPath(""))
    }

    @Test
    fun builtApkIndexAndBundleUseTheFixedEntryRouteAndServedPaths() {
        val main = listOf(File("src/main"), File("app/src/main")).first { it.isDirectory }
        val web = File(main, "assets/freq-web")
        val html = File(web, "index.html").readText()
        assertTrue("APK index.html must pin bundle assets", html.contains("<base href=\"/freq-web/\" />"))
        assertTrue("APK index.html must reference the bundle entry path", html.contains("./assets/"))

        // Every asset/link in the APK index.html resolves to a path BundledWeb serves.
        val refs = Regex("(?:src|href)=\"([^\"]+)\"").findAll(html).map { it.groupValues[1] }.toList()
        assertTrue(refs.isNotEmpty())
        for (ref in refs) {
            if (ref.startsWith("#") || ref.startsWith("http://") || ref.startsWith("https://") || ref.startsWith("mailto:")) continue
            val resolved = if (ref.startsWith("/")) ref else "/freq-web/" + ref.removePrefix("./")
            assertNotNull("index.html ref must be served inside the bundle: $ref", BundledWeb.assetPath(resolved))
            val asset = File(web, BundledWeb.assetPath(resolved)!!.removePrefix("freq-web/"))
            assertTrue("index.html ref file missing from APK assets: $ref", asset.isFile)
        }

        val bundle = File(web, "assets").listFiles().orEmpty()
            .first { it.name.startsWith("index-") && it.name.endsWith(".js") }
            .readText()
        assertTrue("bundle must contain the bundled entry path", bundle.contains("/freq-web/index.html"))
        assertTrue("bundle must contain the bundle prefix route rule", bundle.contains("/freq-web"))
        assertTrue("bundle must keep Back to FREQ", bundle.contains("Back to FREQ"))
        assertFalse("bundle must not keep a bare href=/ link", bundle.contains("href:\"/\""))
    }
}
