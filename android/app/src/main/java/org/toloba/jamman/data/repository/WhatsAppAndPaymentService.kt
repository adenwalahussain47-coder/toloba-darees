package org.toloba.jamman.data.repository

import android.content.Context
import android.content.Intent
import android.net.Uri
import kotlinx.coroutines.tasks.await
import java.net.URLEncoder

/**
 * Payment gateway abstraction prepared for future Razorpay integration
 * without replacing the verified manual UPI QR + Admin approval workflow.
 */
interface PaymentGateway {
    val isConfigured: Boolean
    val providerName: String
}

class UpiManualPaymentGateway : PaymentGateway {
    override val isConfigured: Boolean = true
    override val providerName: String = "Committee UPI QR"
}

class RazorpayGatewayPlaceholder : PaymentGateway {
    override val isConfigured: Boolean = false
    override val providerName: String = "Razorpay (Requires API Keys)"
}

/**
 * Sends WhatsApp Business invitations via Cloud Function when credentials are configured,
 * falling back cleanly to native WhatsApp click-to-chat (`wa.me`).
 */
class WhatsAppInviteService {
    suspend fun sendInviteOrFallback(
        context: Context,
        eventId: String,
        thaalId: String,
        slotNumber: Int,
        manualConfirmationNotice: Boolean = false
    ): Result<Boolean> = runCatching {
        val result = FirebaseModule.functions.getHttpsCallable("sendWhatsAppGuestInvite")
            .call(
                mapOf(
                    "eventId" to eventId,
                    "thaalId" to thaalId,
                    "slotNumber" to slotNumber,
                    "manualConfirmationNotice" to manualConfirmationNotice
                )
            ).await()
        @Suppress("UNCHECKED_CAST")
        val data = result.data as Map<String, Any>
        val deliveredViaApi = data["deliveredViaApi"] as? Boolean ?: false
        val fallbackUrl = data["fallbackUrl"] as? String
        if (!deliveredViaApi && !fallbackUrl.isNullOrBlank()) {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUrl))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
        }
        deliveredViaApi
    }

    fun openDirectClickToChat(context: Context, phoneDigits: String, message: String) {
        val encoded = URLEncoder.encode(message, "UTF-8")
        val uri = Uri.parse("https://wa.me/${phoneDigits.filter(Char::isDigit)}?text=$encoded")
        context.startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
