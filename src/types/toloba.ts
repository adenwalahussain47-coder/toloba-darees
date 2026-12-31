export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'MEMBER';
export type RegistrationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type EventStatus = 'DRAFT' | 'OPEN' | 'CLOSED';
export type PaymentStatus = 'AWAITING_PAYMENT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
export type AttendanceStatus =
  | 'INVITATION_SENT'
  | 'PENDING'
  | 'CONFIRMED_WHATSAPP'
  | 'CONFIRMED_MANUAL'
  | 'DECLINED';

export interface UserProfile {
  uid: string;
  displayName: string;
  memberId?: string;
  role: UserRole;
  registrationStatus: RegistrationStatus;
}

export interface TolobaEvent {
  eventId: string;
  name: string;
  eventDate: string;
  eventTime: string;
  venue: string;
  thaalPriceInr: number;
  bookingOpenAt: unknown;
  bookingCloseAt: unknown;
  status: EventStatus;
  autoCloseEnabled: boolean;
  nextThaalNumber: number;
  upiVpa: string;
  upiMerchantName: string;
  upiQrStoragePath?: string;
  upiQrUrl?: string;
  createdByUid: string;
}

export interface Thaal {
  thaalId: string;
  eventId: string;
  thaalNumber: number;
  bookedByUid: string;
  ownerUid: string;
  beneficiaryMemberId?: string;
  beneficiaryName: string;
  isForUnregistered: boolean;
  paymentStatus: PaymentStatus;
  activeGuestCount: number;
  maxGuests: number;
}

export interface Member {
  memberId: string;
  fullName: string;
  searchNameLower: string;
  whatsappLast4?: string;
  registrationStatus: RegistrationStatus;
  userUid?: string;
  requestedByUid: string;
}

export interface MemberRequest {
  requestId: string;
  fullName: string;
  searchNameLower: string;
  whatsappNumber: string;
  requestedByUid: string;
  status: RegistrationStatus;
  approvedMemberId?: string;
  reviewedByUid?: string;
}

export interface GuestSlot {
  slotNumber: number;
  eventId: string;
  thaalId: string;
  thaalNumber: number;
  memberId: string;
  memberName: string;
  attendanceStatus: AttendanceStatus;
  addedByUid: string;
  replacedMemberId?: string;
  whatsappSentAt?: unknown;
}

export interface AllocationLock {
  eventId: string;
  memberId: string;
  memberName: string;
  thaalId: string;
  thaalNumber: number;
  slotNumber: number;
  allocatedByUid: string;
}

export interface PaymentRecord {
  paymentId: string;
  eventId: string;
  thaalId: string;
  thaalNumber: number;
  payerUid: string;
  amountInr: number;
  method: 'UPI_MANUAL' | 'RAZORPAY';
  upiTransactionRef: string;
  screenshotStoragePath?: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
  rejectionReason?: string;
  reviewedByUid?: string;
}

export interface RoleInvite {
  inviteId: string;
  emailLower: string;
  displayName: string;
  whatsappNumber?: string;
  role: UserRole;
  status: 'INVITED' | 'CLAIMED' | 'REVOKED';
  invitedByUid: string;
  claimedUid?: string;
}

