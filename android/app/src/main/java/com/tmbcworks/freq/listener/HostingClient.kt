package com.tmbcworks.freq.listener

import android.content.Context
import java.net.HttpURLConnection
import java.net.URL

data class HostingFetch(val code: Int, val body: String, val networkError: String = "")

interface HostingTransport {
    fun fetchStatus(baseUrl: String, token: String): HostingFetch
    fun requestHosting(baseUrl: String, token: String): HostingFetch
}

interface HostingCache {
    fun load(): HostingState
    fun save(state: HostingState)
}

/** Keeps the last real server status so Settings paints it at once and refreshes on open. */
class SharedPrefsHostingCache(context: Context) : HostingCache {
    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    override fun load(): HostingState {
        val status = HostingStatus.fromWire(prefs.getString(KEY_STATUS, null))
        val requestedAt = prefs.getString(KEY_REQUESTED_AT, null)?.takeIf { it.isNotBlank() }
        return HostingState(status = status, requestedAt = requestedAt)
    }

    override fun save(state: HostingState) {
        prefs.edit()
            .putString(KEY_STATUS, state.status.wire)
            .putString(KEY_REQUESTED_AT, state.requestedAt.orEmpty())
            .apply()
    }

    companion object {
        private const val PREFS = "freq_hosting"
        private const val KEY_STATUS = "status"
        private const val KEY_REQUESTED_AT = "requested_at"
    }
}

/** Same /api/hosting endpoints the website calls. A listener never calls any stream endpoint. */
object HttpHostingTransport : HostingTransport {
    override fun fetchStatus(baseUrl: String, token: String): HostingFetch =
        call(baseUrl, "/api/hosting", "GET", token)

    override fun requestHosting(baseUrl: String, token: String): HostingFetch =
        call(baseUrl, "/api/hosting/request", "POST", token)

    private fun call(baseUrl: String, path: String, method: String, token: String): HostingFetch {
        val base = baseUrl.trim().trimEnd('/')
        if (base.isEmpty() || token.isBlank()) return HostingFetch(0, "", HostingRules.NETWORK_ERROR)
        var connection: HttpURLConnection? = null
        return try {
            connection = (URL(base + path).openConnection() as HttpURLConnection).apply {
                requestMethod = method
                connectTimeout = 6_000
                readTimeout = 8_000
                setRequestProperty("Accept", "application/json")
                setRequestProperty("Authorization", "Bearer $token")
                setRequestProperty("User-Agent", "FREQListener-Android")
                if (method == "POST") {
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                    outputStream.use { it.write("{}".toByteArray(Charsets.UTF_8)) }
                }
            }
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val body = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            HostingFetch(code, body)
        } catch (_: Exception) {
            HostingFetch(0, "", HostingRules.NETWORK_ERROR)
        } finally {
            connection?.disconnect()
        }
    }
}

/**
 * Request once, show the real status.
 *
 * - The cached status paints on open; [refresh] fetches /api/hosting and replaces it.
 * - [request] calls /api/hosting/request once. A second tap, a pending request,
 *   an approved account or a declined request never sends another POST.
 * - A failed network call keeps the cached status and shows a plain error line.
 */
class HostingController(
    private val cache: HostingCache,
    private val transport: HostingTransport,
    private val baseUrl: String = BuildConfig.FREQ_API_BASE.trim().trimEnd('/'),
    private val now: () -> Long = { System.currentTimeMillis() },
) {
    var state: HostingState = cache.load()
        private set
    var inFlight: Boolean = false
        private set
    var lastAttemptAt: Long = 0L
        private set

    fun signedIn(token: String?): Boolean = !token.isNullOrBlank()

    fun canRequest(token: String?): Boolean =
        HostingRules.canPressRequest(state.status, inFlight, signedIn(token))

    fun refresh(token: String?): HostingState {
        if (!signedIn(token) || inFlight) return state
        val fetch = transport.fetchStatus(baseUrl, token.orEmpty())
        applyStatusFetch(fetch)
        return state
    }

    fun request(token: String?): HostingState {
        if (!canRequest(token)) return state
        inFlight = true
        lastAttemptAt = now()
        try {
            val fetch = transport.requestHosting(baseUrl, token.orEmpty())
            when {
                fetch.networkError.isNotBlank() -> state = state.copy(error = fetch.networkError)
                fetch.code in 200..299 -> {
                    val parsed = HostingJson.parseState(
                        fetch.body,
                        HostingState(status = HostingStatus.PENDING, requestedAt = state.requestedAt),
                    )
                    state = HostingState(HostingStatus.PENDING, parsed.requestedAt ?: state.requestedAt, "")
                    cache.save(state)
                }
                fetch.code == 409 -> {
                    // The one request already exists on the server. Use the real status, never ask twice.
                    val code = HostingJson.stringField(fetch.body, "code").orEmpty()
                    val guessed = when (code) {
                        "already_approved" -> HostingStatus.APPROVED
                        "already_requested" -> HostingStatus.PENDING
                        else -> null
                    }
                    if (guessed != null) {
                        state = HostingState(guessed, state.requestedAt, "")
                        cache.save(state)
                    }
                    val statusFetch = transport.fetchStatus(baseUrl, token.orEmpty())
                    if (statusFetch.networkError.isBlank() && statusFetch.code in 200..299) {
                        applyStatusFetch(statusFetch)
                    } else if (guessed == null) {
                        state = state.copy(
                            error = HostingJson.stringField(fetch.body, "error").orEmpty().ifBlank { HostingRules.NETWORK_ERROR },
                        )
                    }
                }
                fetch.code == 401 -> state = state.copy(error = "Sign in again to request hosting.")
                else -> state = state.copy(
                    error = HostingJson.stringField(fetch.body, "error").orEmpty().ifBlank { HostingRules.NETWORK_ERROR },
                )
            }
        } finally {
            inFlight = false
        }
        return state
    }

    private fun applyStatusFetch(fetch: HostingFetch) {
        if (fetch.networkError.isNotBlank() || fetch.code == 0) {
            state = state.copy(error = fetch.networkError.ifBlank { HostingRules.NETWORK_ERROR })
            return
        }
        if (fetch.code == 401) {
            state = state.copy(error = "Sign in again to see hosting status.")
            return
        }
        if (fetch.code !in 200..299) {
            state = state.copy(
                error = HostingJson.stringField(fetch.body, "error").orEmpty().ifBlank { HostingRules.NETWORK_ERROR },
            )
            return
        }
        val parsed = HostingJson.parseState(fetch.body, state)
        state = HostingState(parsed.status, parsed.requestedAt ?: state.requestedAt, "")
        cache.save(state)
    }
}
