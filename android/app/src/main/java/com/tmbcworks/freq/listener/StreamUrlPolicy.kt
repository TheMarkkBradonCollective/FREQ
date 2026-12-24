package com.tmbcworks.freq.listener

import java.net.URI
import java.net.URLEncoder

/**
 * Public stream links and address safety for the Android listener.
 *
 * Mirrors shared/publicLinks.ts: public station links always use our own relay
 * domain, and a private, local, bare-IP or bundled-asset address is never sent
 * to the native player. Only a saved Studio-on-this-network entry may use a LAN
 * address, and that is handled explicitly before this rule is applied.
 */
internal object StreamUrlPolicy {
    const val PUBLIC_SITE_URL = "https://freq.themarkkbrandoncollective.workers.dev"
    const val APP_ASSET_HOST = "appassets.androidplatform.net"

    private fun cleanHost(hostname: String): String =
        hostname.trim().lowercase().removeSurrounding("[", "]")

    fun isPrivateOrLocalHost(hostname: String): Boolean {
        val host = cleanHost(hostname).substringBefore(":")
        if (host.isEmpty()) return false
        if (host == "localhost" || host.endsWith(".localhost")) return true
        if (host == "::1" || host == "0:0:0:0:0:0:0:1") return true
        if (host == "0.0.0.0" || host == "127.0.0.1" || host.startsWith("127.")) return true
        if (host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".lan")) return true
        return Regex("^(10\\.|192\\.168\\.|169\\.254\\.|172\\.(1[6-9]|2\\d|3[01])\\.)").containsMatchIn(host)
    }

    fun isBareIpAddress(hostname: String): Boolean {
        val host = cleanHost(hostname)
        if (host.isEmpty()) return false
        if (host.contains(":")) return Regex("^[0-9a-f:.%]+$").matches(host)
        val parts = host.split(".")
        if (parts.size != 4) return false
        return parts.all { part -> part.isNotEmpty() && part.length <= 3 && part.all(Char::isDigit) && part.toInt() in 0..255 }
    }

    fun isPublicHost(hostname: String): Boolean {
        val host = cleanHost(hostname)
        if (host.isEmpty()) return false
        if (host == APP_ASSET_HOST) return false
        return !isPrivateOrLocalHost(host) && !isBareIpAddress(host)
    }

    private fun hostOf(raw: String): String? =
        try {
            URI(raw.trim()).host
        } catch (_: Exception) {
            null
        }

    private fun schemeOf(raw: String): String? =
        try {
            URI(raw.trim()).scheme?.lowercase()
        } catch (_: Exception) {
            null
        }

    /** Our public origin. Private, localhost, bare IP and appasset origins fall back to the public site. */
    fun publicOrigin(base: String?): String {
        val raw = base.orEmpty().trim()
        if (raw.isNotEmpty()) {
            val scheme = schemeOf(raw)
            val host = hostOf(raw)
            if ((scheme == "https" || scheme == "http") && host != null && isPublicHost(host)) {
                return "$scheme://$host" + (URI(raw).port.takeIf { it > 0 && !((scheme == "https" && it == 443) || (scheme == "http" && it == 80)) }?.let { ":$it" } ?: "")
            }
        }
        return PUBLIC_SITE_URL
    }

    fun publicRelayStreamUrl(base: String?, relayKey: String): String {
        val key = relayKey.trim().lowercase()
        if (key.isEmpty()) return ""
        return "${publicOrigin(base)}/api/relay/stream?station=" + URLEncoder.encode(key, "UTF-8")
    }

    /** A stored URL safe to use: http(s), public host, and no downgrade from an https origin. */
    fun safeStoredStreamUrl(raw: String?, base: String?): String {
        val value = raw.orEmpty().trim()
        if (value.isEmpty()) return ""
        val scheme = schemeOf(value) ?: return ""
        if (scheme != "http" && scheme != "https") return ""
        val host = hostOf(value) ?: return ""
        if (!isPublicHost(host)) return ""
        if (publicOrigin(base).startsWith("https:") && scheme == "http") return ""
        return value
    }

    /** The public stream address: relay on our domain when a relay key exists, else a safe public URL. */
    fun publicStreamUrl(stored: String?, base: String?, relayKey: String?): String {
        val key = relayKey.orEmpty().trim().lowercase()
        if (key.isNotEmpty()) return publicRelayStreamUrl(base, key)
        return safeStoredStreamUrl(stored, base)
    }
}
