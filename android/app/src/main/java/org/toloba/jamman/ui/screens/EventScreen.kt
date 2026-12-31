package org.toloba.jamman.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.toloba.jamman.data.model.TolobaEvent
import org.toloba.jamman.ui.theme.EmeraldDeep

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EventScreen(
    events: List<TolobaEvent>,
    isAdmin: Boolean,
    onSelectEvent: (String) -> Unit,
    onBack: () -> Unit
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Monthly Events") },
                navigationIcon = { TextButton(onClick = onBack) { Text("Back", color = MaterialTheme.colorScheme.onPrimary) } },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = EmeraldDeep, titleContentColor = MaterialTheme.colorScheme.onPrimary)
            )
        }
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .padding(padding)
                .fillMaxSize()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            items(events, key = { it.eventId }) { ev ->
                OutlinedCard(modifier = Modifier.fillMaxWidth().clickable { onSelectEvent(ev.eventId) }) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(ev.name, style = MaterialTheme.typography.titleMedium, color = EmeraldDeep)
                        Text("${ev.eventDate} · ${ev.eventTime}", style = MaterialTheme.typography.bodyMedium)
                        Text("${ev.venue} · INR ${ev.thaalPriceInr.toInt()} · ${ev.status.name}", style = MaterialTheme.typography.labelMedium)
                        if (isAdmin) {
                            Text("Next auto Thaal #: ${ev.nextThaalNumber}", style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
            }
        }
    }
}
