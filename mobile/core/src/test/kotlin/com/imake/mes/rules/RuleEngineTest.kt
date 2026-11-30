package com.imake.mes.rules

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class RuleEngineTest {
    @Test
    fun matchesSharedConformanceVectors() {
        val text = javaClass.classLoader.getResource("conformance.json")!!.readText()
        val vectors = Json.parseToJsonElement(text) as kotlinx.serialization.json.JsonArray
        for (vector in vectors) {
            val obj = vector.jsonObject
            val expr = obj.getValue("expr").jsonObject
            val ctx = obj.getValue("ctx").jsonObject
            val fields = ctx.getValue("fields").jsonObject.mapValues { (_, value) -> value.jsonPrimitive.contentOrNull }
            val choices = ctx["choices"]?.jsonObject?.mapValues { (_, table) ->
                table.jsonObject.mapValues { (_, item) -> item.jsonPrimitive.content }
            } ?: emptyMap()
            val error = obj["error"]?.jsonPrimitive?.contentOrNull
            if (error != null) {
                val thrown = assertThrows<RuleError> { RuleEngine.evaluate(expr, fields, choices) }
                assertEquals(error, thrown.code, obj.getValue("name").jsonPrimitive.content)
            } else {
                val expected = obj.getValue("result")
                val actual = RuleEngine.evaluate(expr, fields, choices)
                val want = if (expected.jsonPrimitive.booleanOrNull != null) expected.jsonPrimitive.booleanOrNull else expected.jsonPrimitive.content
                assertEquals(want, actual, obj.getValue("name").jsonPrimitive.content)
            }
        }
    }
}
