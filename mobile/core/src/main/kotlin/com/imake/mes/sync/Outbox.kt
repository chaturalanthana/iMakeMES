package com.imake.mes.sync

enum class OutboxStatus { PENDING, SYNCING, SYNCED, CONFLICT, FAILED }

object OutboxStateMachine {
    fun next(current: OutboxStatus, result: String): OutboxStatus = when (result) {
        "accepted", "duplicate" -> OutboxStatus.SYNCED
        "quarantined" -> OutboxStatus.CONFLICT
        "deferred" -> OutboxStatus.PENDING
        "rejected" -> OutboxStatus.FAILED
        "syncing" -> if (current == OutboxStatus.PENDING || current == OutboxStatus.FAILED) OutboxStatus.SYNCING else current
        else -> current
    }
}

data class OutboxEvent(val eventId: String, val localSequence: Long, val dependsOn: List<String>)

fun orderForSync(events: List<OutboxEvent>): List<OutboxEvent> {
    val pending = events.sortedBy { it.localSequence }.toMutableList()
    val done = mutableSetOf<String>()
    val ordered = mutableListOf<OutboxEvent>()
    var guard = 0
    while (pending.isNotEmpty() && guard < events.size * events.size + 1) {
        guard += 1
        val ready = pending.indexOfFirst { event -> event.dependsOn.all { it in done || pending.none { row -> row.eventId == it } } }
        val index = if (ready >= 0) ready else 0
        val next = pending.removeAt(index)
        ordered += next
        done += next.eventId
    }
    return ordered
}
