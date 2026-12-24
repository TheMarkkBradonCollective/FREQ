package com.tmbcworks.freq.listener

import java.io.File
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The APK is listener-only: no native or bundled control may start a show or use host wording. */
class NoHostControlsTest {
    private fun mainDir(): File {
        val candidates = listOf(File("src/main"), File("app/src/main"))
        return candidates.first { it.isDirectory }
    }

    private fun bundledFiles(): List<File> {
        val web = File(mainDir(), "assets/freq-web")
        assertTrue("listener web bundle is missing at ${web.absolutePath}", web.isDirectory)
        val extensions = setOf("js", "html", "json", "css", "webmanifest")
        return web.walkTopDown().filter { it.isFile && it.extension in extensions }.toList()
    }

    @Test
    fun noGoLiveOrHostControlWordingInNativeSourceOrResources() {
        val main = mainDir()
        val hostControl = Regex("(?i)\\b(go[\\s_-]+live|go[\\s_-]+on[\\s_-]+air|start[\\s_-]+show)\\b")

        val kotlinFiles = File(main, "java").walkTopDown().filter { it.isFile && it.extension == "kt" }.toList()
        assertTrue(kotlinFiles.isNotEmpty())
        for (file in kotlinFiles) {
            val match = hostControl.find(file.readText())
            assertNull("${file.name} has host control wording: ${match?.value}", match)
        }

        val strings = File(main, "res/values/strings.xml")
        assertTrue(strings.isFile)
        val native = strings.readText()
        assertNull("strings.xml has host control wording", hostControl.find(native))
        for (word in listOf("Go live", "Go on air", "Start show", "Broadcaster", "Creator")) {
            assertFalse("strings.xml must not show $word", native.contains(word, ignoreCase = true))
        }
    }

    @Test
    fun bundledListenerContainsNoHostWordingAndKeepsListenerFeatures() {
        val forbidden = Regex("(?i)\\b(go[\\s_-]+live|go[\\s_-]+on[\\s_-]+air|start[\\s_-]+show|broadcaster|creator)\\b")
        val files = bundledFiles()
        assertTrue("bundled listener files are missing", files.any { it.name.endsWith(".js") })
        val js = StringBuilder()

        for (file in files) {
            val text = file.readText()
            val match = forbidden.find(text)
            assertNull("${file.name} still has forbidden wording: ${match?.value}", match)
            if (file.extension == "js") js.append(text)
        }

        val bundle = js.toString()
        assertTrue("Hosting plain line missing", bundle.contains("Hosting runs in the FREQ Studio app on a laptop."))
        assertTrue("Request to host button missing", bundle.contains("Request to host"))
        assertTrue("Waiting label missing", bundle.contains("Waiting"))
        assertTrue("Windows download missing", bundle.contains("Download FREQ Studio for Windows"))
        assertTrue("Chromebook download missing", bundle.contains("Get FREQ Studio for Chromebook"))
        assertTrue("Listener tabs missing", bundle.contains("Charts") && bundle.contains("Following") && bundle.contains("History"))
        assertNotNull("Station owner song requests/team settings should stay", Regex("Song requests").find(bundle))
        assertFalse("Co-host invite host tool must be gone", bundle.contains("Co-host invite links"))
        assertFalse("Chromebook desk code must not be bundled", bundle.contains("DeskPage"))
        assertFalse("Creator billing plan must not be bundled", bundle.contains("Basic monetization"))
    }
}
