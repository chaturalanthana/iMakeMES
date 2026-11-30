package com.imake.mes.rules

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Instant

class RuleError(val code: String, message: String) : RuntimeException(message)

object RuleEngine {
    private const val MAX_DEPTH = 12
    private const val MAX_NODES = 200

    fun evaluate(expr: JsonObject, fields: Map<String, String?>, choices: Map<String, Map<String, String>> = emptyMap()): Any? {
        var nodes = 0
        fun walk(node: JsonObject, depth: Int): Any? {
            nodes += 1
            if (nodes > MAX_NODES) throw RuleError("LIMIT", "Rule is too large")
            if (depth > MAX_DEPTH) throw RuleError("LIMIT", "Rule is too deep")
            val op = node.str("op")
            val args = node.arr("args")
            return when (op) {
                "lit" -> literal(node["value"])
                "ref" -> coerce(fields[node.str("field")])
                "add", "sub", "mul", "div" -> arith(op, args.map { asDecimal(walk(it, depth + 1), op) })
                "neg" -> asDecimal(walk(one(args), depth + 1), "neg").negate()
                "round" -> {
                    val (value, scale) = pair(args)
                    asDecimal(walk(value, depth + 1), "round").setScale(asDecimal(walk(scale, depth + 1), "round").toInt(), RoundingMode.HALF_UP)
                }
                "min" -> args.map { asDecimal(walk(it, depth + 1), "min") }.reduce { a, b -> a.min(b) }
                "max" -> args.map { asDecimal(walk(it, depth + 1), "max") }.reduce { a, b -> a.max(b) }
                "eq", "ne", "lt", "le", "gt", "ge" -> {
                    val (left, right) = pair(args)
                    compare(op, walk(left, depth + 1), walk(right, depth + 1))
                }
                "and" -> args.all { walk(it, depth + 1) == true }
                "or" -> args.any { walk(it, depth + 1) == true }
                "not" -> walk(one(args), depth + 1) != true
                "if" -> {
                    val test = args[0]
                    val yes = args[1]
                    val no = args[2]
                    walk(if (walk(test, depth + 1) == true) yes else no, depth + 1)
                }
                "in" -> {
                    val needle = canonical(walk(args[0], depth + 1))
                    args[1].arr("args").any { canonical(walk(it, depth + 1)) == needle }
                }
                "dateDiffDays" -> {
                    val from = Instant.parse(walk(args[0], depth + 1).toString())
                    val to = Instant.parse(walk(args[1], depth + 1).toString())
                    BigDecimal.valueOf((to.epochSecond - from.epochSecond) / 86_400)
                }
                "choice" -> choices[node.str("field")]?.get(canonical(walk(one(args), depth + 1)))
                "list" -> null
                else -> throw RuleError("OP", "Unsupported op $op")
            }
        }
        val value = walk(expr, 1)
        return if (value is BigDecimal) value.stripTrailingZeros().toPlainString() else value
    }

    private fun literal(value: JsonElement?): Any? {
        val primitive = value as? JsonPrimitive ?: return null
        primitive.booleanOrNull?.let { return it }
        val text = primitive.contentOrNull ?: return null
        return if (text.matches(Regex("-?\\d+(\\.\\d+)?"))) BigDecimal(text) else text
    }

    private fun coerce(raw: String?): Any? {
        if (raw == null) return null
        return if (raw.matches(Regex("-?\\d+(\\.\\d+)?"))) BigDecimal(raw) else raw
    }

    private fun arith(op: String, values: List<BigDecimal>): BigDecimal {
        return values.drop(1).fold(values.first()) { left, right ->
            when (op) {
                "add" -> left.add(right)
                "sub" -> left.subtract(right)
                "mul" -> left.multiply(right)
                else -> {
                    if (right.compareTo(BigDecimal.ZERO) == 0) throw RuleError("DIV_ZERO", "Division by zero")
                    left.divide(right, 12, RoundingMode.HALF_UP).stripTrailingZeros()
                }
            }
        }
    }

    private fun asDecimal(value: Any?, op: String): BigDecimal = when (value) {
        is BigDecimal -> value
        is String -> BigDecimal(value)
        else -> throw RuleError("TYPE", "$op expects a number")
    }

    private fun compare(op: String, left: Any?, right: Any?): Boolean {
        if (left is BigDecimal && right is BigDecimal) {
            val n = left.compareTo(right)
            return when (op) {
                "eq" -> n == 0
                "ne" -> n != 0
                "lt" -> n < 0
                "le" -> n <= 0
                "gt" -> n > 0
                else -> n >= 0
            }
        }
        val same = canonical(left) == canonical(right)
        return when (op) {
            "eq" -> same
            "ne" -> !same
            else -> throw RuleError("TYPE", "$op expects numbers")
        }
    }

    private fun canonical(value: Any?): String = when (value) {
        is BigDecimal -> value.stripTrailingZeros().toPlainString()
        null -> "null"
        else -> value.toString()
    }

    private fun pair(args: List<JsonObject>) = args[0] to args[1]
    private fun one(args: List<JsonObject>) = args[0]
}

private fun JsonObject.str(key: String) = (this[key] as? JsonPrimitive)?.contentOrNull ?: ""
private fun JsonObject.arr(key: String): List<JsonObject> {
    val array = this[key] as? JsonArray ?: return emptyList()
    return array.map { it as JsonObject }
}
