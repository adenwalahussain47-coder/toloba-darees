package org.toloba.jamman.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.toloba.jamman.data.model.*
import org.toloba.jamman.ui.theme.EmeraldDeep
import org.toloba.jamman.ui.theme.StatusDanger

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GuestManagementScreen(
    thaal: Thaal?,
    slots: List<GuestSlot>,
    members: List<Member>,
    allocations: Map<String, MemberAllocationLock>,
    currentUid: String,
    isAdmin: Boolean,
    errorMessage: String?,
    onAllocate: (String, Int, Member) -> Unit,
    onRequestNewMember: (String, String) -> Unit,
    onBack: () -> Unit
) {
    var query by remember { mutableStateOf("") }
    var reqName by remember { mutableStateOf("") }
    var reqPhone by remember { mutableStateOf("") }

    val canEdit = isAdmin || (thaal != null && thaal.ownerUid == currentUid && thaal.paymentStatus == PaymentStatus.APPROVED)
    val nextEmptySlot = (1..8).firstOrNull { num -> slots.none { it.slotNumber == num } } ?: 1
    val filteredMembers = members.filter { m ->
        val q = query.trim().lowercase()
        q.isEmpty() || m.fullName.lowercase().contains(q) || m.memberId.lowercase().contains(q) || m.whatsappLast4.contains(q)
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Thaal ${thaal?.thaalNumber ?: "-"} Guests (${slots.size}/8)") },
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
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (!canEdit) {
                Text(
                    text = if (thaal?.paymentStatus != PaymentStatus.APPROVED)
                        "Guest slots remain locked until Committee Admin approves payment."
                    else
                        "View-only access: only the current Thaal Owner or Committee Admin can edit guests.",
                    color = StatusDanger,
                    style = MaterialTheme.typography.labelMedium
                )
            }
            errorMessage?.let { Text(it, color = StatusDanger, style = MaterialTheme.typography.labelMedium) }

            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                label = { Text("Search by name, member ID, or last 4 digits") },
                modifier = Modifier.fillMaxWidth()
            )

            LazyColumn(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(filteredMembers, key = { it.memberId }) { member ->
                    val lock = allocations[member.memberId]
                    OutlinedCard(modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(member.fullName, style = MaterialTheme.typography.titleMedium)
                                Text(
                                    "${member.memberId} · ${member.registrationStatus.name}",
                                    style = MaterialTheme.typography.labelMedium
                                )
                                if (lock != null) {
                                    Text(
                                        "Already allocated to Thaal ${lock.thaalNumber}.",
                                        color = StatusDanger,
                                        style = MaterialTheme.typography.labelMedium
                                    )
                                }
                            }
                            if (canEdit && thaal != null && lock == null && member.registrationStatus == RegistrationStatus.APPROVED) {
                                Button(
                                    onClick = { onAllocate(thaal.thaalId, nextEmptySlot, member) },
                                    colors = ButtonDefaults.buttonColors(containerColor = EmeraldDeep)
                                ) {
                                    Text("Add")
                                }
                            }
                        }
                    }
                }
            }

            HorizontalDivider()
            Text("Submit Unregistered Member for Approval", style = MaterialTheme.typography.labelMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = reqName, onValueChange = { reqName = it }, label = { Text("Full name") }, modifier = Modifier.weight(1f))
                OutlinedTextField(value = reqPhone, onValueChange = { reqPhone = it }, label = { Text("WhatsApp #") }, modifier = Modifier.weight(1f))
                Button(
                    onClick = {
                        onRequestNewMember(reqName, reqPhone)
                        reqName = ""
                        reqPhone = ""
                    },
                    enabled = reqName.length >= 2 && reqPhone.length >= 10,
                    modifier = Modifier.padding(top = 8.dp)
                ) { Text("Submit") }
            }
        }
    }
}
