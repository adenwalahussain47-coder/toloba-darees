package org.toloba.jamman.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import org.toloba.jamman.data.model.AdminDashboardMetrics
import org.toloba.jamman.ui.navigation.Routes
import org.toloba.jamman.ui.theme.EmeraldDeep
import org.toloba.jamman.ui.theme.GoldAntique
import java.text.NumberFormat
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AdminDashboardScreen(
    metrics: AdminDashboardMetrics,
    isSuperAdmin: Boolean = false,
    onNavigate: (String) -> Unit
) {
    val currency = NumberFormat.getCurrencyInstance(Locale("en", "IN"))
    val items = listOf(
        "Registered Members" to metrics.registeredMembers.toString(),
        "Total Thaals Booked" to metrics.totalThaalsBooked.toString(),
        "Payments Awaiting" to metrics.paymentsAwaitingApproval.toString(),
        "Approved Payments" to metrics.approvedPayments.toString(),
        "Total Revenue" to currency.format(metrics.totalRevenueInr),
        "Guest Allocations" to metrics.guestAllocations.toString(),
        "Confirmed Attendance" to metrics.confirmedAttendance.toString(),
        "Pending Confirmations" to metrics.pendingConfirmations.toString(),
        "Declined Guests" to metrics.declinedGuests.toString(),
        "Empty Slots" to metrics.emptySlots.toString(),
        "New Member Requests" to metrics.newMemberRequests.toString()
    )

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(if (isSuperAdmin) "Super Admin Console" else "Admin Console") },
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
            LazyVerticalGrid(
                columns = GridCells.Fixed(2),
                modifier = Modifier.weight(1f),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(items) { (label, value) ->
                    ElevatedCard(modifier = Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(14.dp)) {
                            Text(label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Spacer(Modifier.height(6.dp))
                            Text(value, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = EmeraldDeep)
                        }
                    }
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = { onNavigate(Routes.EVENTS) }, modifier = Modifier.weight(1f), colors = ButtonDefaults.buttonColors(containerColor = EmeraldDeep)) {
                    Text("Events")
                }
                Button(onClick = { onNavigate(Routes.PAYMENTS) }, modifier = Modifier.weight(1f), colors = ButtonDefaults.buttonColors(containerColor = GoldAntique)) {
                    Text("Approvals")
                }
                OutlinedButton(onClick = { onNavigate(Routes.PROFILE) }, modifier = Modifier.weight(1f)) {
                    Text("Reports")
                }
            }
        }
    }
}
