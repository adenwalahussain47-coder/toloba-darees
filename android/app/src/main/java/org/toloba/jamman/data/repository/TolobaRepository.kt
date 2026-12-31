package org.toloba.jamman.data.repository

import android.net.Uri
import com.google.firebase.Timestamp
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.SetOptions
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await
import org.toloba.jamman.data.model.*
import java.util.UUID

sealed class AllocationResult {
    data class Success(val slotNumber: Int) : AllocationResult()
    data class AlreadyAllocated(val thaalNumber: Int) : AllocationResult()
    data class Error(val message: String) : AllocationResult()
}

class TolobaRepository {
    private val auth get() = FirebaseModule.auth
    private val db get() = FirebaseModule.db
    private val storage get() = FirebaseModule.storage
    private val functions get() = FirebaseModule.functions

    fun currentUid(): String? = auth.currentUser?.uid

    suspend fun loadOrInitUserProfile(): UserProfile {
        val user = auth.currentUser ?: throw IllegalStateException("User not signed in")
        val userRef = db.collection("users").document(user.uid)
        val snap = userRef.get().await()
        val isBootstrappedAdmin = user.email == "adenwalahussain47@gmail.com" && user.isEmailVerified

        if (!snap.exists()) {
            val now = FieldValue.serverTimestamp()
            userRef.set(
                mapOf(
                    "uid" to user.uid,
                    "displayName" to (user.displayName ?: user.email?.substringBefore("@") ?: "Member"),
                    "memberId" to "",
                    "role" to if (isBootstrappedAdmin) "SUPER_ADMIN" else "MEMBER",
                    "registrationStatus" to if (isBootstrappedAdmin) "APPROVED" else "PENDING",
                    "createdAt" to now,
                    "updatedAt" to now
                )
            ).await()
            db.collection("users").document(user.uid)
                .collection("private").document("contact")
                .set(
                    mapOf(
                        "uid" to user.uid,
                        "email" to (user.email ?: ""),
                        "whatsappNumber" to "",
                        "updatedAt" to now
                    ),
                    SetOptions.merge()
                ).await()
        }

        val fresh = userRef.get().await()
        return UserProfile(
            uid = user.uid,
            displayName = fresh.getString("displayName") ?: "",
            memberId = fresh.getString("memberId") ?: "",
            role = runCatching { UserRole.valueOf(fresh.getString("role") ?: "MEMBER") }
                .getOrDefault(UserRole.MEMBER),
            registrationStatus = runCatching {
                RegistrationStatus.valueOf(fresh.getString("registrationStatus") ?: "PENDING")
            }.getOrDefault(RegistrationStatus.PENDING),
            email = user.email ?: ""
        )
    }

    suspend fun registerFcmToken(token: String) {
        val uid = currentUid() ?: return
        val email = auth.currentUser?.email ?: return
        db.collection("users").document(uid).collection("private").document("contact")
            .set(
                mapOf("uid" to uid, "email" to email, "fcmToken" to token, "updatedAt" to FieldValue.serverTimestamp()),
                SetOptions.merge()
            ).await()
    }

    fun observeEvents(): Flow<List<TolobaEvent>> = callbackFlow {
        val sub = db.collection("events")
            .limit(30)
            .addSnapshotListener { snap, err ->
                if (err != null) {
                    close(err)
                    return@addSnapshotListener
                }
                val list = snap?.documents?.map { d ->
                    TolobaEvent(
                        eventId = d.id,
                        name = d.getString("name") ?: "",
                        eventDate = d.getString("eventDate") ?: "",
                        eventTime = d.getString("eventTime") ?: "",
                        venue = d.getString("venue") ?: "",
                        thaalPriceInr = d.getDouble("thaalPriceInr") ?: 0.0,
                        bookingOpenAt = d.getTimestamp("bookingOpenAt"),
                        bookingCloseAt = d.getTimestamp("bookingCloseAt"),
                        status = runCatching { EventStatus.valueOf(d.getString("status") ?: "OPEN") }
                            .getOrDefault(EventStatus.OPEN),
                        autoCloseEnabled = d.getBoolean("autoCloseEnabled") ?: true,
                        nextThaalNumber = (d.getLong("nextThaalNumber") ?: 1L).toInt(),
                        upiVpa = d.getString("upiVpa") ?: "",
                        upiMerchantName = d.getString("upiMerchantName") ?: "",
                        upiQrStoragePath = d.getString("upiQrStoragePath") ?: ""
                    )
                } ?: emptyList()
                trySend(list)
            }
        awaitClose { sub.remove() }
    }

    fun observeEventAllocations(eventId: String): Flow<Map<String, MemberAllocationLock>> = callbackFlow {
        val sub = db.collection("events").document(eventId).collection("allocations")
            .limit(500)
            .addSnapshotListener { snap, err ->
                if (err != null) {
                    close(err)
                    return@addSnapshotListener
                }
                val map = snap?.documents?.associate { d ->
                    d.id to MemberAllocationLock(
                        eventId = eventId,
                        memberId = d.id,
                        memberName = d.getString("memberName") ?: "",
                        thaalId = d.getString("thaalId") ?: "",
                        thaalNumber = (d.getLong("thaalNumber") ?: 0L).toInt(),
                        slotNumber = (d.getLong("slotNumber") ?: 0L).toInt()
                    )
                } ?: emptyMap()
                trySend(map)
            }
        awaitClose { sub.remove() }
    }

    fun observeMembers(): Flow<List<Member>> = callbackFlow {
        val sub = db.collection("members")
            .limit(500)
            .addSnapshotListener { snap, err ->
                if (err != null) {
                    close(err)
                    return@addSnapshotListener
                }
                val list = snap?.documents?.map { d ->
                    Member(
                        memberId = d.id,
                        fullName = d.getString("fullName") ?: "",
                        searchNameLower = d.getString("searchNameLower") ?: "",
                        whatsappLast4 = d.getString("whatsappLast4") ?: "",
                        registrationStatus = runCatching {
                            RegistrationStatus.valueOf(d.getString("registrationStatus") ?: "PENDING")
                        }.getOrDefault(RegistrationStatus.PENDING),
                        userUid = d.getString("userUid") ?: "",
                        requestedByUid = d.getString("requestedByUid") ?: ""
                    )
                } ?: emptyList()
                trySend(list)
            }
        awaitClose { sub.remove() }
    }

    /**
     * Books a Thaal atomically via Cloud Function (with per-event numbering reset at 1).
     */
    suspend fun bookThaal(
        eventId: String,
        beneficiaryName: String,
        beneficiaryMemberId: String = "",
        isForUnregistered: Boolean = false
    ): Result<Int> = runCatching {
        val response = functions.getHttpsCallable("createThaalBooking")
            .call(
                mapOf(
                    "eventId" to eventId,
                    "beneficiaryName" to beneficiaryName,
                    "beneficiaryMemberId" to beneficiaryMemberId,
                    "isForUnregistered" to isForUnregistered
                )
            ).await()
        @Suppress("UNCHECKED_CAST")
        val data = response.data as Map<String, Any>
        (data["thaalNumber"] as Number).toInt()
    }

    /**
     * Atomic client-side Firestore transaction mirroring Cloud Function duplicate-member guard.
     * Ensures no two concurrent devices can allocate the same member to different Thaals.
     */
    suspend fun allocateGuestAtomically(
        eventId: String,
        thaalId: String,
        slotNumber: Int,
        member: Member
    ): AllocationResult {
        val uid = currentUid() ?: return AllocationResult.Error("Not signed in")
        if (slotNumber !in 1..8) return AllocationResult.Error("A Thaal supports slots 1 to 8 only.")
        if (member.registrationStatus != RegistrationStatus.APPROVED) {
            return AllocationResult.Error("Member must be approved by Committee Admin first.")
        }

        val thaalRef = db.collection("events").document(eventId).collection("thaals").document(thaalId)
        val lockRef = db.collection("events").document(eventId).collection("allocations").document(member.memberId)
        val slotRef = thaalRef.collection("guests").document(slotNumber.toString())
        val now = FieldValue.serverTimestamp()

        return try {
            db.runTransaction { tx ->
                val thaalSnap = tx.get(thaalRef)
                val lockSnap = tx.get(lockRef)
                val slotSnap = tx.get(slotRef)

                if (!thaalSnap.exists()) throw IllegalStateException("Thaal not found.")
                if (thaalSnap.getString("paymentStatus") != "APPROVED") {
                    throw IllegalStateException("Guest slots unlock only after Admin payment approval.")
                }
                if (lockSnap.exists()) {
                    val thaalNum = (lockSnap.getLong("thaalNumber") ?: 0L).toInt()
                    throw DuplicateAllocationException(thaalNum)
                }
                if (slotSnap.exists()) {
                    throw IllegalStateException("Slot $slotNumber is occupied.")
                }
                val activeCount = (thaalSnap.getLong("activeGuestCount") ?: 0L).toInt()
                if (activeCount >= 8) {
                    throw IllegalStateException("All 8 guest slots are filled.")
                }
                val thaalNumber = (thaalSnap.getLong("thaalNumber") ?: 1L).toInt()

                tx.set(
                    lockRef,
                    mapOf(
                        "eventId" to eventId,
                        "memberId" to member.memberId,
                        "memberName" to member.fullName,
                        "thaalId" to thaalId,
                        "thaalNumber" to thaalNumber,
                        "slotNumber" to slotNumber,
                        "allocatedByUid" to uid,
                        "createdAt" to now
                    )
                )
                tx.set(
                    slotRef,
                    mapOf(
                        "slotNumber" to slotNumber,
                        "eventId" to eventId,
                        "thaalId" to thaalId,
                        "thaalNumber" to thaalNumber,
                        "memberId" to member.memberId,
                        "memberName" to member.fullName,
                        "attendanceStatus" to "PENDING",
                        "addedByUid" to uid,
                        "createdAt" to now,
                        "updatedAt" to now
                    )
                )
                tx.update(thaalRef, mapOf("activeGuestCount" to activeCount + 1, "updatedAt" to now))
            }.await()
            AllocationResult.Success(slotNumber)
        } catch (dup: DuplicateAllocationException) {
            AllocationResult.AlreadyAllocated(dup.thaalNumber)
        } catch (e: Exception) {
            AllocationResult.Error(e.message ?: "Allocation failed.")
        }
    }

    suspend fun uploadPaymentProofAndSubmit(
        eventId: String,
        thaalId: String,
        thaalNumber: Int,
        amountInr: Double,
        upiRef: String,
        screenshotUri: Uri
    ): Result<String> = runCatching {
        val uid = currentUid() ?: error("Not signed in")
        val paymentId = "PAY_${UUID.randomUUID().toString().take(12).uppercase()}"
        val storagePath = "payments/$uid/$paymentId/proof.jpg"
        storage.reference.child(storagePath).putFile(screenshotUri).await()

        val now = FieldValue.serverTimestamp()
        val batch = db.batch()
        batch.set(
            db.collection("payments").document(paymentId),
            mapOf(
                "paymentId" to paymentId,
                "eventId" to eventId,
                "thaalId" to thaalId,
                "thaalNumber" to thaalNumber,
                "payerUid" to uid,
                "amountInr" to amountInr,
                "method" to "UPI_MANUAL",
                "upiTransactionRef" to upiRef.trim(),
                "screenshotStoragePath" to storagePath,
                "status" to "PENDING_APPROVAL",
                "createdAt" to now,
                "updatedAt" to now
            )
        )
        batch.update(
            db.collection("events").document(eventId).collection("thaals").document(thaalId),
            mapOf("paymentStatus" to "PENDING_APPROVAL", "updatedAt" to now)
        )
        batch.commit().await()
        paymentId
    }

    suspend fun submitUnregisteredMemberRequest(fullName: String, whatsappNumber: String): Result<String> =
        runCatching {
            val uid = currentUid() ?: error("Not signed in")
            val requestId = "REQ_${UUID.randomUUID().toString().take(10).uppercase()}"
            val now = FieldValue.serverTimestamp()
            db.collection("memberRequests").document(requestId).set(
                mapOf(
                    "requestId" to requestId,
                    "fullName" to fullName.trim(),
                    "searchNameLower" to fullName.trim().lowercase(),
                    "whatsappNumber" to whatsappNumber.trim(),
                    "requestedByUid" to uid,
                    "status" to "PENDING",
                    "createdAt" to now,
                    "updatedAt" to now
                )
            ).await()
            requestId
        }

    suspend fun createMonthlyEvent(
        name: String,
        eventDate: String,
        eventTime: String,
        venue: String,
        thaalPriceInr: Double,
        bookingCloseAt: Timestamp,
        upiVpa: String,
        upiMerchantName: String
    ): Result<String> = runCatching {
        val uid = currentUid() ?: error("Not signed in")
        val eventId = "EVT_${UUID.randomUUID().toString().take(10).uppercase()}"
        val now = FieldValue.serverTimestamp()
        db.collection("events").document(eventId).set(
            mapOf(
                "eventId" to eventId,
                "name" to name.trim(),
                "eventDate" to eventDate.trim(),
                "eventTime" to eventTime.trim(),
                "venue" to venue.trim(),
                "thaalPriceInr" to thaalPriceInr,
                "bookingOpenAt" to now,
                "bookingCloseAt" to bookingCloseAt,
                "status" to "OPEN",
                "autoCloseEnabled" to true,
                "nextThaalNumber" to 1,
                "upiVpa" to upiVpa.trim(),
                "upiMerchantName" to upiMerchantName.trim(),
                "createdByUid" to uid,
                "createdAt" to now,
                "updatedAt" to now
            )
        ).await()
        eventId
    }

    suspend fun adminReviewPayment(paymentId: String, approve: Boolean, reason: String = ""): Result<Unit> =
        runCatching {
            functions.getHttpsCallable("reviewPayment").call(
                mapOf(
                    "paymentId" to paymentId,
                    "decision" to if (approve) "APPROVED" else "REJECTED",
                    "rejectionReason" to reason
                )
            ).await()
            Unit
        }

    suspend fun adminTransferOwnership(eventId: String, thaalId: String, newOwnerUid: String): Result<Unit> =
        runCatching {
            functions.getHttpsCallable("transferThaalOwnership").call(
                mapOf("eventId" to eventId, "thaalId" to thaalId, "newOwnerUid" to newOwnerUid)
            ).await()
            Unit
        }

    suspend fun superAdminSetUserRole(targetUid: String, newRole: UserRole): Result<Unit> =
        runCatching {
            require(newRole == UserRole.ADMIN || newRole == UserRole.MEMBER) {
                "Only ADMIN or MEMBER roles can be assigned."
            }
            functions.getHttpsCallable("setUserRole").call(
                mapOf("targetUid" to targetUid, "role" to newRole.name)
            ).await()
            Unit
        }

    suspend fun superAdminAddUser(
        email: String,
        displayName: String,
        whatsappNumber: String,
        role: UserRole
    ): Result<Unit> = runCatching {
        functions.getHttpsCallable("superAdminCreateUser").call(
            mapOf(
                "email" to email.trim().lowercase(),
                "displayName" to displayName.trim(),
                "whatsappNumber" to whatsappNumber.trim(),
                "role" to role.name
            )
        ).await()
        Unit
    }

    suspend fun superAdminUploadUpiQr(eventId: String, imageUri: Uri): Result<String> =
        runCatching {
            val storagePath = "events/$eventId/upi/qr_${System.currentTimeMillis()}.jpg"
            val ref = storage.reference.child(storagePath)
            ref.putFile(imageUri).await()
            val downloadUrl = ref.downloadUrl.await().toString()
            db.collection("events").document(eventId).update(
                mapOf(
                    "upiQrStoragePath" to storagePath,
                    "upiQrUrl" to downloadUrl,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            downloadUrl
        }

    private class DuplicateAllocationException(val thaalNumber: Int) :
        Exception("Already allocated to Thaal $thaalNumber.")
}
