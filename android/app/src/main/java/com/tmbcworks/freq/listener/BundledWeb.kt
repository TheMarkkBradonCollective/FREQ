package com.tmbcworks.freq.listener

import android.content.res.AssetManager
import android.webkit.WebResourceResponse

/**
 * The listener UI ships inside the APK at `assets/freq-web/`.
 *
 * WebView still asks for it with an https URL on the reserved host
 * `appassets.androidplatform.net`. That host is not a website. [assetPath]
 * maps the URL path back onto the packaged file. [WebViewAssetLoader] strips
 * the registered prefix and then looked for `assets/index.html`, which is not
 * where the build is, so WebView reported a network error and the app showed
 * a page about links.
 */
internal object BundledWeb {
    const val HOST = "appassets.androidplatform.net"
    const val ENTRY_URL = "https://$HOST/freq-web/index.html"
    private const val URL_PREFIX = "/freq-web/"
    private const val ASSET_ROOT = "freq-web/"

    fun assetPath(urlPath: String?): String? {
        if (urlPath.isNullOrEmpty()) return null
        val path = urlPath.substringBefore('?').substringBefore('#')
        if (!path.startsWith(URL_PREFIX)) return null
        val suffix = path.removePrefix(URL_PREFIX)
        if (suffix.isEmpty() || suffix.contains("..") || suffix.contains('\\')) return null
        return ASSET_ROOT + suffix
    }

    fun response(assets: AssetManager, urlPath: String?): WebResourceResponse? {
        val assetPath = assetPath(urlPath) ?: return null
        val stream =
            try {
                assets.open(assetPath)
            } catch (_: Exception) {
                return WebResourceResponse(
                    "text/plain",
                    "utf-8",
                    404,
                    "Not Found",
                    emptyMap(),
                    "Missing $assetPath".byteInputStream(),
                )
            }
        val mime = mimeFor(assetPath)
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
