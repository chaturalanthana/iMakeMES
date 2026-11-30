package com.imake.mes

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import com.imake.mes.ui.theme.IMakeTokens

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { IMakeTheme { OperatorApp() } }
    }
}

@Composable
fun IMakeTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = lightColorScheme(
            primary = IMakeTokens.Brand,
            background = IMakeTokens.Bg,
            surface = IMakeTokens.Surface,
            onSurface = IMakeTokens.Ink,
            error = IMakeTokens.Danger,
        ),
        content = content,
    )
}
