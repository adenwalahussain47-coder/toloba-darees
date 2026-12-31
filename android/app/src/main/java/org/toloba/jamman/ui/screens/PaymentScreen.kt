package org.toloba.jamman.ui.screens

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.toloba.jamman.data.model.PaymentRecord
import org.toloba.jamman.data.model.PaymentStatus
import org.toloba.jamman.data.model.Thaal
import org.toloba.jamman.data.model.TolobaEvent
import org.toloba.jamman.ui.theme.EmeraldDeep

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PaymentScreen(
    event: TolobaEvent?,
    thaals: List<Thaal>,
    payments: List<PaymentRecord>,
    isAdmin: Boolean,
    onSubmitProof: (Thaal, Double, String, Uri) -> Unit,
    onReviewPayment: (String, Boolean, String) -> Unit,
    onBack: () -> Unit
) {
    var upiRef by remember { mutableStateOf("") }
    var selectedUri by remember { mutableStateOf<Uri?>(null) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri -> selectedUri = uri }
    val targetThaal = thaals.firstOrNull { it.paymentStatus == PaymentStatus.AWAITING_PAYMENT || it.paymentStatus == PaymentStatus.REJECTED }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("UPI Payment & Approvals") },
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
            event?.let {
                OutlinedCard(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("Committee UPI: ${it.upiVpa}", style = MaterialTheme.typography.titleMedium, color = EmeraldDeep)
                        Text("${it.upiMerchantName} · INR ${it.thaalPriceInr.toInt()} per Thaal")
                        Text("Razorpay integration ready via PaymentGateway interface (API keys required).", style = MaterialTheme.typography.labelMedium)
                    }
                }
            }
            if (!isAdmin && targetThaal != null && event != null) {
                OutlinedTextField(value = upiRef, onValueChange = { upiRef = it }, label = { Text("UPI Transaction Reference") }, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { picker.launch("image/*") }, modifier = Modifier.weight(1f)) {
                        Text(if (selectedUri == null) "Select Screenshot" else "Screenshot Selected")
                    }
                    Button(
                        onClick = { selectedUri?.let { uri -> onSubmitProof(targetThaal, event.thaalPriceInr, upiRef, uri) } },
                        enabled = selectedUri != null && upiRef.trim().length >= 4,
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(containerColor = EmeraldDeep)
                    ) { Text("Submit Proof") }
                }
            }
            Text("Payment History (${payments.size})", style = MaterialTheme.typography.titleMedium)
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(payments, key = { it.paymentId }) { p ->
                    OutlinedCard(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("Thaal #${p.thaalNumber} · INR ${p.amountInr.toInt()} · ${p.status.name}")
                            Text("Ref: ${p.upiTransactionRef}", style = MaterialTheme.typography.labelMedium)
                            if (isAdmin && p.status == PaymentStatus.PENDING_APPROVAL) {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Button(onClick = { onReviewPayment(p.paymentId, true, "") }, colors = ButtonDefaults.buttonColors(containerColor = EmeraldDeep)) {
                                        Text("Approve")
                                    }
                                    OutlinedButton(onClick = { onReviewPayment(p.paymentId, false, "Reference not matched.") }) {
                                        Text("Reject")
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
