package org.toloba.jamman.ui.navigation

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import org.toloba.jamman.data.model.UserRole
import org.toloba.jamman.ui.screens.*
import org.toloba.jamman.ui.viewmodel.TolobaViewModel

object Routes {
    const val SPLASH = "splash"
    const val LOGIN = "login"
    const val ADMIN_DASHBOARD = "admin_dashboard"
    const val MEMBER_DASHBOARD = "member_dashboard"
    const val EVENTS = "events"
    const val BOOKING = "booking"
    const val GUESTS = "guests"
    const val PAYMENTS = "payments"
    const val ATTENDANCE = "attendance"
    const val PROFILE = "profile"
}

@Composable
fun TolobaNavHost(viewModel: TolobaViewModel) {
    val navController = rememberNavController()
    val state by viewModel.uiState.collectAsState()

    NavHost(navController = navController, startDestination = Routes.SPLASH) {
        composable(Routes.SPLASH) {
            SplashScreen(
                isLoading = state.isLoading,
                onContinue = {
                    val dest = when {
                        state.profile == null -> Routes.LOGIN
                        state.profile?.role?.isAdminOrAbove == true -> Routes.ADMIN_DASHBOARD
                        else -> Routes.MEMBER_DASHBOARD
                    }
                    navController.navigate(dest) {
                        popUpTo(Routes.SPLASH) { inclusive = true }
                    }
                }
            )
        }
        composable(Routes.LOGIN) {
            LoginScreen(
                errorMessage = state.errorMessage,
                onSignedIn = {
                    viewModel.refreshSession()
                    val dest = if (state.profile?.role?.isAdminOrAbove == true) {
                        Routes.ADMIN_DASHBOARD
                    } else {
                        Routes.MEMBER_DASHBOARD
                    }
                    navController.navigate(dest) {
                        popUpTo(Routes.LOGIN) { inclusive = true }
                    }
                }
            )
        }
        composable(Routes.ADMIN_DASHBOARD) {
            AdminDashboardScreen(
                metrics = state.metrics,
                isSuperAdmin = state.profile?.role?.isSuperAdmin == true,
                onNavigate = { route -> navController.navigate(route) }
            )
        }
        composable(Routes.MEMBER_DASHBOARD) {
            MemberDashboardScreen(
                profile = state.profile,
                activeEvent = state.events.firstOrNull { it.eventId == state.selectedEventId },
                thaals = state.thaals,
                onNavigate = { route -> navController.navigate(route) }
            )
        }
        composable(Routes.EVENTS) {
            EventScreen(
                events = state.events,
                isAdmin = state.profile?.role?.isAdminOrAbove == true,
                onSelectEvent = { eventId ->
                    viewModel.selectEvent(eventId)
                    navController.navigate(Routes.BOOKING)
                },
                onBack = { navController.popBackStack() }
            )
        }
        composable(Routes.BOOKING) {
            ThaalBookingScreen(
                event = state.events.firstOrNull { it.eventId == state.selectedEventId },
                isAdmin = state.profile?.role?.isAdminOrAbove == true,
                onBook = { beneficiary, unregistered -> viewModel.bookThaal(beneficiary, unregistered) },
                onProceedPayment = { navController.navigate(Routes.PAYMENTS) },
                onBack = { navController.popBackStack() }
            )
        }
        composable(Routes.GUESTS) {
            GuestManagementScreen(
                thaal = state.thaals.firstOrNull { it.thaalId == state.selectedThaalId },
                slots = state.guestSlots,
                members = state.members,
                allocations = state.allocations,
                currentUid = state.profile?.uid.orEmpty(),
                isAdmin = state.profile?.role?.isAdminOrAbove == true,
                errorMessage = state.errorMessage,
                onAllocate = { thaalId, slot, member -> viewModel.allocateGuest(thaalId, slot, member) },
                onRequestNewMember = { name, wa -> viewModel.submitMemberRequest(name, wa) },
                onBack = { navController.popBackStack() }
            )
        }
        composable(Routes.PAYMENTS) {
            PaymentScreen(
                event = state.events.firstOrNull { it.eventId == state.selectedEventId },
                thaals = state.thaals,
                payments = state.payments,
                isAdmin = state.profile?.role?.isAdminOrAbove == true,
                onSubmitProof = { thaal, amount, ref, uri -> viewModel.submitPaymentProof(thaal, amount, ref, uri) },
                onReviewPayment = { payId, approve, reason -> viewModel.reviewPayment(payId, approve, reason) },
                onBack = { navController.popBackStack() }
            )
        }
        composable(Routes.ATTENDANCE) {
            AttendanceScreen(
                eventId = state.selectedEventId.orEmpty(),
                slots = state.guestSlots,
                onBack = { navController.popBackStack() }
            )
        }
        composable(Routes.PROFILE) {
            ProfileSettingsScreen(
                profile = state.profile,
                onSignOut = {
                    viewModel.signOut()
                    navController.navigate(Routes.LOGIN) {
                        popUpTo(0) { inclusive = true }
                    }
                },
                onBack = { navController.popBackStack() }
            )
        }
    }
}
