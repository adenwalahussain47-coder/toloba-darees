package org.toloba.jamman.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import org.toloba.jamman.data.repository.FirebaseModule
import org.toloba.jamman.ui.theme.EmeraldDeep
import org.toloba.jamman.ui.theme.GoldAntique

@Composable
fun LoginScreen(
    errorMessage: String?,
    onSignedIn: () -> Unit
) {
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var localError by remember { mutableStateOf<String?>(null) }
    var submitting by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text("TOLOBA", style = MaterialTheme.typography.headlineLarge, color = EmeraldDeep)
            Spacer(Modifier.height(6.dp))
            Text(
                "Sign in to book Thaals and manage guest allocations.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(Modifier.height(28.dp))

            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text("Email address") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = password,
                onValueChange = { password = it },
                label = { Text("Password") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            (localError ?: errorMessage)?.let { msg ->
                Spacer(Modifier.height(12.dp))
                Text(msg, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.labelMedium)
            }
            Spacer(Modifier.height(20.dp))
            Button(
                onClick = {
                    submitting = true
                    localError = null
                    scope.launch {
                        runCatching {
                            FirebaseModule.auth.signInWithEmailAndPassword(email.trim(), password).await()
                        }.onSuccess {
                            onSignedIn()
                        }.onFailure { err ->
                            localError = err.message ?: "Authentication failed."
                        }
                        submitting = false
                    }
                },
                enabled = !submitting && email.isNotBlank() && password.length >= 6,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp),
                colors = ButtonDefaults.buttonColors(containerColor = EmeraldDeep)
            ) {
                Text(if (submitting) "Signing in..." else "Sign In")
            }
            Spacer(Modifier.height(12.dp))
            Text(
                "Roles: Super Admin · Admin · Member",
                style = MaterialTheme.typography.labelMedium,
                color = GoldAntique
            )
        }
    }
}
