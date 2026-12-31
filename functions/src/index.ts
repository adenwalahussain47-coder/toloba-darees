import * as admin from 'firebase-admin';
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import * as crypto from 'node:crypto';

admin.initializeApp();

// Explicitly target the provisioned Firestore Enterprise database
const DATABASE_ID = process.env.FIRESTORE_DATABASE_ID || 'ai-studio-toloba-eb6411e0-5943-4cef-98a5-97d644048ef0';
const db = admin.firestore();
if (DATABASE_ID && DATABASE_ID !== '(default)') {
  db.settings({ databaseId: DATABASE_ID } as FirebaseFirestore.Settings);
}

const BOOTSTRAPPED_ADMIN_EMAIL = 'adenwalahussain47@gmail.com';
const MAX_GUESTS_PER_THAAL = 8;

async function assertVerifiedAuth(auth: { uid: string; token: Record<string, unknown> } | undefined) {
  if (!auth?.uid) {
    throw new HttpsError('unauthenticated', 'Sign in is required.');
  }
  if (auth.token.email_verified !== true) {
    throw new HttpsError('permission-denied', 'A verified email address is required.');
  }
  return auth;
}

async function isSuperAdminUid(auth: { uid: string; token: Record<string, unknown> }): Promise<boolean> {
  if (auth.token.email === BOOTSTRAPPED_ADMIN_EMAIL) return true;
  const superDoc = await db.doc(`superAdmins/${auth.uid}`).get();
  return superDoc.exists;
}

async function assertSuperAdmin(auth: { uid: string; token: Record<string, unknown> } | undefined) {
  const verified = await assertVerifiedAuth(auth);
  if (!(await isSuperAdminUid(verified))) {
    throw new HttpsError('permission-denied', 'Super Admin privileges required.');
  }
  return verified;
}

async function isAdminUid(auth: { uid: string; token: Record<string, unknown> }): Promise<boolean> {
  if (await isSuperAdminUid(auth)) return true;
  const adminDoc = await db.doc(`admins/${auth.uid}`).get();
  return adminDoc.exists;
}

async function assertAdmin(auth: { uid: string; token: Record<string, unknown> } | undefined) {
  const verified = await assertVerifiedAuth(auth);
  if (!(await isAdminUid(verified))) {
    throw new HttpsError('permission-denied', 'Admin or Super Admin privileges required.');
  }
  return verified;
}

/**
 * Super Admin-only role assignment (ADMIN <-> MEMBER).
 * Atomically syncs /admins/{targetUid} and /users/{targetUid}.role with audit trail.
 */
export const setUserRole = onCall(async (request) => {
  const auth = await assertSuperAdmin(request.auth);
  const { targetUid, role } = request.data as {
    targetUid: string;
    role: 'ADMIN' | 'MEMBER';
  };

  if (!targetUid || !['ADMIN', 'MEMBER'].includes(role)) {
    throw new HttpsError('invalid-argument', 'Valid targetUid and role (ADMIN|MEMBER) are required.');
  }

  const userRef = db.doc(`users/${targetUid}`);
  const adminRef = db.doc(`admins/${targetUid}`);
  const logRef = db.collection('auditLogs').doc();
  const now = admin.firestore.FieldValue.serverTimestamp();

  await db.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) throw new HttpsError('not-found', 'User profile not found.');
    if (userSnap.data()?.role === 'SUPER_ADMIN') {
      throw new HttpsError('failed-precondition', 'Cannot demote a Super Admin through this action.');
    }

    tx.update(userRef, { role, updatedAt: now });
    if (role === 'ADMIN') {
      tx.set(adminRef, { uid: targetUid, grantedAt: now });
    } else {
      tx.delete(adminRef);
    }
    tx.set(logRef, {
      logId: logRef.id,
      action: `ROLE_SET_${role}`,
      actorUid: auth.uid,
      targetPath: userRef.path,
      summary: `Super Admin assigned role ${role} to user ${targetUid}.`,
      createdAt: now,
    });
  });

  await notifyUserFcm(
    targetUid,
    'Role Updated',
    `Your Toloba account role has been updated to ${role}.`
  );

  return { ok: true, targetUid, role };
});

/**
 * Super Admin-only user creation: creates or updates Firebase Auth account by email,
 * writes /users/{uid}, /users/{uid}/private/contact, and grants /admins or /superAdmins doc.
 */
export const superAdminCreateUser = onCall(async (request) => {
  const auth = await assertSuperAdmin(request.auth);
  const { email, displayName, whatsappNumber, role } = request.data as {
    email: string;
    displayName: string;
    whatsappNumber?: string;
    role: 'SUPER_ADMIN' | 'ADMIN' | 'MEMBER';
  };

  const normalizedEmail = (email || '').trim().toLowerCase();
  if (!normalizedEmail || !displayName || !['SUPER_ADMIN', 'ADMIN', 'MEMBER'].includes(role)) {
    throw new HttpsError('invalid-argument', 'Valid email, displayName, and role required.');
  }

  let userRecord: admin.auth.UserRecord;
  try {
    userRecord = await admin.auth().getUserByEmail(normalizedEmail);
  } catch {
    userRecord = await admin.auth().createUser({
      email: normalizedEmail,
      displayName: displayName.trim(),
      emailVerified: false,
    });
  }

  const now = admin.firestore.FieldValue.serverTimestamp();
  const batch = db.batch();
  batch.set(
    db.doc(`users/${userRecord.uid}`),
    {
      uid: userRecord.uid,
      displayName: displayName.trim(),
      memberId: '',
      role,
      registrationStatus: 'APPROVED',
      createdAt: now,
      updatedAt: now,
    },
    { merge: true }
  );
  batch.set(
    db.doc(`users/${userRecord.uid}/private/contact`),
    {
      uid: userRecord.uid,
      email: normalizedEmail,
      whatsappNumber: (whatsappNumber || '').trim(),
      updatedAt: now,
    },
    { merge: true }
  );
  if (role === 'SUPER_ADMIN') {
    batch.set(db.doc(`superAdmins/${userRecord.uid}`), { uid: userRecord.uid, grantedAt: now });
  } else if (role === 'ADMIN') {
    batch.set(db.doc(`admins/${userRecord.uid}`), { uid: userRecord.uid, grantedAt: now });
  } else {
    batch.delete(db.doc(`admins/${userRecord.uid}`));
  }
  const logRef = db.collection('auditLogs').doc();
  batch.set(logRef, {
    logId: logRef.id,
    action: 'USER_ADDED_BY_SUPER_ADMIN',
    actorUid: auth.uid,
    targetPath: `users/${userRecord.uid}`,
    summary: `Added ${normalizedEmail} with role ${role}.`,
    createdAt: now,
  });
  await batch.commit();

  return { ok: true, uid: userRecord.uid, role };
});

/**
 * Automatically applies a Super Admin pre-assigned role invite on a verified user's sign-in.
 */
export const claimRoleInvite = onCall(async (request) => {
  const auth = await assertVerifiedAuth(request.auth);
  const emailLower = String(auth.token.email || '').trim().toLowerCase();
  if (!emailLower) return { claimed: false };

  const inviteSnap = await db
    .collection('roleInvites')
    .where('emailLower', '==', emailLower)
    .where('status', '==', 'INVITED')
    .limit(1)
    .get();

  if (inviteSnap.empty) return { claimed: false };
  const inviteDoc = inviteSnap.docs[0];
  const invite = inviteDoc.data();
  const role = invite.role as 'SUPER_ADMIN' | 'ADMIN' | 'MEMBER';
  const now = admin.firestore.FieldValue.serverTimestamp();

  const batch = db.batch();
  batch.set(
    db.doc(`users/${auth.uid}`),
    {
      uid: auth.uid,
      displayName: invite.displayName,
      role,
      registrationStatus: 'APPROVED',
      createdAt: now,
      updatedAt: now,
    },
    { merge: true }
  );
  if (role === 'SUPER_ADMIN') {
    batch.set(db.doc(`superAdmins/${auth.uid}`), { uid: auth.uid, grantedAt: now });
  } else if (role === 'ADMIN') {
    batch.set(db.doc(`admins/${auth.uid}`), { uid: auth.uid, grantedAt: now });
  }
  batch.update(inviteDoc.ref, { status: 'CLAIMED', claimedUid: auth.uid, updatedAt: now });
  await batch.commit();

  return { claimed: true, role };
});

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function buildWhatsAppClickToChatUrl(phone: string, text: string): string {
  const cleanDigits = phone.replace(/[^\d]/g, '');
  return `https://wa.me/${cleanDigits}?text=${encodeURIComponent(text)}`;
}

async function sendWhatsAppTemplateOrFallback(params: {
  toPhone: string;
  messageBody: string;
}): Promise<{ deliveredViaApi: boolean; fallbackUrl: string }> {
  const apiToken = process.env.WHATSAPP_BUSINESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const fallbackUrl = buildWhatsAppClickToChatUrl(params.toPhone, params.messageBody);

  if (!apiToken || !phoneNumberId) {
    return { deliveredViaApi: false, fallbackUrl };
  }

  const response = await fetch(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: params.toPhone.replace(/[^\d]/g, ''),
      type: 'text',
      text: { body: params.messageBody },
    }),
  });

  if (!response.ok) {
    return { deliveredViaApi: false, fallbackUrl };
  }
  return { deliveredViaApi: true, fallbackUrl };
}

async function notifyUserFcm(uid: string, title: string, body: string, data: Record<string, string> = {}) {
  const contactSnap = await db.doc(`users/${uid}/private/contact`).get();
  const fcmToken = contactSnap.data()?.fcmToken as string | undefined;
  if (!fcmToken) return;
  try {
    await admin.messaging().send({ token: fcmToken, notification: { title, body }, data });
  } catch {
    // Stale token ignored silently without breaking core transaction outcome
  }
}

/**
 * Atomic Thaal booking with per-event auto-incrementing numbering starting from 1.
 */
export const createThaalBooking = onCall(async (request) => {
  const auth = await assertVerifiedAuth(request.auth);
  const { eventId, beneficiaryName, beneficiaryMemberId, ownerUid, isForUnregistered } = request.data as {
    eventId: string;
    beneficiaryName: string;
    beneficiaryMemberId?: string;
    ownerUid?: string;
    isForUnregistered?: boolean;
  };

  if (!eventId || !beneficiaryName || beneficiaryName.trim().length < 2) {
    throw new HttpsError('invalid-argument', 'Valid eventId and beneficiaryName are required.');
  }

  const isCallerAdmin =
    auth.token.email === BOOTSTRAPPED_ADMIN_EMAIL || (await db.doc(`admins/${auth.uid}`).get()).exists;

  const eventRef = db.doc(`events/${eventId}`);
  const thaalRef = eventRef.collection('thaals').doc();
  const now = admin.firestore.FieldValue.serverTimestamp();

  const result = await db.runTransaction(async (tx) => {
    const eventSnap = await tx.get(eventRef);
    if (!eventSnap.exists) throw new HttpsError('not-found', 'Event not found.');
    const eventData = eventSnap.data()!;

    if (!isCallerAdmin && eventData.status !== 'OPEN') {
      throw new HttpsError('failed-precondition', 'Bookings are closed for this event.');
    }

    const thaalNumber = Number(eventData.nextThaalNumber ?? 1);
    const assignedOwnerUid = isCallerAdmin && ownerUid ? ownerUid : auth.uid;

    tx.update(eventRef, { nextThaalNumber: thaalNumber + 1, updatedAt: now });
    tx.set(thaalRef, {
      thaalId: thaalRef.id,
      eventId,
      thaalNumber,
      bookedByUid: auth.uid,
      ownerUid: assignedOwnerUid,
      beneficiaryMemberId: beneficiaryMemberId ?? '',
      beneficiaryName: beneficiaryName.trim(),
      isForUnregistered: isCallerAdmin ? Boolean(isForUnregistered) : false,
      paymentStatus: 'AWAITING_PAYMENT',
      activeGuestCount: 0,
      maxGuests: MAX_GUESTS_PER_THAAL,
      createdAt: now,
      updatedAt: now,
    });

    return { thaalId: thaalRef.id, thaalNumber };
  });

  return result;
});

/**
 * Atomic guest allocation preventing duplicate members in the same event and enforcing 8-slot cap.
 */
export const allocateGuestAtomic = onCall(async (request) => {
  const auth = await assertVerifiedAuth(request.auth);
  const { eventId, thaalId, slotNumber, memberId } = request.data as {
    eventId: string;
    thaalId: string;
    slotNumber: number;
    memberId: string;
  };

  if (!eventId || !thaalId || !memberId || !Number.isInteger(slotNumber) || slotNumber < 1 || slotNumber > 8) {
    throw new HttpsError('invalid-argument', 'Valid eventId, thaalId, slotNumber (1-8), and memberId required.');
  }

  const isCallerAdmin =
    auth.token.email === BOOTSTRAPPED_ADMIN_EMAIL || (await db.doc(`admins/${auth.uid}`).get()).exists;

  const thaalRef = db.doc(`events/${eventId}/thaals/${thaalId}`);
  const slotRef = thaalRef.collection('guests').doc(String(slotNumber));
  const lockRef = db.doc(`events/${eventId}/allocations/${memberId}`);
  const memberRef = db.doc(`members/${memberId}`);
  const now = admin.firestore.FieldValue.serverTimestamp();

  await db.runTransaction(async (tx) => {
    const [thaalSnap, slotSnap, lockSnap, memberSnap] = await Promise.all([
      tx.get(thaalRef),
      tx.get(slotRef),
      tx.get(lockRef),
      tx.get(memberRef),
    ]);

    if (!thaalSnap.exists) throw new HttpsError('not-found', 'Thaal not found.');
    const thaal = thaalSnap.data()!;

    if (!isCallerAdmin && thaal.ownerUid !== auth.uid) {
      throw new HttpsError('permission-denied', 'Only the current Thaal Owner or Committee Admin can manage guests.');
    }
    if (thaal.paymentStatus !== 'APPROVED') {
      throw new HttpsError('failed-precondition', 'Payment must be approved before unlocking guest slots.');
    }
    if (!memberSnap.exists || memberSnap.data()?.registrationStatus !== 'APPROVED') {
      throw new HttpsError('failed-precondition', 'Member must be approved by Committee Admin before allocation.');
    }
    if (lockSnap.exists) {
      const existingThaalNum = lockSnap.data()?.thaalNumber;
      throw new HttpsError('already-exists', `Already allocated to Thaal ${existingThaalNum}.`);
    }
    if (slotSnap.exists) {
      throw new HttpsError('failed-precondition', `Slot ${slotNumber} is already occupied. Use replace for declined guests.`);
    }

    const currentCount = Number(thaal.activeGuestCount ?? 0);
    if (currentCount >= MAX_GUESTS_PER_THAAL) {
      throw new HttpsError('resource-exhausted', 'This Thaal already has all 8 guest slots filled.');
    }

    const memberName = String(memberSnap.data()!.fullName);
    const thaalNumber = Number(thaal.thaalNumber);

    tx.set(lockRef, {
      eventId,
      memberId,
      memberName,
      thaalId,
      thaalNumber,
      slotNumber,
      allocatedByUid: auth.uid,
      createdAt: now,
    });
    tx.set(slotRef, {
      slotNumber,
      eventId,
      thaalId,
      thaalNumber,
      memberId,
      memberName,
      attendanceStatus: 'PENDING',
      addedByUid: auth.uid,
      createdAt: now,
      updatedAt: now,
    });
    tx.update(thaalRef, { activeGuestCount: currentCount + 1, updatedAt: now });
  });

  return { ok: true, slotNumber, memberId };
});

/**
 * Atomic replacement of a declined guest: releases old lock, enforces new lock, preserves slot capacity <= 8.
 */
export const replaceDeclinedGuestAtomic = onCall(async (request) => {
  const auth = await assertVerifiedAuth(request.auth);
  const { eventId, thaalId, slotNumber, newMemberId } = request.data as {
    eventId: string;
    thaalId: string;
    slotNumber: number;
    newMemberId: string;
  };

  const isCallerAdmin =
    auth.token.email === BOOTSTRAPPED_ADMIN_EMAIL || (await db.doc(`admins/${auth.uid}`).get()).exists;

  const thaalRef = db.doc(`events/${eventId}/thaals/${thaalId}`);
  const slotRef = thaalRef.collection('guests').doc(String(slotNumber));
  const newLockRef = db.doc(`events/${eventId}/allocations/${newMemberId}`);
  const newMemberRef = db.doc(`members/${newMemberId}`);
  const now = admin.firestore.FieldValue.serverTimestamp();

  await db.runTransaction(async (tx) => {
    const [thaalSnap, slotSnap, newLockSnap, newMemberSnap] = await Promise.all([
      tx.get(thaalRef),
      tx.get(slotRef),
      tx.get(newLockRef),
      tx.get(newMemberRef),
    ]);

    if (!thaalSnap.exists || !slotSnap.exists) throw new HttpsError('not-found', 'Thaal or slot not found.');
    const thaal = thaalSnap.data()!;
    const oldSlot = slotSnap.data()!;

    if (!isCallerAdmin && thaal.ownerUid !== auth.uid) {
      throw new HttpsError('permission-denied', 'Only the current Thaal Owner or Admin can replace guests.');
    }
    if (oldSlot.attendanceStatus !== 'DECLINED') {
      throw new HttpsError('failed-precondition', 'Only declined slots can be replaced.');
    }
    if (!newMemberSnap.exists || newMemberSnap.data()?.registrationStatus !== 'APPROVED') {
      throw new HttpsError('failed-precondition', 'Replacement member is not approved yet.');
    }
    if (newLockSnap.exists) {
      throw new HttpsError('already-exists', `Already allocated to Thaal ${newLockSnap.data()?.thaalNumber}.`);
    }

    const oldLockRef = db.doc(`events/${eventId}/allocations/${oldSlot.memberId}`);
    tx.delete(oldLockRef);
    tx.set(newLockRef, {
      eventId,
      memberId: newMemberId,
      memberName: String(newMemberSnap.data()!.fullName),
      thaalId,
      thaalNumber: Number(thaal.thaalNumber),
      slotNumber,
      allocatedByUid: auth.uid,
      createdAt: now,
    });
    tx.update(slotRef, {
      memberId: newMemberId,
      memberName: String(newMemberSnap.data()!.fullName),
      replacedMemberId: oldSlot.memberId,
      attendanceStatus: 'PENDING',
      updatedAt: now,
    });
  });

  return { ok: true };
});

/**
 * Admin-only Thaal ownership transfer with instant permission revocation for the previous owner.
 */
export const transferThaalOwnership = onCall(async (request) => {
  const auth = await assertAdmin(request.auth);
  const { eventId, thaalId, newOwnerUid } = request.data as {
    eventId: string;
    thaalId: string;
    newOwnerUid: string;
  };
  if (!eventId || !thaalId || !newOwnerUid) {
    throw new HttpsError('invalid-argument', 'eventId, thaalId, and newOwnerUid are required.');
  }

  const thaalRef = db.doc(`events/${eventId}/thaals/${thaalId}`);
  const logRef = db.collection('auditLogs').doc();
  const now = admin.firestore.FieldValue.serverTimestamp();

  const { oldOwnerUid, thaalNumber } = await db.runTransaction(async (tx) => {
    const snap = await tx.get(thaalRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Thaal not found.');
    const previous = String(snap.data()!.ownerUid);
    const num = Number(snap.data()!.thaalNumber);
    tx.update(thaalRef, { ownerUid: newOwnerUid, updatedAt: now });
    tx.set(logRef, {
      logId: logRef.id,
      action: 'OWNERSHIP_TRANSFER',
      actorUid: auth.uid,
      targetPath: thaalRef.path,
      summary: `Transferred Thaal ${num} ownership from ${previous} to ${newOwnerUid}.`,
      createdAt: now,
    });
    return { oldOwnerUid: previous, thaalNumber: num };
  });

  await Promise.all([
    notifyUserFcm(newOwnerUid, 'Thaal Ownership Assigned', `You can now manage guests for Thaal ${thaalNumber}.`),
    notifyUserFcm(oldOwnerUid, 'Thaal Ownership Transferred', `Editing access for Thaal ${thaalNumber} has been transferred.`),
  ]);

  return { ok: true, oldOwnerUid, newOwnerUid };
});

/**
 * Admin-only payment approval / rejection syncing parent Thaal status atomically.
 */
export const reviewPayment = onCall(async (request) => {
  const auth = await assertAdmin(request.auth);
  const { paymentId, decision, rejectionReason } = request.data as {
    paymentId: string;
    decision: 'APPROVED' | 'REJECTED';
    rejectionReason?: string;
  };

  if (!paymentId || !['APPROVED', 'REJECTED'].includes(decision)) {
    throw new HttpsError('invalid-argument', 'Valid paymentId and decision (APPROVED|REJECTED) required.');
  }

  const payRef = db.doc(`payments/${paymentId}`);
  const logRef = db.collection('auditLogs').doc();
  const now = admin.firestore.FieldValue.serverTimestamp();

  const { payerUid, thaalNumber } = await db.runTransaction(async (tx) => {
    const paySnap = await tx.get(payRef);
    if (!paySnap.exists) throw new HttpsError('not-found', 'Payment record not found.');
    const pay = paySnap.data()!;
    const thaalRef = db.doc(`events/${pay.eventId}/thaals/${pay.thaalId}`);

    tx.update(payRef, {
      status: decision,
      rejectionReason: decision === 'REJECTED' ? (rejectionReason ?? 'Proof could not be verified.') : '',
      reviewedByUid: auth.uid,
      reviewedAt: now,
      updatedAt: now,
    });
    tx.update(thaalRef, { paymentStatus: decision, updatedAt: now });
    tx.set(logRef, {
      logId: logRef.id,
      action: `PAYMENT_${decision}`,
      actorUid: auth.uid,
      targetPath: payRef.path,
      summary: `Payment ${paymentId} for Thaal ${pay.thaalNumber} marked ${decision}.`,
      createdAt: now,
    });

    return { payerUid: String(pay.payerUid), thaalNumber: Number(pay.thaalNumber) };
  });

  await notifyUserFcm(
    payerUid,
    decision === 'APPROVED' ? 'Payment Approved' : 'Payment Rejected',
    decision === 'APPROVED'
      ? `Thaal ${thaalNumber} is unlocked. You can now allocate up to 8 guests.`
      : `Payment for Thaal ${thaalNumber} was rejected: ${rejectionReason ?? 'Please resubmit.'}`
  );

  return { ok: true, decision };
});

/**
 * Generate a unique WhatsApp invitation link with server-managed hashed token.
 * Sends via WhatsApp Business Cloud API if configured, otherwise returns click-to-chat fallback URL.
 */
export const sendWhatsAppGuestInvite = onCall(async (request) => {
  const auth = await assertVerifiedAuth(request.auth);
  const { eventId, thaalId, slotNumber, manualConfirmationNotice } = request.data as {
    eventId: string;
    thaalId: string;
    slotNumber: number;
    manualConfirmationNotice?: boolean;
  };

  const thaalSnap = await db.doc(`events/${eventId}/thaals/${thaalId}`).get();
  if (!thaalSnap.exists) throw new HttpsError('not-found', 'Thaal not found.');
  const thaal = thaalSnap.data()!;
  const isCallerAdmin =
    auth.token.email === BOOTSTRAPPED_ADMIN_EMAIL || (await db.doc(`admins/${auth.uid}`).get()).exists;
  if (!isCallerAdmin && thaal.ownerUid !== auth.uid) {
    throw new HttpsError('permission-denied', 'Not authorized to send invitations for this Thaal.');
  }

  const slotRef = db.doc(`events/${eventId}/thaals/${thaalId}/guests/${slotNumber}`);
  const [slotSnap, eventSnap] = await Promise.all([slotRef.get(), db.doc(`events/${eventId}`).get()]);
  if (!slotSnap.exists || !eventSnap.exists) throw new HttpsError('not-found', 'Slot or event not found.');

  const slot = slotSnap.data()!;
  const event = eventSnap.data()!;
  const privateMemberSnap = await db.doc(`members/${slot.memberId}/private/info`).get();
  const whatsappNumber = String(privateMemberSnap.data()?.whatsappNumber ?? '');
  if (!whatsappNumber) {
    throw new HttpsError('failed-precondition', 'No WhatsApp number on file for this member.');
  }

  let messageBody: string;
  if (manualConfirmationNotice) {
    messageBody = `Salaam ${slot.memberName}, your seat at ${event.name} (${event.eventDate}, ${event.eventTime} at ${event.venue}) for Thaal ${thaal.thaalNumber} has been confirmed following our call.`;
  } else {
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = hashToken(rawToken);
    const expiresAt = admin.firestore.Timestamp.fromDate(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000));
    await db.doc(`inviteTokens/${tokenHash}`).set({
      tokenHash,
      eventId,
      thaalId,
      slotNumber,
      memberId: slot.memberId,
      used: false,
      expiresAt,
    });
    const baseUrl = process.env.CONFIRMATION_BASE_URL || 'https://active-choir-d4flp.web.app/rsvp';
    messageBody = `Salaam ${slot.memberName}, you are invited to ${event.name} on ${event.eventDate} at ${event.eventTime} (${event.venue}) — Thaal ${thaal.thaalNumber}. Confirm or decline: ${baseUrl}?token=${rawToken}`;
  }

  const delivery = await sendWhatsAppTemplateOrFallback({ toPhone: whatsappNumber, messageBody });
  if (!manualConfirmationNotice) {
    await slotRef.update({
      attendanceStatus: 'INVITATION_SENT',
      whatsappSentAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }

  return delivery;
});

/**
 * Public HTTP RSVP confirmation endpoint validating one-time hashed invite token.
 */
export const confirmGuestByToken = onRequest(async (req, res) => {
  const token = String(req.query.token || req.body?.token || '');
  const responseChoice = String(req.query.action || req.body?.action || '').toUpperCase();

  if (!token || !['CONFIRM', 'DECLINE'].includes(responseChoice)) {
    res.status(400).json({ error: 'Valid token and action (CONFIRM|DECLINE) required.' });
    return;
  }

  const tokenHash = hashToken(token);
  const tokenRef = db.doc(`inviteTokens/${tokenHash}`);

  try {
    const outcome = await db.runTransaction(async (tx) => {
      const tokenSnap = await tx.get(tokenRef);
      if (!tokenSnap.exists) throw new Error('Invalid confirmation link.');
      const t = tokenSnap.data()!;
      if (t.used) throw new Error('This confirmation link has already been used.');
      if (t.expiresAt.toDate() < new Date()) throw new Error('This confirmation link has expired.');

      const slotRef = db.doc(`events/${t.eventId}/thaals/${t.thaalId}/guests/${t.slotNumber}`);
      const thaalSnap = await tx.get(db.doc(`events/${t.eventId}/thaals/${t.thaalId}`));
      const slotSnap = await tx.get(slotRef);
      if (!slotSnap.exists || !thaalSnap.exists) throw new Error('Guest slot no longer exists.');

      const now = admin.firestore.FieldValue.serverTimestamp();
      tx.update(tokenRef, { used: true });
      tx.update(slotRef, {
        attendanceStatus: responseChoice === 'CONFIRM' ? 'CONFIRMED_WHATSAPP' : 'DECLINED',
        ...(responseChoice === 'CONFIRM' ? { confirmedAt: now } : { declinedAt: now }),
        updatedAt: now,
      });

      return {
        ownerUid: String(thaalSnap.data()!.ownerUid),
        thaalNumber: Number(thaalSnap.data()!.thaalNumber),
        memberName: String(slotSnap.data()!.memberName),
      };
    });

    if (responseChoice === 'DECLINE') {
      await notifyUserFcm(
        outcome.ownerUid,
        'Guest Declined',
        `${outcome.memberName} declined the invitation for Thaal ${outcome.thaalNumber}. You can now replace this slot.`
      );
    }

    res.status(200).json({ ok: true, status: responseChoice === 'CONFIRM' ? 'CONFIRMED_WHATSAPP' : 'DECLINED' });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to process RSVP.' });
  }
});

/**
 * Scheduled job closing events whose bookingCloseAt timestamp has passed when autoCloseEnabled is true.
 */
export const autoCloseExpiredEvents = onSchedule('every 15 minutes', async () => {
  const now = admin.firestore.Timestamp.now();
  const snap = await db
    .collection('events')
    .where('status', '==', 'OPEN')
    .where('autoCloseEnabled', '==', true)
    .where('bookingCloseAt', '<=', now)
    .limit(50)
    .get();

  const batch = db.batch();
  snap.docs.forEach((docSnap) => {
    batch.update(docSnap.ref, { status: 'CLOSED', updatedAt: admin.firestore.FieldValue.serverTimestamp() });
  });
  if (!snap.empty) await batch.commit();
});
