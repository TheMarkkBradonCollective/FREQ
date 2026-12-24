package com.tmbcworks.freq.listener

import android.content.res.AssetManager
import android.webkit.WebResourceResponse

/**
 * The listener UI ships inside the APK at `assets/freq-web/`.
 *
 * WebView still asks for it with an https URL on the reserved host
 * `appassets.androidplatform.net`. That host is not a website. [assetPath]
 * maps the URL path back onto the packaged file and falls back to
 * `freq-web/index.html` for bundle navigation routes, so the WebView never
 * falls through to a real DNS lookup for an internal path.
 */
internal object BundledWeb {
    const val HOST = "appassets.androidplatform.net"
    const val ENTRY_URL = "https://$HOST/freq-web/index.html"
    const val ENTRY_PATH = "/freq-web/index.html"
    const val URL_PREFIX = "/freq-web/"
    const val ASSET_ROOT = "freq-web/"
    const val INDEX_ASSET = "freq-web/index.html"
    const val CHROMEBOOK_DESK_URL = "https://freq.themarkkbrandoncollective.workers.dev/desk"

    /**
     * Returns the packaged asset path for a WebView URL path.
     *
     * - `/`, `/index.html`, `/freq-web` and `/freq-web/` map to the bundled entry.
     * - Any path under `/freq-web/` without a file extension is an app route and maps to the entry.
     * - Missing files under the prefix are also served as the entry in [response] (SPA fallback).
     * - Root-relative `/assets/` and `/icons/` paths map into the bundle too, so the entry works at the host root.
     */
    fun assetPath(urlPath: String?): String? {
        if (urlPath.isNullOrEmpty()) return null
        val raw = urlPath.substringBefore('?').substringBefore('#')
        val path = if (raw.isEmpty()) "/" else raw
        if (path.contains("..") || path.contains('\\') || path.contains("%2e", true) || path.contains("%5c", true)) return null
        val lower = path.lowercase()
        if (path == "/" || lower == "/index.html" || lower == "/freq-web" || lower == "/freq-web/") {
            return INDEX_ASSET
        }
        if (path.startsWith("/assets/") || path.startsWith("/icons/")) {
            val suffix = path.removePrefix("/")
            if (suffix.contains("..") || suffix.contains('\\')) return null
            return ASSET_ROOT + suffix
        }
        if (!path.startsWith(URL_PREFIX)) return null
        val suffix = path.removePrefix(URL_PREFIX)
        if (suffix.isEmpty()) return INDEX_ASSET
        if (suffix.contains("..") || suffix.contains('\\')) return null
        val last = suffix.substringAfterLast('/')
        // Extensionless paths are app routes (station, charts, etc.), not files.
        return if (last.contains('.')) ASSET_ROOT + suffix else INDEX_ASSET
    }

    fun response(assets: AssetManager, urlPath: String?): WebResourceResponse? {
        val requested = assetPath(urlPath) ?: return null
        var served = requested
        var stream = openAsset(assets, requested)
        if (stream == null && requested != INDEX_ASSET) {
            // SPA fallback: any missing path under /freq-web/ serves the listener entry.
            served = INDEX_ASSET
            stream = openAsset(assets, INDEX_ASSET)
        }
        if (stream == null) {
            return WebResourceResponse(
                "text/plain",
                "utf-8",
                404,
                "Not Found",
                emptyMap(),
                "Missing $requested".byteInputStream(),
            )
        }
        val mime = mimeFor(served)
        val encoding = if (isText(mime)) "utf-8" else null
        return WebResourceResponse(
            mime,
            encoding,
            200,
            "OK",
            mapOf("Cache-Control" to "no-cache"),
            stream,
        )
    }

    private fun openAsset(assets: AssetManager, path: String) =
        try {
            assets.open(path)
        } catch (_: Exception) {
            null
        }

    fun mimeFor(path: String): String {
        return when (path.substringAfterLast('.', "").lowercase()) {
            "html", "htm" -> "text/html"
            "js", "mjs" -> "text/javascript"
            "css" -> "text/css"
            "json", "map" -> "application/json"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "gif" -> "image/gif"
            "ico" -> "image/x-icon"
            "woff" -> "font/woff"
            "woff2" -> "font/woff2"
            "ttf" -> "font/ttf"
            "otf" -> "font/otf"
            else -> "application/octet-stream"
        }
    }

    private fun isText(mime: String): Boolean =
        mime.startsWith("text/") || mime == "application/javascript" || mime == "application/json" || mime == "image/svg+xml"
}
