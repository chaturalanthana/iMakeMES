package com.imake.mes.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

object MesApi {
    @Volatile
    var baseUrl: String = ApiSettings.DEFAULT_BASE_URL
        private set

    var email: String = "operator@imake.local"
    var password: String = "Operator123!"

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
        explicitNulls = false
    }
    private val mediaType = "application/json; charset=utf-8".toMediaType()
    private val client = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    @Volatile
    private var token: String? = null

    fun setBaseUrl(url: String) {
        val normalized = ApiSettings.normalizeBaseUrl(url) ?: url.trim().trimEnd('/')
        if (normalized != baseUrl) {
            baseUrl = normalized
            clearSession()
        } else {
            baseUrl = normalized
        }
    }

    suspend fun ping(): Boolean = withContext(Dispatchers.IO) {
        val request = Request.Builder()
            .url("$baseUrl/healthz")
            .get()
            .build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                throw IllegalStateException("Health check failed (${response.code})")
            }
            true
        }
    }

    suspend fun ensureSession(): String = withContext(Dispatchers.IO) {
        token?.let { return@withContext it }
        val payload = json.encodeToString(LoginRequest(email = email, password = password))
        val request = Request.Builder()
            .url("$baseUrl/v1/session")
            .post(payload.toRequestBody(mediaType))
            .build()
        client.newCall(request).execute().use { response ->
            val text = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw IllegalStateException(parseError(text, response.code))
            }
            val session = json.decodeFromString(SessionResponse.serializer(), text)
            token = session.token
            session.token
        }
    }

    suspend fun resolveMachine(code: String): OperatorMachineContext = withContext(Dispatchers.IO) {
        authorizedGet(
            "/v1/operator/machines/${URLEncoder.encode(code, Charsets.UTF_8.name())}",
            OperatorMachineContext.serializer(),
        )
    }

    suspend fun listOpenWorkOrders(productGroupId: String? = null): List<WorkOrderSummary> =
        withContext(Dispatchers.IO) {
            val response = authorizedGet("/v1/work-orders?limit=100&offset=0", WorkOrderListResponse.serializer())
            val openStatuses = setOf("released", "in_production")
            val open = response.items.filter { it.status in openStatuses }
            if (productGroupId.isNullOrBlank()) return@withContext open
            val matched = open.filter { it.productGroupId == productGroupId }
            if (matched.isNotEmpty()) matched else open
        }

    fun clearSession() {
        token = null
    }

    private suspend fun <T> authorizedGet(
        path: String,
        deserializer: kotlinx.serialization.DeserializationStrategy<T>,
    ): T {
        fun call(auth: String) = Request.Builder()
            .url("$baseUrl$path")
            .header("Authorization", "Bearer $auth")
            .get()
            .build()

        var auth = ensureSession()
        return client.newCall(call(auth)).execute().use { response ->
            val text = response.body?.string().orEmpty()
            if (response.code == 401) {
                token = null
                auth = ensureSession()
                return client.newCall(call(auth)).execute().use { second ->
                    val secondText = second.body?.string().orEmpty()
                    if (!second.isSuccessful) {
                        throw IllegalStateException(parseError(secondText, second.code))
                    }
                    json.decodeFromString(deserializer, secondText)
                }
            }
            if (!response.isSuccessful) {
                throw IllegalStateException(parseError(text, response.code))
            }
            json.decodeFromString(deserializer, text)
        }
    }

    private fun parseError(body: String, code: Int): String {
        return try {
            json.decodeFromString(ErrorBody.serializer(), body).message
                ?.takeIf { it.isNotBlank() }
                ?: "Request failed ($code)"
        } catch (_: Exception) {
            "Request failed ($code)"
        }
    }
}

@Serializable
private data class LoginRequest(val email: String, val password: String)

@Serializable
private data class ErrorBody(val message: String? = null)
