package com.imake.mes.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.imake.mes.data.FormDirection
import com.imake.mes.data.OperatorMachineContext
import com.imake.mes.data.WorkOrderSummary
import com.imake.mes.ui.theme.IMakeTokens

@Composable
fun DirectionSelectScreen(
    context: OperatorMachineContext,
    workOrder: WorkOrderSummary,
    inCount: Int,
    outCount: Int,
    onSelect: (FormDirection) -> Unit,
    onChangeWorkOrder: () -> Unit,
    onExitMachine: () -> Unit,
) {
    val showIn = context.inFormActive
    val showOut = context.outFormActive
    val ws = context.workstation

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 24.dp, vertical = 28.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(
            text = ws.name.ifBlank { ws.code },
            color = IMakeTokens.Ink,
            fontSize = 28.sp,
            fontWeight = FontWeight.Bold,
        )
        Text(
            text = "Work order · ${workOrder.number}",
            color = IMakeTokens.Brand,
            fontSize = 18.sp,
            fontWeight = FontWeight.SemiBold,
        )
        Text(
            text = "Workstation · ${ws.code}",
            color = IMakeTokens.Muted,
            fontSize = 16.sp,
            fontWeight = FontWeight.Medium,
        )
        Text(
            text = buildString {
                append("Machine · ${context.machine.name} (${context.machine.code})")
                if (ws.uom.isNotBlank()) append("  ·  UOM ${ws.uom}")
            },
            color = IMakeTokens.Muted,
            fontSize = 15.sp,
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(IMakeTokens.Bg, RoundedCornerShape(16.dp))
                .padding(horizontal = 12.dp, vertical = 14.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            CountCard(
                label = "IN total",
                count = inCount,
                accent = IMakeTokens.Brand,
                modifier = Modifier.weight(1f),
            )
            CountCard(
                label = "OUT total",
                count = outCount,
                accent = IMakeTokens.Accent,
                modifier = Modifier.weight(1f),
            )
        }

        Text(
            text = "Select direction",
            color = IMakeTokens.Ink,
            fontSize = 18.sp,
            fontWeight = FontWeight.SemiBold,
        )

        if (!showIn && !showOut) {
            Text(
                text = "No IN or OUT form is enabled for this workstation.",
                color = IMakeTokens.Danger,
                fontSize = 16.sp,
            )
        }

        if (showIn) {
            Button(
                onClick = { onSelect(FormDirection.In) },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(104.dp),
                shape = RoundedCornerShape(18.dp),
                colors = ButtonDefaults.buttonColors(containerColor = IMakeTokens.Brand),
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("IN", fontSize = 34.sp, fontWeight = FontWeight.Bold)
                    Text("Submitted $inCount", fontSize = 14.sp)
                }
            }
        }

        if (showOut) {
            Button(
                onClick = { onSelect(FormDirection.Out) },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(104.dp),
                shape = RoundedCornerShape(18.dp),
                colors = ButtonDefaults.buttonColors(containerColor = IMakeTokens.Accent),
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("OUT", fontSize = 34.sp, fontWeight = FontWeight.Bold)
                    Text("Submitted $outCount", fontSize = 14.sp)
                }
            }
        }

        Spacer(Modifier.weight(1f))

        OutlinedButton(
            onClick = onChangeWorkOrder,
            modifier = Modifier
                .fillMaxWidth()
                .height(56.dp),
            shape = RoundedCornerShape(12.dp),
        ) {
            Text(
                text = "Change work order",
                fontSize = 16.sp,
                textAlign = TextAlign.Center,
            )
        }

        Button(
            onClick = onExitMachine,
            modifier = Modifier
                .fillMaxWidth()
                .height(64.dp),
            shape = RoundedCornerShape(12.dp),
            colors = ButtonDefaults.buttonColors(containerColor = IMakeTokens.Ink),
        ) {
            Text(
                text = "Exit machine",
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center,
            )
        }
    }
}

@Composable
private fun CountCard(
    label: String,
    count: Int,
    accent: Color,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .background(Color.White, RoundedCornerShape(12.dp))
            .padding(horizontal = 14.dp, vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(label, color = IMakeTokens.Muted, fontSize = 13.sp, fontWeight = FontWeight.Medium)
        Text(
            text = count.toString(),
            color = accent,
            fontSize = 36.sp,
            fontWeight = FontWeight.Bold,
        )
    }
}
