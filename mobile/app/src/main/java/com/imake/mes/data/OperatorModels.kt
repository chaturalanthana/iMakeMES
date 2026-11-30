package com.imake.mes.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

@Serializable
data class SessionResponse(
    val token: String,
    val user: SessionUser,
)

@Serializable
data class SessionUser(
    val id: String,
    val name: String,
    val email: String,
)

@Serializable
data class OperatorMachineContext(
    val machine: OperatorMachine,
    val workstation: OperatorWorkstation,
    val productGroupId: String,
    val inFormActive: Boolean = true,
    val outFormActive: Boolean = true,
    val inForm: List<OperatorFormField> = emptyList(),
    val outForm: List<OperatorFormField> = emptyList(),
)

@Serializable
data class OperatorMachine(
    val id: String,
    val code: String,
    val name: String,
    val description: String = "",
)

@Serializable
data class OperatorWorkstation(
    val code: String,
    val name: String,
    val description: String = "",
    val uom: String = "",
    val uomConversions: List<JsonElement> = emptyList(),
    val warehouseIds: List<String> = emptyList(),
    val qcGates: List<JsonElement> = emptyList(),
)

@Serializable
data class OperatorFormField(
    val id: String,
    val key: String,
    val label: String,
    val type: String,
    val required: Boolean = false,
    val uom: String? = null,
    val options: List<OperatorFieldOption> = emptyList(),
)

@Serializable
data class OperatorFieldOption(
    val value: String,
    val label: String,
)

enum class FormDirection {
    In,
    Out,
}

@Serializable
data class WorkOrderListResponse(
    val items: List<WorkOrderSummary> = emptyList(),
)

@Serializable
data class WorkOrderSummary(
    val id: String,
    val number: String,
    val source: String = "",
    val productCode: String = "",
    val productName: String = "",
    val productGroupId: String? = null,
    val qty: String = "",
    val uom: String = "",
    val status: String = "",
    val factoryCode: String = "",
)
