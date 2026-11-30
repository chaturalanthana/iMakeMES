package com.imake.mes.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.OutlinedButton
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
import com.imake.mes.data.MesApi
import com.imake.mes.data.OperatorMachineContext
import com.imake.mes.data.WorkOrderSummary
import com.imake.mes.ui.theme.IMakeTokens

@Composable
fun WorkOrderSelectScreen(
    context: OperatorMachineContext,
    onSelected: (WorkOrderSummary) -> Unit,
    onRescan: () -> Unit,
) {
    var reloadToken by remember { mutableIntStateOf(0) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var orders by remember { mutableStateOf<List<WorkOrderSummary>>(emptyList()) }

    LaunchedEffect(context.productGroupId, context.machine.code, reloadToken) {
        loading = true
        error = null
        try {
            orders = MesApi.listOpenWorkOrders(context.productGroupId)
        } catch (ex: Exception) {
            error = ex.message ?: "Could not load work orders"
            orders = emptyList()
        } finally {
            loading = false
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 24.dp, vertical = 28.dp),
    ) {
        Text(
            text = "Select work order",
            color = IMakeTokens.Ink,
            fontSize = 28.sp,
            fontWeight = FontWeight.Bold,
        )
        Text(
            text = "${context.workstation.name.ifBlank { context.workstation.code }} · ${context.machine.code}",
            color = IMakeTokens.Muted,
            fontSize = 15.sp,
            modifier = Modifier.padding(top = 6.dp, bottom = 18.dp),
        )

        when {
            loading -> {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth(),
                    contentAlignment = Alignment.Center,
                ) {
                    CircularProgressIndicator(color = IMakeTokens.Brand)
                }
            }

            error != null -> {
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(
                        text = error.orEmpty(),
                        color = IMakeTokens.Danger,
                        fontSize = 16.sp,
                        textAlign = TextAlign.Center,
                    )
                    Spacer(Modifier.height(16.dp))
                    Button(
                        onClick = { reloadToken += 1 },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(64.dp),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = IMakeTokens.Brand),
                    ) {
                        Text("Retry", fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }

            orders.isEmpty() -> {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth(),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "No open work orders for this product group.",
                        color = IMakeTokens.Muted,
                        fontSize = 16.sp,
                        textAlign = TextAlign.Center,
                    )
                }
            }

            else -> {
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    orders.forEach { order ->
                        Button(
                            onClick = { onSelected(order) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(96.dp),
                            shape = RoundedCornerShape(16.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = IMakeTokens.Brand),
                        ) {
                            Column(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalAlignment = Alignment.Start,
                            ) {
                                Text(order.number, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                                Text(
                                    text = buildString {
                                        append(order.productCode.ifBlank { "Product" })
                                        if (order.qty.isNotBlank()) {
                                            append(" · ${order.qty}")
                                            if (order.uom.isNotBlank()) append(" ${order.uom}")
                                        }
                                        append(" · ${order.status}")
                                    },
                                    fontSize = 14.sp,
                                )
                            }
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(14.dp))

        OutlinedButton(
            onClick = onRescan,
            modifier = Modifier
                .fillMaxWidth()
                .height(56.dp),
            shape = RoundedCornerShape(12.dp),
        ) {
            Text("Exit machine", fontSize = 16.sp)
        }
    }
}
