package org.toloba.jamman.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.toloba.jamman.data.model.TolobaEvent
import org.toloba.jamman.ui.theme.EmeraldDeep

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ThaalBookingScreen(
    event: TolobaEvent?,
    isAdmin: Boolean,
    onBook: (String, Boolean) -> Unit,
    onProceedPayment: () -> Unit,
    onBack: () -> Unit
) {
    var beneficiaryName by remember { mutableStateOf("") }
    var forUnregistered by remember { mutableStateOf(false) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Book a Thaal") },
                navigationIcon = { TextButton(onClick = onBack) { Text("Back", color = MaterialTheme.colorScheme.onPrimary) } },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = EmeraldDeep, titleContentColor = MaterialTheme.colorScheme.onPrimary)
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .padding(padding)
                .fillMaxSize()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            event?.let {
                Text("${it.name} · INR ${it.thaalPriceInr.toInt()} per Thaal", style = MaterialTheme.typography.titleMedium)
                Text("Next automatic Thaal number: #${it.nextThaalNumber} (8 guest slots unlocked after payment approval)")
            }
            OutlinedTextField(
                value = beneficiaryName,
                onValueChange = { beneficiaryName = it },
                label = { Text("Beneficiary full name (self or another person)") },
                modifier = Modifier.fillMaxWidth()
            )
            if (isAdmin) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Checkbox(checked = forUnregistered, onCheckedChange = { forUnregistered = it })
                    Text("Booking for unregistered beneficiary (Admin-managed)", modifier = Modifier.padding(top = 12.dp))
                }
            }
            Button(
                onClick = { onBook(beneficiaryName, forUnregistered) },
                enabled = beneficiaryName.trim().length >= 2,
                modifier = Modifier.fillMaxWidth(),
                colors = ButtonDefaults.buttonColors(containerColor = EmeraldDeep)
            ) {
                Text("Reserve Thaal")
            }
            OutlinedButton(onClick = onProceedPayment, modifier = Modifier.fillMaxWidth()) {
                Text("Proceed to UPI Payment")
            }
        }
    }
}
