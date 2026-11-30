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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.imake.mes.data.ApiSettings
import com.imake.mes.data.MesApi
import com.imake.mes.ui.theme.IMakeTokens
import kotlinx.coroutines.launch

@Composable
fun ApiSettingsScreen(
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var url by remember { mutableStateOf(ApiSettings.load(context)) }
    var message by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp)
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(
            text = "API server",
            color = IMakeTokens.Ink,
            fontSize = 28.sp,
            fontWeight = FontWeight.Bold,
        )
        Text(
            text = "Set the MES API host and port. Example: http://192.168.1.20:3201",
            color = IMakeTokens.Muted,
            fontSize = 15.sp,
        )

        OutlinedTextField(
            value = url,
            onValueChange = {
                url = it
                error = null
                message = null
            },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            label = { Text("API URL") },
            placeholder = { Text("http://192.168.1.20:3201") },
            supportingText = {
                Text("IP or hostname with port. http:// is added if missing.")
            },
        )

        if (error != null) {
            Text(error.orEmpty(), color = IMakeTokens.Danger, fontSize = 14.sp)
        }
        if (message != null) {
            Text(message.orEmpty(), color = IMakeTokens.Brand, fontSize = 14.sp)
        }

        Button(
            onClick = {
                busy = true
                error = null
                message = null
                try {
                    val saved = ApiSettings.save(context, url)
                    url = saved
                    message = "Saved $saved"
                } catch (ex: Exception) {
                    error = ex.message ?: "Could not save URL"
                } finally {
                    busy = false
                }
            },
            enabled = !busy,
            modifier = Modifier
                .fillMaxWidth()
                .height(64.dp),
            shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.buttonColors(containerColor = IMakeTokens.Brand),
        ) {
            Text("Save", fontSize = 20.sp, fontWeight = FontWeight.Bold)
        }

        Button(
            onClick = {
                busy = true
                error = null
                message = null
                scope.launch {
                    try {
                        val saved = ApiSettings.save(context, url)
                        url = saved
                        val ok = MesApi.ping()
                        message = if (ok) "Connected to $saved" else "No response from $saved"
                    } catch (ex: Exception) {
                        error = ex.message ?: "Connection failed"
                    } finally {
                        busy = false
                    }
                }
            },
            enabled = !busy,
            modifier = Modifier
                .fillMaxWidth()
                .height(64.dp),
            shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.buttonColors(containerColor = IMakeTokens.Accent),
        ) {
            Text(if (busy) "Testing…" else "Save & test", fontSize = 18.sp, fontWeight = FontWeight.Bold)
        }

        OutlinedButton(
            onClick = {
                url = ApiSettings.DEFAULT_BASE_URL
                error = null
                message = null
            },
            enabled = !busy,
            modifier = Modifier
                .fillMaxWidth()
                .height(56.dp),
            shape = RoundedCornerShape(12.dp),
        ) {
            Text("Use localhost default", fontSize = 16.sp)
        }

        Spacer(Modifier.height(8.dp))

        OutlinedButton(
            onClick = onBack,
            enabled = !busy,
            modifier = Modifier
                .fillMaxWidth()
                .height(56.dp),
            shape = RoundedCornerShape(12.dp),
        ) {
            Text("Back to scanner", fontSize = 16.sp)
        }
    }
}
