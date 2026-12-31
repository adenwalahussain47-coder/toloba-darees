package org.toloba.jamman.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import org.toloba.jamman.data.model.UserProfile
import org.toloba.jamman.data.repository.ReportCsvExporter
import org.toloba.jamman.ui.theme.EmeraldDeep

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileSettingsScreen(
    profile: UserProfile?,
    onSignOut: () -> Unit,
    onBack: () -> Unit
) {
    val context = LocalContext.current
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Profile & Reports") },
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
            OutlinedCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(profile?.displayName.orEmpty(), style = MaterialTheme.typography.titleMedium)
                    Text("Role: ${profile?.role?.name ?: "-"}", style = MaterialTheme.typography.bodyMedium)
                    Text("Email: ${profile?.email.orEmpty()}", style = MaterialTheme.typography.labelMedium)
                    Text("Member ID: ${profile?.memberId?.ifBlank { "Pending assignment" } ?: "-"}", style = MaterialTheme.typography.labelMedium)
                }
            }
            OutlinedButton(
                onClick = {
                    ReportCsvExporter.shareCsvReport(
                        context = context,
                        fileName = "toloba_summary.csv",
                        headers = listOf("Field", "Value"),
                        rows = listOf(listOf("Member", profile?.displayName.orEmpty()), listOf("Role", profile?.role?.name.orEmpty()))
                    )
                },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Export CSV Report")
            }
            Button(
                onClick = onSignOut,
                modifier = Modifier.fillMaxWidth(),
                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error)
            ) {
                Text("Sign Out")
            }
        }
    }
}
