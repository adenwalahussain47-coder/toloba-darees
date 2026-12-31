package org.toloba.jamman.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import org.toloba.jamman.ui.theme.EmeraldDeep
import org.toloba.jamman.ui.theme.GoldBright

@Composable
fun SplashScreen(isLoading: Boolean, onContinue: () -> Unit) {
    LaunchedEffect(isLoading) {
        if (!isLoading) {
            delay(450)
            onContinue()
        }
    }
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(EmeraldDeep),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(
                text = "TOLOBA",
                style = MaterialTheme.typography.headlineLarge,
                color = GoldBright
            )
            Text(
                text = "Dares & Jamman · 16th Night",
                style = MaterialTheme.typography.bodyMedium,
                color = Color.White.copy(alpha = 0.85f)
            )
            Spacer(Modifier.height(20.dp))
            if (isLoading) {
                CircularProgressIndicator(color = GoldBright, strokeWidth = 2.dp)
            }
        }
    }
}
