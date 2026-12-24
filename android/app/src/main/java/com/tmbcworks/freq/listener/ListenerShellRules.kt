package com.tmbcworks.freq.listener

import java.net.URI

/**
 * The APK is a listener. Host routes and co-host invite parameters never open in
 * the bundled WebView; the browser handles the Chromebook Studio download page.
 */
internal object ListenerShellRules {
    private val blockedQuery = setOf("cohost", "console", "host", "studio", "creator", "broadcaster", "desk")

    fun cleanUrl(raw: String): String {
        val trimmed = raw.trim()
        val hashIndex = trimmed.indexOf('#')
        val fragment = if (hashIndex >= 0) trimmed.substring(hashIndex) else ""
        val beforeFragment = if (hashIndex >= 0) trimmed.substring(0, hashIndex) else trimmed
        val queryIndex = beforeFragment.indexOf('?')
        if (queryIndex < 0) return beforeFragment + fragment
        val base = beforeFragment.substring(0, queryIndex)
        val kept = beforeFragment.substring(queryIndex + 1)
            .split('&')
            .filter { pair ->
                val key = pair.substringBefore('=').trim().lowercase()
                pair.isNotEmpty() && key !in blockedQuery
            }
        val query = if (kept.isEmpty()) "" else "?" + kept.joinToString("&")
        return base + query + fragment
    }

    /** True for Studio/Chromebook desk pages and anything carrying host or co-host parameters. */
    fun isHostToolUrl(raw: String): Boolean {
        val text = raw.trim()
        if (text.isEmpty()) return false
        val parsed = try {
            URI(text)
        } catch (_: Exception) {
            null
        }
        val path = (parsed?.path ?: text.substringBefore('?').substringBefore('#')).lowercase()
        if (path == "/desk" || path.endsWith("/desk") || path.startsWith("/desk/") ||
            path.contains("/studio") || path.contains("/creator") || path.contains("/broadcaster")
        ) {
            return true
        }
        val query = parsed?.rawQuery ?: text.substringAfter('?', "").substringBefore('#')
        if (query.isBlank()) return false
        return query.split('&').any { pair ->
            val key = pair.substringBefore('=').trim().lowercase()
            key in blockedQuery || key.contains("cohost") || key.contains("host")
        }
    }

}
