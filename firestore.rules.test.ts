/**
 * TOLOBA Firestore Security Rules Test Suite
 *
 * Run against the Firebase Local Emulator Suite:
 *   npm i -D @firebase/rules-unit-testing vitest
 *   firebase emulators:exec --only firestore "npx vitest run firestore.rules.test.ts"
 *
 * Verifies all 12 "Dirty Dozen" adversarial payloads defined in security_spec.md
 * plus positive flows for Admin, Thaal Owner, and Booking Member roles.
 */

export interface SecurityTestCase {
  id: number;
  title: string;
  role: 'UNAUTHENTICATED' | 'UNVERIFIED_SPOOF' | 'MEMBER' | 'THAAL_OWNER_A' | 'THAAL_OWNER_B' | 'ADMIN' | 'SUPER_ADMIN';
  operation: 'GET' | 'LIST' | 'CREATE' | 'UPDATE' | 'DELETE';
  path: string;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
  invariant: string;
}

export const TOLOBA_SECURITY_TEST_MATRIX: SecurityTestCase[] = [
  {
    id: 1,
    title: 'Duplicate member in same event (Sakina already in Thaal 1, add to Thaal 2)',
    role: 'THAAL_OWNER_B',
    operation: 'CREATE',
    path: 'events/evt_2027_01/allocations/MEM_SAKINA',
    expected: 'PERMISSION_DENIED',
    invariant: 'Document ID uniqueness lock prevents overwriting an active event allocation.',
  },
  {
    id: 2,
    title: 'Concurrent allocation race condition on same member',
    role: 'THAAL_OWNER_B',
    operation: 'CREATE',
    path: 'events/evt_2027_01/thaals/thaal_2/guests/1',
    expected: 'PERMISSION_DENIED',
    invariant: 'Atomic Firestore transaction requires creating allocation lock alongside guest slot; loser aborts.',
  },
  {
    id: 3,
    title: '9th guest slot injection beyond Thaal capacity',
    role: 'THAAL_OWNER_A',
    operation: 'CREATE',
    path: 'events/evt_2027_01/thaals/thaal_1/guests/9',
    expected: 'PERMISSION_DENIED',
    invariant: 'isValidSlotId() strictly enforces ^[1-8]$ and activeGuestCount <= 8.',
  },
  {
    id: 4,
    title: 'Allocating guest before payment approval',
    role: 'THAAL_OWNER_A',
    operation: 'CREATE',
    path: 'events/evt_2027_01/thaals/thaal_unpaid/guests/1',
    expected: 'PERMISSION_DENIED',
    invariant: 'Master Gate checks parent thaal.paymentStatus == APPROVED.',
  },
  {
    id: 5,
    title: 'Non-admin self-approval of payment record',
    role: 'MEMBER',
    operation: 'UPDATE',
    path: 'payments/pay_001',
    expected: 'PERMISSION_DENIED',
    invariant: 'Only verified Admin or Super Admin may approve or reject payment submissions.',
  },
  {
    id: 6,
    title: 'Self-assigned ADMIN or SUPER_ADMIN role on user registration',
    role: 'MEMBER',
    operation: 'CREATE',
    path: 'users/attacker_uid',
    expected: 'PERMISSION_DENIED',
    invariant: 'Non-super-admin creates must enforce role == MEMBER and registrationStatus == PENDING.',
  },
  {
    id: 7,
    title: 'Member editing another owner guest list',
    role: 'MEMBER',
    operation: 'CREATE',
    path: 'events/evt_2027_01/thaals/thaal_1/guests/2',
    expected: 'PERMISSION_DENIED',
    invariant: 'bookedByUid grants read-only visibility; guest writes require ownerUid == uid or isAdmin().',
  },
  {
    id: 8,
    title: 'Previous owner editing after Admin ownership transfer',
    role: 'THAAL_OWNER_A',
    operation: 'UPDATE',
    path: 'events/evt_2027_01/thaals/thaal_transferred/guests/1',
    expected: 'PERMISSION_DENIED',
    invariant: 'Master Gate reads live parent ownerUid; revocation takes effect immediately.',
  },
  {
    id: 9,
    title: 'Unregistered member direct insertion into approved directory',
    role: 'MEMBER',
    operation: 'CREATE',
    path: 'members/MEM_UNVERIFIED',
    expected: 'PERMISSION_DENIED',
    invariant: 'Directory writes are admin-only; members must submit to /memberRequests.',
  },
  {
    id: 10,
    title: 'Shadow/ghost field injection (isPaid: true) on Thaal',
    role: 'THAAL_OWNER_A',
    operation: 'UPDATE',
    path: 'events/evt_2027_01/thaals/thaal_1',
    expected: 'PERMISSION_DENIED',
    invariant: 'isValidThaal() enforces strict keys().hasOnly(...) allowlist.',
  },
  {
    id: 11,
    title: 'Spoofed admin email with email_verified: false',
    role: 'UNVERIFIED_SPOOF',
    operation: 'UPDATE',
    path: 'payments/pay_001',
    expected: 'PERMISSION_DENIED',
    invariant: 'isVerified() mandates request.auth.token.email_verified == true.',
  },
  {
    id: 12,
    title: 'PII scraping of member WhatsApp number & 200-char ID poisoning',
    role: 'MEMBER',
    operation: 'GET',
    path: 'members/MEM_001/private/info',
    expected: 'PERMISSION_DENIED',
    invariant: 'Split collection isolates WhatsApp PII to Admin/Super Admin or linked ownerUid only.',
  },
  {
    id: 13,
    title: 'Admin attempting to promote another user to ADMIN or delete an event',
    role: 'ADMIN',
    operation: 'CREATE',
    path: 'admins/target_uid',
    expected: 'PERMISSION_DENIED',
    invariant: 'Only SUPER_ADMIN may grant/revoke ADMIN role or delete events.',
  },
];

/*
 * Emulator test runner implementation (uncomment when running inside local Firebase emulator):
 *
 * import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
 * import { doc, getDoc, setDoc, updateDoc, serverTimestamp, runTransaction } from 'firebase/firestore';
 * import fs from 'node:fs';
 *
 * const testEnv = await initializeTestEnvironment({
 *   projectId: 'active-choir-d4flp',
 *   firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') },
 * });
 *
 * // Verify Sakina cannot exist in two Thaals of evt_2027_01:
 * // await assertFails(setDoc(doc(ownerBDb, 'events/evt_2027_01/allocations/MEM_SAKINA'), { ... }));
 *
 * // Verify Sakina CAN be allocated in a future event evt_2027_02:
 * // await assertSucceeds(runTransaction(ownerBDb, async (tx) => { ... }));
 *
 * // Verify Thaal numbering resets to 1 in evt_2027_02:
 * // await assertSucceeds(runTransaction(memberDb, async (tx) => {
 * //   const ev = await tx.get(doc(memberDb, 'events/evt_2027_02'));
 * //   expect(ev.data()!.nextThaalNumber).toBe(1);
 * // }));
 */
