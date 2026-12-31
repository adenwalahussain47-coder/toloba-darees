package org.toloba.jamman.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.toloba.jamman.data.model.Thaal
import org.toloba.jamman.data.model.TolobaEvent
import org.toloba.jamman.data.model.UserProfile
import org.toloba.jamman.ui.navigation.Routes
import org.toloba.jamman.ui.theme.EmeraldDeep

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MemberDashboardScreen(
    profile: UserProfile?,
    activeEvent: TolobaEvent?,
    thaals: List<Thaal>,
    onNavigate: (String) -> Unit
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("TOLOBA") },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = EmeraldDeep,
                    titleContentColor = MaterialTheme.colorScheme.onPrimary
                )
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
            Text(
                text = "Salaam, ${profile?.displayName.orEmpty()}",
                style = MaterialTheme.typography.headlineSmall
            )
            activeEvent?.let { ev ->
                OutlinedCard(modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(ev.name, style = MaterialTheme.typography.titleMedium, color = EmeraldDeep)
                        Text("${ev.eventDate} · ${ev.eventTime} · ${ev.venue}", style = MaterialTheme.typography.bodyMedium)
                        Text("Thaal contribution: INR ${ev.thaalPriceInr.toInt()}", style = MaterialTheme.typography.labelMedium)
                    }
                }
            }
            Text("Your Thaals (${thaals.size})", style = MaterialTheme.typography.titleMedium)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = { onNavigate(Routes.BOOKING) }, modifier = Modifier.weight(1f), colors = ButtonDefaults.buttonColors(containerColor = EmeraldDeep)) {
                    Text("Book Thaal")
                }
                OutlinedButton(onClick = { onNavigate(Routes.GUESTS) }, modifier = Modifier.weight(1f)) {
                    Text("Guests")
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { onNavigate(Routes.PAYMENTS) }, modifier = Modifier.weight(1f)) {
                    Text("Payments")
                }
                OutlinedButton(onClick = { onNavigate(Routes.ATTENDANCE) }, modifier = Modifier.weight(1f)) {
                    Text("Attendance")
                }
                OutlinedButton(onClick = { onNavigate(Routes.PROFILE) }, modifier = Modifier.weight(1f)) {
                    Text("Profile")
                }
            }
        }
    }
}
