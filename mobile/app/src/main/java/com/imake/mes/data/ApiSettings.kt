package com.imake.mes.data

import android.content.Context

object ApiSettings {
    const val DEFAULT_BASE_URL = "http://127.0.0.1:3201"

    private const val PREFS = "imake_operator_settings"
    private const val KEY_BASE_URL = "api_base_url"

    fun load(context: Context): String {
        val raw = context.applicationContext
            .getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_BASE_URL, DEFAULT_BASE_URL)
            .orEmpty()
        return normalizeBaseUrl(raw) ?: DEFAULT_BASE_URL
    }

    fun save(context: Context, value: String): String {
        val normalized = normalizeBaseUrl(value)
            ?: throw IllegalArgumentException("Enter a valid URL like http://192.168.1.10:3201")
        context.applicationContext
            .getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_BASE_URL, normalized)
            .apply()
        MesApi.setBaseUrl(normalized)
        return normalized
    }

    fun normalizeBaseUrl(raw: String): String? {
        var value = raw.trim()
        if (value.isEmpty()) return null
        if (!value.contains("://")) {
            value = "http://$value"
        }
        value = value.trimEnd('/')
        val uri = runCatching { java.net.URI(value) }.getOrNull() ?: return null
        if (uri.host.isNullOrBlank()) return null
        val scheme = uri.scheme?.lowercase() ?: return null
        if (scheme != "http" && scheme != "https") return null
        val port = if (uri.port > 0) ":${uri.port}" else ""
        return "$scheme://${uri.host}$port"
    }
}
