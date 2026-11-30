package com.imake.mes.ui

import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.imake.mes.data.FormDirection
import com.imake.mes.data.OperatorFormField
import com.imake.mes.data.OperatorMachineContext
import com.imake.mes.data.WorkOrderSummary
import com.imake.mes.ui.theme.IMakeTokens

@Composable
fun OperatorFormScreen(
    context: OperatorMachineContext,
    workOrder: WorkOrderSummary,
    direction: FormDirection,
    onBack: () -> Unit,
    onSubmitted: () -> Unit,
) {
    val fields = if (direction == FormDirection.In) context.inForm else context.outForm
    val values = remember(direction, context.machine.code, workOrder.id) {
        mutableStateMapOf<String, String>().apply {
            fields.forEach { put(it.key, "") }
        }
    }
    val title = if (direction == FormDirection.In) "IN form" else "OUT form"

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 24.dp, vertical = 24.dp),
    ) {
        Text(
            text = context.workstation.name,
            color = IMakeTokens.Ink,
            fontSize = 24.sp,
            fontWeight = FontWeight.Bold,
        )
        Text(
            text = "$title · ${workOrder.number} · ${context.machine.code}",
            color = IMakeTokens.Muted,
            fontSize = 15.sp,
            modifier = Modifier.padding(top = 4.dp, bottom = 16.dp),
        )

        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (fields.isEmpty()) {
                Text(
                    text = "No fields configured for this $title.",
                    color = IMakeTokens.Muted,
                    fontSize = 16.sp,
                )
            } else {
                fields.forEach { field ->
                    FormFieldInput(
                        field = field,
                        value = values[field.key].orEmpty(),
                        onChange = { values[field.key] = it },
                    )
                }
            }
        }

        Spacer(Modifier.height(16.dp))

        Button(
            onClick = onSubmitted,
            modifier = Modifier
                .fillMaxWidth()
                .height(72.dp),
            shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.buttonColors(containerColor = IMakeTokens.Brand),
        ) {
            Text("Submit", fontSize = 22.sp, fontWeight = FontWeight.Bold)
        }

        Spacer(Modifier.height(10.dp))

        OutlinedButton(
            onClick = onBack,
            modifier = Modifier
                .fillMaxWidth()
                .height(56.dp),
            shape = RoundedCornerShape(12.dp),
        ) {
            Text("Back to IN / OUT", fontSize = 16.sp)
        }
    }
}

@Composable
private fun FormFieldInput(
    field: OperatorFormField,
    value: String,
    onChange: (String) -> Unit,
) {
    val suffix = buildString {
        if (field.required) append(" *")
        if (!field.uom.isNullOrBlank()) append(" (${field.uom})")
    }
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        modifier = Modifier.fillMaxWidth(),
        label = { Text(field.label + suffix) },
        singleLine = field.type != "text",
        supportingText = if (field.options.isNotEmpty()) {
            { Text(field.options.joinToString(" · ") { it.label }) }
        } else {
            null
        },
    )
}
