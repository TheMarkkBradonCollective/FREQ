package com.tmbcworks.freq.listener

import java.net.URI

/**
 * URL rules for the listener shell.
 *
 * - Internal links stay on the reserved bundle host under /freq-web/.
 * - Host tools (/desk and friends) and external hosts open in the phone browser
 *   as absolute https URLs, never inside the bundled WebView.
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

    fun isBundledHostUrl(raw: String): Boolean {
        val parsed = parse(raw) ?: return false
        return parsed.scheme.equals("https", true) && parsed.host.equals(BundledWeb.HOST, true)
    }

    /** True only for an absolute https URL with a real host. */
    fun isAbsoluteHttps(raw: String): Boolean {
        val parsed = parse(raw) ?: return false
        return parsed.scheme.equals("https", true) && !parsed.host.isNullOrBlank()
    }

    /**
     * URL to open in the phone browser, or null when the URL belongs inside the WebView.
     *
     * Host tool URLs on the reserved bundle host (for example a relative /desk link
     * that WebView resolved to appassets) are rewritten to the real Chromebook Studio
     * page. External http links are upgraded to https. Non-http schemes return null.
     */
    fun externalBrowserUrl(raw: String): String? {
        val text = raw.trim()
        if (text.isEmpty()) return null
        val parsed = parse(text)
        if (parsed == null || parsed.scheme.isNullOrBlank()) {
            // A raw relative host-tool link such as "/desk" still belongs in the browser.
            return if (isHostToolUrl(text)) BundledWeb.CHROMEBOOK_DESK_URL else null
        }
        val scheme = parsed.scheme.lowercase()
        if (scheme != "http" && scheme != "https") return null
        val host = parsed.host?.lowercase().orEmpty()
        if (host.isBlank()) return null
        if (host == BundledWeb.HOST) {
            return if (isHostToolUrl(text)) BundledWeb.CHROMEBOOK_DESK_URL else null
        }
        val path = parsed.rawPath.orEmpty()
        val query = parsed.rawQuery?.let { "?$it" }.orEmpty()
        val fragment = parsed.rawFragment?.let { "#$it" }.orEmpty()
        return "https://$host$path$query$fragment"
    }

    /**
     * Target inside the bundled listener for an appassets URL.
     *
     * Returns null for external hosts and host tool URLs. Internal root or unknown
     * paths on the reserved host are normalized to the bundle entry so WebView can
     * never fall through to a DNS lookup. A path already under /freq-web/ stays as is.
     */
    fun bundledTarget(raw: String): String? {
        val text = raw.trim()
        if (!isBundledHostUrl(text) || isHostToolUrl(text)) return null
        val parsed = parse(text) ?: return BundledWeb.ENTRY_URL
        val path = parsed.path.orEmpty()
        val query = parsed.rawQuery?.let { "?$it" }.orEmpty()
        val fragment = parsed.rawFragment?.let { "#$it" }.orEmpty()
        val cleanPath = if (path.isEmpty()) "/" else path
        val isBundlePath = cleanPath == "/freq-web" || cleanPath.startsWith(BundledWeb.URL_PREFIX)
        return if (isBundlePath) {
            if (cleanPath == "/freq-web") BundledWeb.ENTRY_URL + query + fragment else "$text"
        } else {
            BundledWeb.ENTRY_URL + query + fragment
        }
    }

    private fun parse(raw: String): URI? =
        try {
            URI(raw.trim())
        } catch (_: Exception) {
            null
        }
}
