package com.imake.mes

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.imake.mes.data.FormDirection
import com.imake.mes.data.MesApi
import com.imake.mes.data.OperatorMachineContext
import com.imake.mes.data.WorkOrderSummary
import com.imake.mes.ui.ApiSettingsScreen
import com.imake.mes.ui.DirectionSelectScreen
import com.imake.mes.ui.OperatorFormScreen
import com.imake.mes.ui.WorkOrderSelectScreen
import com.imake.mes.ui.scan.MachineQrScanScreen
import com.imake.mes.ui.theme.IMakeTokens

private sealed interface OperatorPhase {
    data object ScanMachine : OperatorPhase
    data object ApiSettings : OperatorPhase
    data class Resolving(val machineCode: String) : OperatorPhase
    data class ResolveFailed(val machineCode: String, val message: String) : OperatorPhase
    data class SelectWorkOrder(val context: OperatorMachineContext) : OperatorPhase
    data class SelectDirection(
        val context: OperatorMachineContext,
        val workOrder: WorkOrderSummary,
    ) : OperatorPhase
    data class FillForm(
        val context: OperatorMachineContext,
        val workOrder: WorkOrderSummary,
        val direction: FormDirection,
    ) : OperatorPhase
}

@Composable
fun OperatorApp() {
    var phase by remember { mutableStateOf<OperatorPhase>(OperatorPhase.ScanMachine) }
    var inCount by remember { mutableIntStateOf(0) }
    var outCount by remember { mutableIntStateOf(0) }

    fun resetSessionCounts() {
        inCount = 0
        outCount = 0
    }

    when (val current = phase) {
        OperatorPhase.ScanMachine -> {
            MachineQrScanScreen(
                apiBaseUrl = MesApi.baseUrl,
                onOpenSettings = { phase = OperatorPhase.ApiSettings },
                onMachineDetected = { code ->
                    resetSessionCounts()
                    phase = OperatorPhase.Resolving(code)
                },
            )
        }

        OperatorPhase.ApiSettings -> {
            ApiSettingsScreen(
                onBack = { phase = OperatorPhase.ScanMachine },
            )
        }

        is OperatorPhase.Resolving -> {
            ResolveMachineEffect(
                machineCode = current.machineCode,
                onResolved = { phase = OperatorPhase.SelectWorkOrder(it) },
                onFailed = { message ->
                    phase = OperatorPhase.ResolveFailed(current.machineCode, message)
                },
            )
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    CircularProgressIndicator(color = IMakeTokens.Brand)
                    Text(
                        text = "Connecting to workstation…",
                        modifier = Modifier.padding(top = 16.dp),
                        color = IMakeTokens.Ink,
                        fontSize = 18.sp,
                    )
                    Text(
                        text = current.machineCode,
                        color = IMakeTokens.Muted,
                        fontSize = 14.sp,
                    )
                }
            }
        }

        is OperatorPhase.ResolveFailed -> {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(24.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    text = "Workstation not found",
                    color = IMakeTokens.Ink,
                    fontSize = 24.sp,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = current.message,
                    color = IMakeTokens.Danger,
                    fontSize = 16.sp,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.padding(top = 12.dp, bottom = 8.dp),
                )
                Text(
                    text = "Open the machine QR in Studio once so it can link to its workstation.",
                    color = IMakeTokens.Muted,
                    fontSize = 14.sp,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.padding(bottom = 8.dp),
                )
                Text(
                    text = current.machineCode,
                    color = IMakeTokens.Muted,
                    fontSize = 14.sp,
                    modifier = Modifier.padding(bottom = 24.dp),
                )
                Button(
                    onClick = {
                        resetSessionCounts()
                        phase = OperatorPhase.ScanMachine
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(72.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = IMakeTokens.Brand),
                ) {
                    Text("Scan again", fontSize = 20.sp, fontWeight = FontWeight.Bold)
                }
            }
        }

        is OperatorPhase.SelectWorkOrder -> {
            WorkOrderSelectScreen(
                context = current.context,
                onSelected = { workOrder ->
                    phase = OperatorPhase.SelectDirection(current.context, workOrder)
                },
                onRescan = {
                    resetSessionCounts()
                    phase = OperatorPhase.ScanMachine
                },
            )
        }

        is OperatorPhase.SelectDirection -> {
            DirectionSelectScreen(
                context = current.context,
                workOrder = current.workOrder,
                inCount = inCount,
                outCount = outCount,
                onSelect = { direction ->
                    phase = OperatorPhase.FillForm(current.context, current.workOrder, direction)
                },
                onChangeWorkOrder = { phase = OperatorPhase.SelectWorkOrder(current.context) },
                onExitMachine = {
                    resetSessionCounts()
                    phase = OperatorPhase.ScanMachine
                },
            )
        }

        is OperatorPhase.FillForm -> {
            OperatorFormScreen(
                context = current.context,
                workOrder = current.workOrder,
                direction = current.direction,
                onBack = {
                    phase = OperatorPhase.SelectDirection(current.context, current.workOrder)
                },
                onSubmitted = {
                    when (current.direction) {
                        FormDirection.In -> inCount += 1
                        FormDirection.Out -> outCount += 1
                    }
                    phase = OperatorPhase.SelectDirection(current.context, current.workOrder)
                },
            )
        }
    }
}

@Composable
private fun ResolveMachineEffect(
    machineCode: String,
    onResolved: (OperatorMachineContext) -> Unit,
    onFailed: (String) -> Unit,
) {
    LaunchedEffect(machineCode) {
        try {
            onResolved(MesApi.resolveMachine(machineCode))
        } catch (error: Exception) {
            onFailed(error.message ?: "Could not resolve machine")
        }
    }
}
