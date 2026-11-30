package com.imake.mes.sync

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class OutboxTest {
    @Test
    fun ordersDependenciesBeforeDependents() {
        val events = listOf(
            OutboxEvent("b", 2, listOf("a")),
            OutboxEvent("a", 1, emptyList()),
            OutboxEvent("c", 3, listOf("b")),
        )
        assertEquals(listOf("a", "b", "c"), orderForSync(events).map { it.eventId })
    }

    @Test
    fun mapsServerResultsOntoVisibleStates() {
        assertEquals(OutboxStatus.SYNCED, OutboxStateMachine.next(OutboxStatus.SYNCING, "duplicate"))
        assertEquals(OutboxStatus.CONFLICT, OutboxStateMachine.next(OutboxStatus.SYNCING, "quarantined"))
        assertEquals(OutboxStatus.PENDING, OutboxStateMachine.next(OutboxStatus.SYNCING, "deferred"))
        assertEquals(OutboxStatus.FAILED, OutboxStateMachine.next(OutboxStatus.SYNCING, "rejected"))
    }
}
