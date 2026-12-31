package org.toloba.jamman.ui.viewmodel

import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.toloba.jamman.data.model.*
import org.toloba.jamman.data.repository.AllocationResult
import org.toloba.jamman.data.repository.FirebaseModule
import org.toloba.jamman.data.repository.TolobaRepository

data class TolobaUiState(
    val isLoading: Boolean = true,
    val profile: UserProfile? = null,
    val events: List<TolobaEvent> = emptyList(),
    val selectedEventId: String? = null,
    val members: List<Member> = emptyList(),
    val allocations: Map<String, MemberAllocationLock> = emptyMap(),
    val thaals: List<Thaal> = emptyList(),
    val selectedThaalId: String? = null,
    val guestSlots: List<GuestSlot> = emptyList(),
    val payments: List<PaymentRecord> = emptyList(),
    val metrics: AdminDashboardMetrics = AdminDashboardMetrics(),
    val bannerMessage: String? = null,
    val errorMessage: String? = null
)

class TolobaViewModel(
    private val repo: TolobaRepository = TolobaRepository()
) : ViewModel() {

    private val _uiState = MutableStateFlow(TolobaUiState())
    val uiState: StateFlow<TolobaUiState> = _uiState.asStateFlow()

    init {
        refreshSession()
    }

    fun refreshSession() {
        viewModelScope.launch {
            val currentUser = FirebaseModule.auth.currentUser
            if (currentUser == null) {
                _uiState.update { it.copy(isLoading = false, profile = null) }
                return@launch
            }
            runCatching { repo.loadOrInitUserProfile() }
                .onSuccess { profile ->
                    _uiState.update { it.copy(isLoading = false, profile = profile, errorMessage = null) }
                    observeCoreStreams()
                }
                .onFailure { err ->
                    _uiState.update { it.copy(isLoading = false, errorMessage = err.message) }
                }
        }
    }

    private fun observeCoreStreams() {
        viewModelScope.launch {
            repo.observeEvents().collect { events ->
                val activeId = _uiState.value.selectedEventId ?: events.firstOrNull()?.eventId
                _uiState.update { it.copy(events = events, selectedEventId = activeId) }
                if (activeId != null) observeAllocations(activeId)
            }
        }
        viewModelScope.launch {
            repo.observeMembers().collect { members ->
                _uiState.update { it.copy(members = members) }
            }
        }
    }

    private fun observeAllocations(eventId: String) {
        viewModelScope.launch {
            repo.observeEventAllocations(eventId).collect { lockMap ->
                _uiState.update { it.copy(allocations = lockMap) }
            }
        }
    }

    fun selectEvent(eventId: String) {
        _uiState.update { it.copy(selectedEventId = eventId) }
        observeAllocations(eventId)
    }

    fun selectThaal(thaalId: String) {
        _uiState.update { it.copy(selectedThaalId = thaalId) }
    }

    fun bookThaal(beneficiaryName: String, forUnregistered: Boolean) {
        val eventId = _uiState.value.selectedEventId ?: return
        viewModelScope.launch {
            repo.bookThaal(eventId, beneficiaryName, isForUnregistered = forUnregistered)
                .onSuccess { thaalNum ->
                    _uiState.update { it.copy(bannerMessage = "Thaal $thaalNum booked. Submit UPI proof to unlock 8 guest slots.") }
                }
                .onFailure { e -> _uiState.update { it.copy(errorMessage = e.message) } }
        }
    }

    fun allocateGuest(thaalId: String, slotNumber: Int, member: Member) {
        val eventId = _uiState.value.selectedEventId ?: return
        viewModelScope.launch {
            when (val res = repo.allocateGuestAtomically(eventId, thaalId, slotNumber, member)) {
                is AllocationResult.Success ->
                    _uiState.update { it.copy(bannerMessage = "${member.fullName} added to Slot ${res.slotNumber}.", errorMessage = null) }
                is AllocationResult.AlreadyAllocated ->
                    _uiState.update { it.copy(errorMessage = "Already allocated to Thaal ${res.thaalNumber}.") }
                is AllocationResult.Error ->
                    _uiState.update { it.copy(errorMessage = res.message) }
            }
        }
    }

    fun submitPaymentProof(thaal: Thaal, amountInr: Double, upiRef: String, screenshotUri: Uri) {
        viewModelScope.launch {
            repo.uploadPaymentProofAndSubmit(thaal.eventId, thaal.thaalId, thaal.thaalNumber, amountInr, upiRef, screenshotUri)
                .onSuccess {
                    _uiState.update { it.copy(bannerMessage = "Payment proof submitted for Admin approval.") }
                }
                .onFailure { e -> _uiState.update { it.copy(errorMessage = e.message) } }
        }
    }

    fun submitMemberRequest(fullName: String, whatsappNumber: String) {
        viewModelScope.launch {
            repo.submitUnregisteredMemberRequest(fullName, whatsappNumber)
                .onSuccess { _uiState.update { it.copy(bannerMessage = "Submitted for Committee Admin approval.") } }
                .onFailure { e -> _uiState.update { it.copy(errorMessage = e.message) } }
        }
    }

    fun reviewPayment(paymentId: String, approve: Boolean, reason: String = "") {
        viewModelScope.launch {
            repo.adminReviewPayment(paymentId, approve, reason)
                .onSuccess { _uiState.update { it.copy(bannerMessage = if (approve) "Payment approved." else "Payment rejected.") } }
                .onFailure { e -> _uiState.update { it.copy(errorMessage = e.message) } }
        }
    }

    fun transferOwnership(eventId: String, thaalId: String, newOwnerUid: String) {
        viewModelScope.launch {
            repo.adminTransferOwnership(eventId, thaalId, newOwnerUid)
                .onSuccess { _uiState.update { it.copy(bannerMessage = "Ownership transferred. Previous owner access revoked.") } }
                .onFailure { e -> _uiState.update { it.copy(errorMessage = e.message) } }
        }
    }

    fun setUserRole(targetUid: String, newRole: UserRole) {
        viewModelScope.launch {
            repo.superAdminSetUserRole(targetUid, newRole)
                .onSuccess { _uiState.update { it.copy(bannerMessage = "Role updated to ${newRole.name}.") } }
                .onFailure { e -> _uiState.update { it.copy(errorMessage = e.message) } }
        }
    }

    fun signOut() {
        FirebaseModule.auth.signOut()
        _uiState.update { TolobaUiState(isLoading = false, profile = null) }
    }

    fun clearNotices() {
        _uiState.update { it.copy(bannerMessage = null, errorMessage = null) }
    }
}
