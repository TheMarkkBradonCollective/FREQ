package com.tmbcworks.freq.listener

/** Hosting approval status shown in the APK Settings section. Mirrors shared/hosting.ts. */
enum class HostingStatus(val wire: String, val label: String) {
    NOT_REQUESTED("not_requested", "Not requested"),
    PENDING("pending", "Waiting"),
    APPROVED("approved", "Approved"),
    DECLINED("declined", "Declined");

    companion object {
        fun fromWire(raw: String?): HostingStatus {
            val clean = raw?.trim()?.lowercase().orEmpty()
            return when (clean) {
                "pending", "waiting" -> PENDING
                "approved", "approve" -> APPROVED
                "declined", "decline" -> DECLINED
                else -> NOT_REQUESTED
            }
        }
    }
}

data class HostingState(
    val status: HostingStatus = HostingStatus.NOT_REQUESTED,
    val requestedAt: String? = null,
    val error: String = "",
)

data class HostingDownload(val label: String, val url: String)

data class HostingUiModel(
    val status: HostingStatus,
    val statusLabel: String,
    val line: String,
    val showRequestButton: Boolean,
    val requestEnabled: Boolean,
    val requestLabel: String,
    val showDeclinedLine: Boolean,
    val downloads: List<HostingDownload>,
    /** A listener app never starts or stops a show. */
    val canStartShow: Boolean = false,
)

object HostingRules {
    const val EXPLAIN = "Hosting runs in the FREQ Studio app on a laptop."
    const val HOST_LINE = EXPLAIN
    const val REQUEST_BUTTON = "Request to host"
    const val SENDING = "Sending…"
    const val REQUEST_SENT = "Request sent. We will review it."
    const val WINDOWS_BUTTON = "Download FREQ Studio for Windows"
    const val CHROMEBOOK_BUTTON = "Get FREQ Studio for Chromebook"
    const val DECLINED_LINE = "Your hosting request was declined. You can keep listening and using FREQ."
    const val SIGN_IN_LINE = "Sign in to FREQ to request hosting."
    const val NETWORK_ERROR = "Could not reach FREQ. Try again."
    const val WINDOWS_URL =
        "https://github.com/TheMarkkBradonCollective/FREQ/releases/download/v1.4.20/FREQ-Studio-1.4.20-Setup.exe"
    const val CHROMEBOOK_URL = "https://freq.themarkkbrandoncollective.workers.dev/desk"

    fun statusFromWire(raw: String?): HostingStatus = HostingStatus.fromWire(raw)

    fun canRequest(status: HostingStatus): Boolean = status == HostingStatus.NOT_REQUESTED

    /** The request button is live only before the first request, while signed in, and not while a request runs. */
    fun canPressRequest(status: HostingStatus, inFlight: Boolean, signedIn: Boolean): Boolean =
        !inFlight && signedIn && canRequest(status)

    fun uiFor(
        status: HostingStatus,
        inFlight: Boolean = false,
        signedIn: Boolean = true,
    ): HostingUiModel {
        val showRequest = status == HostingStatus.NOT_REQUESTED || status == HostingStatus.PENDING
        val requestLabel = when {
            status == HostingStatus.PENDING -> REQUEST_SENT
            inFlight -> SENDING
            else -> REQUEST_BUTTON
        }
        val downloads = if (status == HostingStatus.APPROVED) {
            listOf(
                HostingDownload(WINDOWS_BUTTON, WINDOWS_URL),
                HostingDownload(CHROMEBOOK_BUTTON, CHROMEBOOK_URL),
            )
        } else {
            emptyList()
        }
        return HostingUiModel(
            status = status,
            statusLabel = status.label,
            line = EXPLAIN,
            showRequestButton = showRequest,
            requestEnabled = status == HostingStatus.NOT_REQUESTED && signedIn && !inFlight,
            requestLabel = requestLabel,
            showDeclinedLine = status == HostingStatus.DECLINED,
            downloads = downloads,
            canStartShow = false,
        )
    }
}

/** Tiny JSON reader for the known /api/hosting fields; avoids Android org.json in plain JVM tests. */
object HostingJson {
    private val cache = HashMap<String, Regex>()

    private fun fieldRegex(name: String): Regex = cache.getOrPut(name) {
        Regex("\"${Regex.escape(name)}\"\\s*:\\s*\"((?:\\\\.|[^\"\\\\])*)\"")
    }

    fun stringField(body: String, name: String): String? {
        val match = fieldRegex(name).find(body) ?: return null
        return unescape(match.groupValues[1])
    }

    private fun requestObject(body: String): String? {
        val match = Regex("\"request\"\\s*:\\s*\\{([^}]*)\\}").find(body) ?: return null
        return match.groupValues[1]
    }

    fun parseState(body: String, fallback: HostingState = HostingState()): HostingState {
        val statusRaw = stringField(body, "status")
        val status = if (statusRaw.isNullOrBlank()) fallback.status else HostingStatus.fromWire(statusRaw)
        val requestedAt = requestObject(body)?.let { stringField(it, "requestedAt") }
            ?: stringField(body, "requestedAt")
            ?: fallback.requestedAt
        return HostingState(
            status = status,
            requestedAt = requestedAt,
            error = stringField(body, "error").orEmpty(),
        )
    }

    private fun unescape(raw: String): String {
        if (!raw.contains('\\')) return raw
        val out = StringBuilder(raw.length)
        var i = 0
        while (i < raw.length) {
            val c = raw[i]
            if (c == '\\' && i + 1 < raw.length) {
                when (val next = raw[i + 1]) {
                    'n' -> out.append('\n')
                    'r' -> out.append('\r')
                    't' -> out.append('\t')
                    '"', '\\', '/' -> out.append(next)
                    'u' -> {
                        if (i + 5 < raw.length) {
                            val code = raw.substring(i + 2, i + 6).toIntOrNull(16)
                            if (code != null) {
                                out.append(code.toChar())
                                i += 6
                                continue
                            }
                        }
                        out.append(next)
                    }
                    else -> out.append(next)
                }
                i += 2
            } else {
                out.append(c)
                i += 1
            }
        }
        return out.toString()
    }
}
