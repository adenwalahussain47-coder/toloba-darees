package org.toloba.jamman.data.model

import com.google.firebase.Timestamp

enum class UserRole {
    SUPER_ADMIN,
    ADMIN,
    MEMBER;

    val isAdminOrAbove: Boolean get() = this == SUPER_ADMIN || this == ADMIN
    val isSuperAdmin: Boolean get() = this == SUPER_ADMIN
}

enum class RegistrationStatus {
    PENDING,
    APPROVED,
    REJECTED
}

enum class EventStatus {
    DRAFT,
    OPEN,
    CLOSED
}

enum class PaymentStatus {
    AWAITING_PAYMENT,
    PENDING_APPROVAL,
    APPROVED,
    REJECTED
}

enum class AttendanceStatus {
    INVITATION_SENT,
    PENDING,
    CONFIRMED_WHATSAPP,
    CONFIRMED_MANUAL,
    DECLINED
}

data class UserProfile(
    val uid: String = "",
    val displayName: String = "",
    val memberId: String = "",
    val role: UserRole = UserRole.MEMBER,
    val registrationStatus: RegistrationStatus = RegistrationStatus.PENDING,
    val email: String = "",
    val whatsappNumber: String = ""
)

data class Member(
    val memberId: String = "",
    val fullName: String = "",
    val searchNameLower: String = "",
    val whatsappLast4: String = "",
    val registrationStatus: RegistrationStatus = RegistrationStatus.PENDING,
    val userUid: String = "",
    val requestedByUid: String = ""
)

data class MemberRequest(
    val requestId: String = "",
    val fullName: String = "",
    val whatsappNumber: String = "",
    val requestedByUid: String = "",
    val status: RegistrationStatus = RegistrationStatus.PENDING
)

data class TolobaEvent(
    val eventId: String = "",
    val name: String = "",
    val eventDate: String = "",
    val eventTime: String = "",
    val venue: String = "",
    val thaalPriceInr: Double = 0.0,
    val bookingOpenAt: Timestamp? = null,
    val bookingCloseAt: Timestamp? = null,
    val status: EventStatus = EventStatus.OPEN,
    val autoCloseEnabled: Boolean = true,
    val nextThaalNumber: Int = 1,
    val upiVpa: String = "",
    val upiMerchantName: String = "",
    val upiQrStoragePath: String = "",
    val upiQrUrl: String = ""
)

data class Thaal(
    val thaalId: String = "",
    val eventId: String = "",
    val thaalNumber: Int = 0,
    val bookedByUid: String = "",
    val ownerUid: String = "",
    val beneficiaryMemberId: String = "",
    val beneficiaryName: String = "",
    val isForUnregistered: Boolean = false,
    val paymentStatus: PaymentStatus = PaymentStatus.AWAITING_PAYMENT,
    val activeGuestCount: Int = 0,
    val maxGuests: Int = 8
)

data class GuestSlot(
    val slotNumber: Int = 1,
    val eventId: String = "",
    val thaalId: String = "",
    val thaalNumber: Int = 0,
    val memberId: String = "",
    val memberName: String = "",
    val attendanceStatus: AttendanceStatus = AttendanceStatus.PENDING,
    val addedByUid: String = "",
    val replacedMemberId: String = ""
)

data class MemberAllocationLock(
    val eventId: String = "",
    val memberId: String = "",
    val memberName: String = "",
    val thaalId: String = "",
    val thaalNumber: Int = 0,
    val slotNumber: Int = 0
)

data class PaymentRecord(
    val paymentId: String = "",
    val eventId: String = "",
    val thaalId: String = "",
    val thaalNumber: Int = 0,
    val payerUid: String = "",
    val amountInr: Double = 0.0,
    val method: String = "UPI_MANUAL",
    val upiTransactionRef: String = "",
    val screenshotStoragePath: String = "",
    val status: PaymentStatus = PaymentStatus.PENDING_APPROVAL,
    val rejectionReason: String = ""
)

data class AdminDashboardMetrics(
    val registeredMembers: Int = 0,
    val totalThaalsBooked: Int = 0,
    val paymentsAwaitingApproval: Int = 0,
    val approvedPayments: Int = 0,
    val totalRevenueInr: Double = 0.0,
    val guestAllocations: Int = 0,
    val confirmedAttendance: Int = 0,
    val pendingConfirmations: Int = 0,
    val declinedGuests: Int = 0,
    val emptySlots: Int = 0,
    val newMemberRequests: Int = 0
)
