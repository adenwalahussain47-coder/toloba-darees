package org.toloba.jamman.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.toloba.jamman.data.model.AttendanceStatus
import org.toloba.jamman.data.model.GuestSlot
import org.toloba.jamman.data.repository.WhatsAppInviteService
import org.toloba.jamman.ui.theme.EmeraldDeep

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AttendanceScreen(
    eventId: String,
    slots: List<GuestSlot>,
    onBack: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val whatsappService = WhatsAppInviteService()

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Attendance & WhatsApp") },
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
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            items(slots, key = { "${it.thaalId}_${it.slotNumber}" }) { slot ->
                OutlinedCard(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Slot ${slot.slotNumber} · ${slot.memberName}", style = MaterialTheme.typography.titleMedium)
                        Text("Status: ${slot.attendanceStatus.name}", style = MaterialTheme.typography.labelMedium)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = {
                                    scope.launch {
                                        whatsappService.sendInviteOrFallback(context, eventId, slot.thaalId, slot.slotNumber, manualConfirmationNotice = false)
                                    }
                                },
                                colors = ButtonDefaults.buttonColors(containerColor = EmeraldDeep)
                            ) { Text("Send WhatsApp Invite") }
                            if (slot.attendanceStatus == AttendanceStatus.CONFIRMED_MANUAL) {
                                OutlinedButton(
                                    onClick = {
                                        scope.launch {
                                            whatsappService.sendInviteOrFallback(context, eventId, slot.thaalId, slot.slotNumber, manualConfirmationNotice = true)
                                        }
                                    }
                                ) { Text("Send Confirmation Info") }
                            }
                        }
                    }
                }
            }
        }
    }
}
