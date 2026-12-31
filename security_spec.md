# TOLOBA Security Specification (Phase 0 — Payload-First TDD)

## 1. Core Data Invariants
1. **Unique Member Per Event**: For any `(eventId, memberId)`, at most one document may exist at `/events/{eventId}/allocations/{memberId}`. Creating a guest slot at `/events/{eventId}/thaals/{thaalId}/guests/{slotNumber}` MUST atomically create `/events/{eventId}/allocations/{memberId}` (`getAfter`). Attempting to allocate the same member to a second Thaal in the same event fails unconditionally at the Firestore rule and transaction layer.
2. **Cross-Event Reuse**: Allocation locks live inside `/events/{eventId}/allocations/{memberId}`, so the same member can be allocated again in any future event.
3. **Maximum 8 Active Guests**: Slot document IDs are strictly constrained to `^[1-8]$`, `slotNumber` is an integer in `[1, 8]`, and `thaal.maxGuests == 8` with `0 <= activeGuestCount <= 8`.
4. **Payment Gate Before Guest Allocation**: Adding or editing guest slots requires parent `thaal.paymentStatus == 'APPROVED'` (even for owners).
5. **Admin-Only Payment Approval**: Only a verified Committee Admin can transition `payments/{paymentId}.status` to `APPROVED` or `REJECTED`, and `thaals/{thaalId}.paymentStatus` mirrors that decision atomically.
6. **Admin-Only Member Approval**: Unregistered member submissions enter `/memberRequests/{requestId}` with `status: 'PENDING'`. Only a Committee Admin can create approved `/members/{memberId}` entries or approve/reject requests.
7. **Strict Thaal Ownership & Instant Revocation**: A `MEMBER` can read a Thaal they booked (`bookedByUid == uid`), but cannot edit its guests unless `ownerUid == uid` or `isAdmin()`. When an Admin or Super Admin transfers `ownerUid` from User A to User B, User A immediately loses write access to both the Thaal and its `/guests` subcollection.
8. **Per-Event Thaal Numbering**: Each event starts at `nextThaalNumber = 1`. Booking a Thaal must atomically increment `events/{eventId}.nextThaalNumber` by 1 and set `thaal.thaalNumber` to the previous value.
9. **PII Isolation**: User email, WhatsApp numbers, and FCM tokens live exclusively under `/users/{uid}/private/contact` and `/members/{memberId}/private/info`. Blanket signed-in reads on PII paths are forbidden.
10. **Role Hierarchy (`SUPER_ADMIN` > `ADMIN` > `MEMBER`)**: Verified email (`request.auth.token.email_verified == true`) is required for writes. Users cannot set `role: 'SUPER_ADMIN'` or `'ADMIN'` on signup. Only `SUPER_ADMIN` can grant/revoke `ADMIN` privileges (`/admins/{uid}`), change user roles, or delete events. `ADMIN` can manage events, approvals, Thaals, and members, but cannot promote/demote roles.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Path | Expected Result |
|---|---------------|-------------|-----------------|
| 1 | **Duplicate member allocation in same event** (Sakina already in Thaal 1, add to Thaal 2) | `/events/evt1/allocations/MEM_SAKINA` | `PERMISSION_DENIED` (existing lock blocks overwrite) |
| 2 | **Concurrent allocation race** (two owners submit same `memberId` simultaneously) | `/events/evt1/allocations/MEM_SAKINA` | Exactly 1 transaction commits; loser receives `ABORTED`/`PERMISSION_DENIED` |
| 3 | **9th guest slot injection** | `/events/evt1/thaals/t1/guests/9` | `PERMISSION_DENIED` (`slotNumber` regex `^[1-8]$` & `activeGuestCount <= 8`) |
| 4 | **Guest allocation before payment approval** | `/events/evt1/thaals/tUnpaid/guests/1` | `PERMISSION_DENIED` (parent `paymentStatus != 'APPROVED'`) |
| 5 | **Self-approval of payment by Booking Member** | `/payments/pay1` (`update: status -> APPROVED`) | `PERMISSION_DENIED` (admin-only transition) |
| 6 | **Self-promotion to Super Admin / Admin on signup or by Admin** | `/users/u1` (`create: role -> ADMIN`) & `/admins/u2` (`create` by `ADMIN`) | `PERMISSION_DENIED` (only `SUPER_ADMIN` can assign `ADMIN` role) |
| 7 | **Booking Member editing another owner's guest list** | `/events/evt1/thaals/tOther/guests/2` | `PERMISSION_DENIED` (`ownerUid != request.auth.uid`) |
| 8 | **Previous owner editing after ownership transfer** | `/events/evt1/thaals/tTransferred/guests/1` | `PERMISSION_DENIED` (parent `ownerUid` changed to new owner) |
| 9 | **Unregistered member self-approval** | `/members/MEM_NEW` (`create` by non-admin) | `PERMISSION_DENIED` (admin-only directory writes) |
| 10 | **Shadow field ("ghost field") injection** | `/events/evt1/thaals/t1` (`{ ..., isPaid: true }`) | `PERMISSION_DENIED` (`keys().hasOnly(...)` rejects unknown keys) |
| 11 | **Email spoofing with `email_verified: false`** | `/payments/pay1` (spoofed admin email) | `PERMISSION_DENIED` (`email_verified == true` enforced) |
| 12 | **PII scraping / ID poisoning** | `/members/MEM_001/private/info` (`get` by non-owner) & `/events/aaaa...(200 chars)` | `PERMISSION_DENIED` (PII isolated + `isValidId()` <= 128 chars) |
