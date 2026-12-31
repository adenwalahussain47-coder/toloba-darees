import { useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  getDownloadURL,
  ref as storageRef,
  uploadBytes,
} from 'firebase/storage';
import {
  CalendarDays,
  Check,
  Code2,
  CreditCard,
  Download,
  ExternalLink,
  Home,
  LogOut,
  Plus,
  Search,
  Send,
  Shield,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  storage,
  testConnection,
} from './lib/firebase';
import { downloadCsv } from './lib/csv';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CodeBrowser } from './components/CodeBrowser';
import { RoleManagementView } from './components/RoleManagementView';
import { WhatsAppInviteComposer } from './components/WhatsAppInviteComposer';
import type {
  AllocationLock,
  AttendanceStatus,
  GuestSlot,
  Member,
  MemberRequest,
  PaymentRecord,
  Thaal,
  TolobaEvent,
  UserProfile,
} from './types/toloba';

type Tab = 'home' | 'events' | 'guests' | 'payments' | 'roles' | 'code';

const BOOTSTRAPPED_ADMIN_EMAIL = 'adenwalahussain47@gmail.com';

const NAV_TABS: { id: Tab; label: string; Icon: typeof CalendarDays; adminOnly?: boolean }[] = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'events', label: 'Events', Icon: CalendarDays },
  { id: 'guests', label: 'Guests', Icon: Users },
  { id: 'payments', label: 'Payments', Icon: CreditCard },
  { id: 'roles', label: 'Roles', Icon: Shield, adminOnly: true },
  { id: 'code', label: 'Code', Icon: Code2, adminOnly: true },
];

const ATTENDANCE_OPTIONS: { value: AttendanceStatus; label: string }[] = [
  { value: 'INVITATION_SENT', label: 'Invited' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'CONFIRMED_WHATSAPP', label: 'WhatsApp' },
  { value: 'CONFIRMED_MANUAL', label: 'Manual' },
  { value: 'DECLINED', label: 'Declined' },
];

function sanitizeId(prefix: string) {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase();
  return `${prefix}_${rand}`;
}

function formatSentTime(ts: unknown): string | null {
  if (!ts || typeof ts !== 'object') return null;
  const maybe = ts as { toDate?: () => Date };
  if (typeof maybe.toDate !== 'function') return null;
  const d = maybe.toDate();
  return d.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function TolobaWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [tab, setTab] = useState<Tab>('home');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [events, setEvents] = useState<TolobaEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [thaals, setThaals] = useState<Thaal[]>([]);
  const [selectedThaalId, setSelectedThaalId] = useState<string>('');
  const [guests, setGuests] = useState<GuestSlot[]>([]);
  const [allocations, setAllocations] = useState<Record<string, AllocationLock>>({});
  const [members, setMembers] = useState<Member[]>([]);
  const [memberRequests, setMemberRequests] = useState<MemberRequest[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);

  // Simple interactive toggles
  const [showNewEventForm, setShowNewEventForm] = useState(false);
  const [showBookForm, setShowBookForm] = useState(false);
  const [showAddMemberForm, setShowAddMemberForm] = useState(false);

  // Forms
  const [newEventName, setNewEventName] = useState('Dares & Jamman — 16th');
  const [newEventDate, setNewEventDate] = useState('2027-01-16');
  const [newEventTime, setNewEventTime] = useState('19:30');
  const [newEventVenue, setNewEventVenue] = useState('Toloba Community Hall');
  const [newEventPrice, setNewEventPrice] = useState('2400');
  const [newEventUpi, setNewEventUpi] = useState('toloba.committee@upi');
  const [beneficiaryName, setBeneficiaryName] = useState('');
  const [bookUnregistered, setBookUnregistered] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [reqName, setReqName] = useState('');
  const [reqPhone, setReqPhone] = useState('');
  const [upiRef, setUpiRef] = useState('');
  const [transferUid, setTransferUid] = useState('');
  const [transferringThaalId, setTransferringThaalId] = useState<string | null>(null);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [previewAsMember, setPreviewAsMember] = useState(false);
  const [invitingSlotNumber, setInvitingSlotNumber] = useState<number | null>(null);
  const [savedPhones, setSavedPhones] = useState<Record<string, string>>({});
  const [loadingPhoneFor, setLoadingPhoneFor] = useState<string | null>(null);

  const isSuperAdmin =
    Boolean(user?.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL) ||
    profile?.role === 'SUPER_ADMIN';

  const isAdmin = isSuperAdmin || profile?.role === 'ADMIN';
  const effectiveIsSuperAdmin = isSuperAdmin && !previewAsMember;
  const effectiveIsAdmin = isAdmin && !previewAsMember;

  // Scope visible records in Member preview to mirror actual Firestore rules for Members
  const visibleEvents = useMemo(
    () =>
      effectiveIsAdmin
        ? events
        : events.filter((e) => e.status === 'OPEN' || e.status === 'CLOSED'),
    [events, effectiveIsAdmin]
  );

  const visibleThaals = useMemo(
    () =>
      effectiveIsAdmin
        ? thaals
        : thaals.filter((t) => t.bookedByUid === user?.uid || t.ownerUid === user?.uid),
    [thaals, effectiveIsAdmin, user?.uid]
  );

  const visibleMembers = useMemo(
    () =>
      effectiveIsAdmin
        ? members
        : members.filter((m) => m.registrationStatus === 'APPROVED'),
    [members, effectiveIsAdmin]
  );

  const visibleMemberRequests = useMemo(
    () =>
      effectiveIsAdmin
        ? memberRequests
        : memberRequests.filter((r) => r.requestedByUid === user?.uid),
    [memberRequests, effectiveIsAdmin, user?.uid]
  );

  const visiblePayments = useMemo(
    () =>
      effectiveIsAdmin
        ? payments
        : payments.filter((p) => p.payerUid === user?.uid),
    [payments, effectiveIsAdmin, user?.uid]
  );

  const visibleNavTabs = useMemo(
    () => NAV_TABS.filter((t) => !t.adminOnly || effectiveIsAdmin),
    [effectiveIsAdmin]
  );

  const selectedEvent = useMemo(
    () => visibleEvents.find((e) => e.eventId === selectedEventId) || visibleEvents[0] || null,
    [visibleEvents, selectedEventId]
  );

  const selectedThaal = useMemo(
    () => visibleThaals.find((t) => t.thaalId === selectedThaalId) || visibleThaals[0] || null,
    [visibleThaals, selectedThaalId]
  );

  const effectiveCanEditSelectedThaal =
    effectiveIsAdmin || (Boolean(selectedThaal) && selectedThaal?.ownerUid === user?.uid);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      if (fbUser) {
        try {
          const userRef = doc(db, 'users', fbUser.uid);
          const snap = await getDoc(userRef);
          const bootstrapped =
            fbUser.emailVerified && fbUser.email === BOOTSTRAPPED_ADMIN_EMAIL;
          if (!snap.exists()) {
            const initial: UserProfile = {
              uid: fbUser.uid,
              displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'Member',
              role: bootstrapped ? 'SUPER_ADMIN' : 'MEMBER',
              registrationStatus: bootstrapped ? 'APPROVED' : 'PENDING',
            };
            await setDoc(userRef, {
              ...initial,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            await setDoc(doc(db, 'users', fbUser.uid, 'private', 'contact'), {
              uid: fbUser.uid,
              email: fbUser.email || '',
              whatsappNumber: '',
              updatedAt: serverTimestamp(),
            });
            setProfile(initial);
          } else {
            setProfile(snap.data() as UserProfile);
          }
        } catch (err) {
          setErrorBanner(err instanceof Error ? err.message : 'Unable to load profile.');
        }
      } else {
        setProfile(null);
        setEvents([]);
        setThaals([]);
        setGuests([]);
        setAllocations({});
        setMembers([]);
        setMemberRequests([]);
        setPayments([]);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    const eventsQ = isAdmin
      ? query(collection(db, 'events'), limit(30))
      : query(collection(db, 'events'), where('status', 'in', ['OPEN', 'CLOSED']), limit(30));

    const unsubEvents = onSnapshot(
      eventsQ,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as TolobaEvent);
        setEvents(list);
        if (!selectedEventId && list[0]) setSelectedEventId(list[0].eventId);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'events')
    );

    const membersQ = isAdmin
      ? query(collection(db, 'members'), limit(200))
      : query(collection(db, 'members'), where('registrationStatus', '==', 'APPROVED'), limit(200));

    const unsubMembers = onSnapshot(
      membersQ,
      (snap) => setMembers(snap.docs.map((d) => d.data() as Member)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'members')
    );

    const reqQ = isAdmin
      ? query(collection(db, 'memberRequests'), limit(100))
      : query(collection(db, 'memberRequests'), where('requestedByUid', '==', user.uid), limit(100));

    const unsubReqs = onSnapshot(
      reqQ,
      (snap) => setMemberRequests(snap.docs.map((d) => d.data() as MemberRequest)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'memberRequests')
    );

    const payQ = isAdmin
      ? query(collection(db, 'payments'), limit(150))
      : query(collection(db, 'payments'), where('payerUid', '==', user.uid), limit(150));

    const unsubPays = onSnapshot(
      payQ,
      (snap) => setPayments(snap.docs.map((d) => d.data() as PaymentRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
    );

    return () => {
      unsubEvents();
      unsubMembers();
      unsubReqs();
      unsubPays();
    };
  }, [authReady, user, isAdmin, selectedEventId]);

  useEffect(() => {
    if (!authReady || !user || !selectedEvent?.eventId) return;
    const eventId = selectedEvent.eventId;

    const thaalsQ = isAdmin
      ? query(collection(db, 'events', eventId, 'thaals'), limit(100))
      : query(collection(db, 'events', eventId, 'thaals'), where('bookedByUid', '==', user.uid), limit(100));

    const unsubThaals = onSnapshot(
      thaalsQ,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Thaal)
          .sort((a, b) => a.thaalNumber - b.thaalNumber);
        setThaals(list);
        if (!selectedThaalId && list[0]) setSelectedThaalId(list[0].thaalId);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `events/${eventId}/thaals`)
    );

    const allocQ = query(
      collection(db, 'events', eventId, 'allocations'),
      where('eventId', '==', eventId),
      limit(500)
    );
    const unsubAlloc = onSnapshot(
      allocQ,
      (snap) => {
        const map: Record<string, AllocationLock> = {};
        snap.docs.forEach((d) => {
          map[d.id] = d.data() as AllocationLock;
        });
        setAllocations(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `events/${eventId}/allocations`)
    );

    return () => {
      unsubThaals();
      unsubAlloc();
    };
  }, [authReady, user, isAdmin, selectedEvent?.eventId, selectedThaalId]);

  useEffect(() => {
    if (!authReady || !user || !selectedEvent?.eventId || !selectedThaal?.thaalId) {
      setGuests([]);
      return;
    }
    const path = `events/${selectedEvent.eventId}/thaals/${selectedThaal.thaalId}/guests`;
    const unsub = onSnapshot(
      query(collection(db, path), limit(8)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as GuestSlot)
          .sort((a, b) => a.slotNumber - b.slotNumber);
        setGuests(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, user, selectedEvent?.eventId, selectedThaal?.thaalId]);

  const showSuccess = (msg: string) => {
    setErrorBanner(null);
    setNotice(msg);
  };

  const handleSignIn = async () => {
    setErrorBanner(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Sign in failed.');
    }
  };

  const handleCreateEvent = async () => {
    if (!user || !isAdmin) return;
    const price = Number(newEventPrice);
    if (newEventName.trim().length < 3 || !Number.isFinite(price) || price <= 0) {
      setErrorBanner('Enter a valid event name and positive Thaal price.');
      return;
    }
    const eventId = sanitizeId('EVT');
    try {
      await setDoc(doc(db, 'events', eventId), {
        eventId,
        name: newEventName.trim(),
        eventDate: newEventDate,
        eventTime: newEventTime,
        venue: newEventVenue.trim(),
        thaalPriceInr: price,
        bookingOpenAt: serverTimestamp(),
        bookingCloseAt: Timestamp.fromDate(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)),
        status: 'OPEN',
        autoCloseEnabled: true,
        nextThaalNumber: 1,
        upiVpa: newEventUpi.trim(),
        upiMerchantName: 'Toloba Committee',
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSelectedEventId(eventId);
      setShowNewEventForm(false);
      showSuccess(`Created "${newEventName.trim()}" starting at Thaal #1.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `events/${eventId}`);
    }
  };

  const handleToggleEventStatus = async (ev: TolobaEvent) => {
    if (!isAdmin) return;
    const nextStatus = ev.status === 'OPEN' ? 'CLOSED' : 'OPEN';
    try {
      await updateDoc(doc(db, 'events', ev.eventId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      showSuccess(`${ev.name} is now ${nextStatus}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${ev.eventId}`);
    }
  };

  const handleBookThaal = async () => {
    if (!user || !selectedEvent || beneficiaryName.trim().length < 2) {
      setErrorBanner('Enter a beneficiary full name.');
      return;
    }
    const eventRef = doc(db, 'events', selectedEvent.eventId);
    const thaalId = sanitizeId('THL');
    const thaalRef = doc(db, 'events', selectedEvent.eventId, 'thaals', thaalId);
    try {
      const assignedNum = await runTransaction(db, async (tx) => {
        const evSnap = await tx.get(eventRef);
        if (!evSnap.exists()) throw new Error('Event not found.');
        const evData = evSnap.data() as TolobaEvent;
        const nextNum = Number(evData.nextThaalNumber ?? 1);
        tx.update(eventRef, { nextThaalNumber: nextNum + 1, updatedAt: serverTimestamp() });
        tx.set(thaalRef, {
          thaalId,
          eventId: selectedEvent.eventId,
          thaalNumber: nextNum,
          bookedByUid: user.uid,
          ownerUid: user.uid,
          beneficiaryMemberId: '',
          beneficiaryName: beneficiaryName.trim(),
          isForUnregistered: isAdmin ? bookUnregistered : false,
          paymentStatus: 'AWAITING_PAYMENT',
          activeGuestCount: 0,
          maxGuests: 8,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return nextNum;
      });
      setBeneficiaryName('');
      setShowBookForm(false);
      setSelectedThaalId(thaalId);
      showSuccess(`Booked Thaal #${assignedNum}. Submit payment proof to unlock 8 guest slots.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to book Thaal.');
    }
  };

  const handleUploadQrCode = async (file: File | null) => {
    if (!file || !selectedEvent || !isSuperAdmin) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrorBanner('Upload a PNG, JPG, or WebP QR code image.');
      return;
    }
    if (file.size >= 2 * 1024 * 1024) {
      setErrorBanner('QR code image must be smaller than 2 MB.');
      return;
    }
    setUploadingQr(true);
    setErrorBanner(null);
    try {
      const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
      const path = `events/${selectedEvent.eventId}/upi/qr_${Date.now()}.${ext}`;
      const fileRef = storageRef(storage, path);
      await uploadBytes(fileRef, file, { contentType: file.type });
      const downloadUrl = await getDownloadURL(fileRef);
      await updateDoc(doc(db, 'events', selectedEvent.eventId), {
        upiQrStoragePath: path,
        upiQrUrl: downloadUrl,
        updatedAt: serverTimestamp(),
      });
      showSuccess('Payment QR code uploaded.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to upload QR code image.');
    } finally {
      setUploadingQr(false);
    }
  };

  const handleSubmitPayment = async (thaal: Thaal) => {
    if (!user || !selectedEvent || upiRef.trim().length < 4) {
      setErrorBanner('Enter a valid UPI reference (4+ characters).');
      return;
    }
    const paymentId = sanitizeId('PAY');
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'payments', paymentId), {
        paymentId,
        eventId: thaal.eventId,
        thaalId: thaal.thaalId,
        thaalNumber: thaal.thaalNumber,
        payerUid: user.uid,
        amountInr: selectedEvent.thaalPriceInr,
        method: 'UPI_MANUAL',
        upiTransactionRef: upiRef.trim(),
        screenshotStoragePath: '',
        status: 'PENDING_APPROVAL',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'events', thaal.eventId, 'thaals', thaal.thaalId), {
        paymentStatus: 'PENDING_APPROVAL',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setUpiRef('');
      showSuccess(`Submitted proof for Thaal #${thaal.thaalNumber}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `payments/${paymentId}`);
    }
  };

  const handleReviewPayment = async (p: PaymentRecord, approve: boolean) => {
    if (!user || !isAdmin) return;
    const status = approve ? 'APPROVED' : 'REJECTED';
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'payments', p.paymentId), {
        status,
        rejectionReason: approve ? '' : 'Reference not verified.',
        reviewedByUid: user.uid,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'events', p.eventId, 'thaals', p.thaalId), {
        paymentStatus: status,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      showSuccess(`Thaal #${p.thaalNumber} payment ${status.toLowerCase()}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `payments/${p.paymentId}`);
    }
  };

  const handleTransferOwnership = async (thaal: Thaal) => {
    if (!isAdmin || !transferUid.trim()) return;
    try {
      await updateDoc(doc(db, 'events', thaal.eventId, 'thaals', thaal.thaalId), {
        ownerUid: transferUid.trim(),
        updatedAt: serverTimestamp(),
      });
      setTransferUid('');
      setTransferringThaalId(null);
      showSuccess(`Thaal #${thaal.thaalNumber} transferred. Old owner access revoked.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${thaal.eventId}/thaals/${thaal.thaalId}`);
    }
  };

  const handleSubmitMemberRequest = async () => {
    if (!user || reqName.trim().length < 2 || reqPhone.trim().length < 7) {
      setErrorBanner('Enter a full name and WhatsApp number.');
      return;
    }
    const requestId = sanitizeId('REQ');
    try {
      await setDoc(doc(db, 'memberRequests', requestId), {
        requestId,
        fullName: reqName.trim(),
        searchNameLower: reqName.trim().toLowerCase(),
        whatsappNumber: reqPhone.trim(),
        requestedByUid: user.uid,
        status: 'PENDING',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setReqName('');
      setReqPhone('');
      setShowAddMemberForm(false);
      showSuccess('Member request sent for Admin approval.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `memberRequests/${requestId}`);
    }
  };

  const handleApproveMemberRequest = async (req: MemberRequest, approve: boolean) => {
    if (!user || !isAdmin) return;
    try {
      if (approve) {
        const memberId = sanitizeId('MEM');
        const digits = req.whatsappNumber.replace(/\D/g, '');
        const batch = writeBatch(db);
        batch.set(doc(db, 'members', memberId), {
          memberId,
          fullName: req.fullName,
          searchNameLower: req.searchNameLower,
          whatsappLast4: digits.slice(-4),
          registrationStatus: 'APPROVED',
          requestedByUid: req.requestedByUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'members', memberId, 'private', 'info'), {
          memberId,
          whatsappNumber: req.whatsappNumber,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'memberRequests', req.requestId), {
          status: 'APPROVED',
          approvedMemberId: memberId,
          reviewedByUid: user.uid,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        showSuccess(`${req.fullName} approved (${memberId}).`);
      } else {
        await updateDoc(doc(db, 'memberRequests', req.requestId), {
          status: 'REJECTED',
          reviewedByUid: user.uid,
          updatedAt: serverTimestamp(),
        });
        showSuccess(`Rejected ${req.fullName}.`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `memberRequests/${req.requestId}`);
    }
  };

  const handleAllocateGuest = async (member: Member) => {
    if (!user || !selectedEvent || !selectedThaal) return;
    if (selectedThaal.paymentStatus !== 'APPROVED') {
      setErrorBanner('Approve payment first to unlock 8 guest slots.');
      return;
    }
    const existingLock = allocations[member.memberId];
    if (existingLock) {
      setErrorBanner(`Already allocated to Thaal ${existingLock.thaalNumber}.`);
      return;
    }
    const emptySlot = [1, 2, 3, 4, 5, 6, 7, 8].find(
      (n) => !guests.some((g) => g.slotNumber === n)
    );
    if (!emptySlot) {
      setErrorBanner('All 8 slots are filled.');
      return;
    }

    const thaalRef = doc(db, 'events', selectedEvent.eventId, 'thaals', selectedThaal.thaalId);
    const lockRef = doc(db, 'events', selectedEvent.eventId, 'allocations', member.memberId);
    const slotRef = doc(
      db,
      'events',
      selectedEvent.eventId,
      'thaals',
      selectedThaal.thaalId,
      'guests',
      String(emptySlot)
    );

    try {
      await runTransaction(db, async (tx) => {
        const [thaalSnap, lockSnap] = await Promise.all([tx.get(thaalRef), tx.get(lockRef)]);
        if (!thaalSnap.exists()) throw new Error('Thaal missing.');
        if (lockSnap.exists()) {
          throw new Error(`Already allocated to Thaal ${lockSnap.data().thaalNumber}.`);
        }
        const activeCount = Number(thaalSnap.data().activeGuestCount ?? 0);
        if (activeCount >= 8) throw new Error('Maximum 8 guests allowed.');

        tx.set(lockRef, {
          eventId: selectedEvent.eventId,
          memberId: member.memberId,
          memberName: member.fullName,
          thaalId: selectedThaal.thaalId,
          thaalNumber: selectedThaal.thaalNumber,
          slotNumber: emptySlot,
          allocatedByUid: user.uid,
          createdAt: serverTimestamp(),
        });
        tx.set(slotRef, {
          slotNumber: emptySlot,
          eventId: selectedEvent.eventId,
          thaalId: selectedThaal.thaalId,
          thaalNumber: selectedThaal.thaalNumber,
          memberId: member.memberId,
          memberName: member.fullName,
          attendanceStatus: 'PENDING',
          addedByUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        tx.update(thaalRef, { activeGuestCount: activeCount + 1, updatedAt: serverTimestamp() });
      });
      showSuccess(`${member.fullName} added to Slot ${emptySlot}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Allocation blocked.');
    }
  };

  const handleUpdateAttendance = async (slot: GuestSlot, status: AttendanceStatus) => {
    const path = `events/${slot.eventId}/thaals/${slot.thaalId}/guests/${slot.slotNumber}`;
    try {
      await updateDoc(doc(db, path), {
        attendanceStatus: status,
        ...(status === 'CONFIRMED_MANUAL' || status === 'CONFIRMED_WHATSAPP'
          ? { confirmedAt: serverTimestamp() }
          : {}),
        ...(status === 'DECLINED' ? { declinedAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleOpenInvite = async (slot: GuestSlot) => {
    if (!effectiveCanEditSelectedThaal) {
      setErrorBanner('Only the Thaal Owner can send WhatsApp invitations.');
      return;
    }
    if (invitingSlotNumber === slot.slotNumber) {
      setInvitingSlotNumber(null);
      return;
    }
    setInvitingSlotNumber(slot.slotNumber);
    if (savedPhones[slot.memberId]) return;

    const reqMatch = memberRequests.find(
      (r) => r.approvedMemberId === slot.memberId && r.whatsappNumber
    );
    if (reqMatch) {
      setSavedPhones((prev) => ({ ...prev, [slot.memberId]: reqMatch.whatsappNumber }));
      return;
    }

    if (isAdmin) {
      setLoadingPhoneFor(slot.memberId);
      try {
        const infoSnap = await getDoc(doc(db, 'members', slot.memberId, 'private', 'info'));
        const num = infoSnap.exists() ? String(infoSnap.data().whatsappNumber || '') : '';
        if (num) {
          setSavedPhones((prev) => ({ ...prev, [slot.memberId]: num }));
        }
      } catch {
        // Fallback: owner can enter the guest's WhatsApp number manually.
      } finally {
        setLoadingPhoneFor((cur) => (cur === slot.memberId ? null : cur));
      }
    }
  };

  const handleMarkInviteSent = async (slot: GuestSlot, phoneUsed: string) => {
    if (!effectiveCanEditSelectedThaal) return;
    const path = `events/${slot.eventId}/thaals/${slot.thaalId}/guests/${slot.slotNumber}`;
    const keepStatus =
      slot.attendanceStatus === 'CONFIRMED_WHATSAPP' ||
      slot.attendanceStatus === 'CONFIRMED_MANUAL' ||
      slot.attendanceStatus === 'DECLINED';
    setSavedPhones((prev) => ({ ...prev, [slot.memberId]: phoneUsed }));
    try {
      await updateDoc(doc(db, path), {
        ...(keepStatus ? {} : { attendanceStatus: 'INVITATION_SENT' as AttendanceStatus }),
        whatsappSentAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setInvitingSlotNumber(null);
      showSuccess(`WhatsApp invitation opened for ${slot.memberName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleRemoveGuest = async (slot: GuestSlot) => {
    const thaalRef = doc(db, 'events', slot.eventId, 'thaals', slot.thaalId);
    const lockRef = doc(db, 'events', slot.eventId, 'allocations', slot.memberId);
    const slotRef = doc(
      db,
      'events',
      slot.eventId,
      'thaals',
      slot.thaalId,
      'guests',
      String(slot.slotNumber)
    );
    try {
      await runTransaction(db, async (tx) => {
        const thaalSnap = await tx.get(thaalRef);
        const current = Number(thaalSnap.data()?.activeGuestCount ?? 1);
        tx.delete(slotRef);
        tx.delete(lockRef);
        tx.update(thaalRef, {
          activeGuestCount: Math.max(0, current - 1),
          updatedAt: serverTimestamp(),
        });
      });
      showSuccess(`Removed ${slot.memberName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, slotRef.path);
    }
  };

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return visibleMembers.filter(
      (m) =>
        !q ||
        m.fullName.toLowerCase().includes(q) ||
        m.memberId.toLowerCase().includes(q) ||
        (m.whatsappLast4 && m.whatsappLast4.includes(q))
    );
  }, [visibleMembers, memberSearch]);

  const pendingPaymentsCount = visiblePayments.filter((p) => p.status === 'PENDING_APPROVAL').length;
  const pendingRequestsCount = visibleMemberRequests.filter((r) => r.status === 'PENDING').length;

  const canSignInPrompt = !user && !(isAdmin && tab === 'code');

  return (
    <div className="min-h-screen bg-[#f8faf9] text-[#10241d]">
      {/* Minimal Top Bar */}
      <header className="bg-white border-b border-[#e3eae6] sticky top-0 z-30">
        <div className="max-w-[1120px] mx-auto px-5 h-14 flex items-center justify-between gap-6">
          <button
            onClick={() => setTab('home')}
            className="text-xl font-display font-semibold tracking-tight text-[#064e3b] whitespace-nowrap shrink-0"
          >
            TOLOBA
          </button>

          <div className="shrink-0 flex items-center gap-2">
            {user && isAdmin && (
              <div
                role="group"
                aria-label="Preview view"
                className="inline-flex border border-[#d6e0da] rounded-full bg-[#f8faf9] p-0.5 text-[11px] font-medium"
              >
                <button
                  onClick={() => setPreviewAsMember(false)}
                  className={`px-2.5 py-1 rounded-full transition-colors whitespace-nowrap ${
                    !previewAsMember
                      ? 'bg-[#064e3b] text-white'
                      : 'text-[#4b635b] hover:text-[#064e3b]'
                  }`}
                >
                  Admin
                </button>
                <button
                  onClick={() => {
                    setPreviewAsMember(true);
                    if (tab === 'roles' || tab === 'code') setTab('home');
                  }}
                  className={`px-2.5 py-1 rounded-full transition-colors whitespace-nowrap ${
                    previewAsMember
                      ? 'bg-[#064e3b] text-white'
                      : 'text-[#4b635b] hover:text-[#064e3b]'
                  }`}
                >
                  Member
                </button>
              </div>
            )}
            {user ? (
              <button
                onClick={() => void signOut(auth)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#d6e0da] rounded-full text-[#10241d] hover:bg-[#f2f6f4] transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            ) : (
              <button
                onClick={handleSignIn}
                className="px-4 py-2 text-xs font-medium bg-[#064e3b] text-white rounded-full hover:bg-[#047857] transition-colors whitespace-nowrap"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-[1120px] mx-auto px-5 py-6 pb-28 space-y-5">
        {/* Inline Toast Banners */}
        {errorBanner && (
          <div className="bg-[#fef2f2] border border-[#fecaca] text-[#991b1b] text-sm px-4 py-2.5 rounded-lg flex items-center justify-between gap-3">
            <span>{errorBanner}</span>
            <button onClick={() => setErrorBanner(null)} aria-label="Dismiss error" className="shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {notice && (
          <div className="bg-[#ecfdf5] border border-[#a7f3d0] text-[#065f46] text-sm px-4 py-2.5 rounded-lg flex items-center justify-between gap-3">
            <span>{notice}</span>
            <button onClick={() => setNotice(null)} aria-label="Dismiss notice" className="shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Signed-out simple CTA */}
        {canSignInPrompt ? (
          <section className="bg-white border border-[#e3eae6] rounded-xl p-10 text-center max-w-md mx-auto my-10 space-y-4">
            <h1 className="text-3xl font-semibold text-[#064e3b]">Dares &amp; Jamman</h1>
            <p className="text-sm text-[#4b635b]">
              Sign in to manage events, book Thaals, assign guests, and verify payments.
            </p>
            <button
              onClick={handleSignIn}
              className="w-full py-2.5 text-sm font-medium bg-[#064e3b] text-white rounded-lg hover:bg-[#047857] transition-colors"
            >
              Sign In with Google
            </button>
          </section>
        ) : (
          <>
            {/* Previewing as Member Banner */}
            {previewAsMember && isAdmin && (
              <div className="bg-[#ecfdf5] border border-[#a7f3d0] text-[#065f46] text-xs px-4 py-2 rounded-lg flex items-center justify-between gap-3">
                <span>Previewing how a regular Member sees TOLOBA (open events, your own Thaals &amp; payments, no admin controls).</span>
                <button
                  onClick={() => setPreviewAsMember(false)}
                  className="font-semibold underline whitespace-nowrap shrink-0"
                >
                  Exit preview
                </button>
              </div>
            )}

            {/* HOME */}
            {tab === 'home' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h1 className="text-3xl font-semibold text-[#064e3b]">
                    {selectedEvent ? selectedEvent.name : 'Dares & Jamman'}
                  </h1>
                  <span className="text-xs text-[#4b635b]">
                    {effectiveIsSuperAdmin
                      ? 'Super Admin'
                      : effectiveIsAdmin
                        ? 'Admin'
                        : previewAsMember
                          ? 'Member view'
                          : 'Member'}
                  </span>
                </div>

                {/* Selected Event Summary */}
                <div className="bg-white border border-[#e3eae6] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                  {selectedEvent ? (
                    <>
                      <div className="space-y-1">
                        <div className="text-sm font-medium text-[#10241d] tabular-nums">
                          {selectedEvent.eventDate} · {selectedEvent.eventTime}
                        </div>
                        <div className="text-xs text-[#4b635b]">
                          {selectedEvent.venue} · {selectedEvent.status}
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <div className="text-xs text-[#6c8279]">Per Thaal</div>
                          <div className="text-xl font-semibold text-[#064e3b] tabular-nums">
                            ₹{selectedEvent.thaalPriceInr}
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            setTab('events');
                            setShowBookForm(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#b48318] text-white rounded-lg hover:opacity-95 transition-opacity whitespace-nowrap"
                        >
                          <Plus className="w-3.5 h-3.5" /> Book Thaal
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="w-full py-2 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-sm text-[#4b635b]">
                        {effectiveIsAdmin
                          ? 'No monthly event created yet.'
                          : 'No open events right now. Check back soon.'}
                      </span>
                      {effectiveIsAdmin && (
                        <button
                          onClick={() => {
                            setTab('events');
                            setShowNewEventForm(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#064e3b] text-white rounded-lg hover:bg-[#047857]"
                        >
                          <Plus className="w-3.5 h-3.5" /> New Event
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Quick Summary Strip */}
                <div className="bg-white border border-[#e3eae6] rounded-xl grid grid-cols-2 sm:grid-cols-3 divide-x divide-y sm:divide-y-0 divide-[#eef3f0] overflow-hidden">
                  <button
                    onClick={() => setTab('events')}
                    className="p-5 text-left hover:bg-[#f8faf9] transition-colors"
                  >
                    <div className="text-xs text-[#6c8279]">
                      {effectiveIsAdmin ? 'Total Thaals' : 'My Thaals'}
                    </div>
                    <div className="text-2xl font-semibold text-[#10241d] tabular-nums mt-1">
                      {visibleThaals.length}
                    </div>
                  </button>
                  <button
                    onClick={() => setTab('guests')}
                    className="p-5 text-left hover:bg-[#f8faf9] transition-colors"
                  >
                    <div className="text-xs text-[#6c8279]">Allocated Guests</div>
                    <div className="text-2xl font-semibold text-[#10241d] tabular-nums mt-1">
                      {visibleThaals.reduce((sum, t) => sum + t.activeGuestCount, 0)}
                    </div>
                  </button>
                  <button
                    onClick={() => setTab('payments')}
                    className="p-5 text-left hover:bg-[#f8faf9] transition-colors col-span-2 sm:col-span-1"
                  >
                    <div className="text-xs text-[#6c8279]">Pending Payments</div>
                    <div
                      className={`text-2xl font-semibold tabular-nums mt-1 ${
                        pendingPaymentsCount > 0 ? 'text-[#b48318]' : 'text-[#10241d]'
                      }`}
                    >
                      {pendingPaymentsCount}
                    </div>
                  </button>
                </div>

                {/* Quick Thaal List */}
                <div className="bg-white border border-[#e3eae6] rounded-xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-[#eef3f0] flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#4b635b] tabular-nums">
                      {effectiveIsAdmin ? 'Recent Thaals' : 'Your Thaals'} ({visibleThaals.length})
                    </span>
                    <button
                      onClick={() => setTab('events')}
                      className="text-xs font-medium text-[#064e3b] hover:underline"
                    >
                      View all
                    </button>
                  </div>
                  {visibleThaals.length === 0 ? (
                    <div className="p-6 text-center text-sm text-[#4b635b]">
                      {effectiveIsAdmin
                        ? 'Booked Thaals will appear here.'
                        : 'You have no booked Thaals yet. Tap "Book Thaal" above to reserve one.'}
                    </div>
                  ) : (
                    <div className="divide-y divide-[#eef3f0]">
                      {visibleThaals.slice(0, 4).map((t) => (
                        <div
                          key={t.thaalId}
                          className="px-5 py-3.5 flex items-center justify-between gap-3"
                        >
                          <div>
                            <div className="text-sm font-medium text-[#10241d] tabular-nums">
                              Thaal #{t.thaalNumber} · {t.beneficiaryName}
                            </div>
                            <div className="text-xs text-[#4b635b] tabular-nums">
                              {t.activeGuestCount}/8 guests · {t.paymentStatus.replace(/_/g, ' ')}
                            </div>
                          </div>
                          <button
                            onClick={() => {
                              setSelectedThaalId(t.thaalId);
                              setTab(t.paymentStatus === 'APPROVED' ? 'guests' : 'payments');
                            }}
                            className="px-3.5 py-1.5 text-xs font-medium bg-[#064e3b] text-white rounded-lg hover:bg-[#047857]"
                          >
                            {t.paymentStatus === 'APPROVED' ? 'Guests' : 'Pay'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Compact Interactive Context Strip for Events / Guests / Payments */}
            {(tab === 'events' || tab === 'guests' || tab === 'payments') && (
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedEvent?.eventId || ''}
                    onChange={(e) => {
                      setSelectedEventId(e.target.value);
                      setSelectedThaalId('');
                    }}
                    className="px-3 py-2 text-sm font-medium bg-white border border-[#d6e0da] rounded-lg text-[#10241d] focus:outline-none focus:border-[#064e3b]"
                  >
                    {visibleEvents.length === 0 ? (
                      <option value="">No events yet</option>
                    ) : (
                      visibleEvents.map((ev) => (
                        <option key={ev.eventId} value={ev.eventId}>
                          {ev.name} · ₹{ev.thaalPriceInr}
                        </option>
                      ))
                    )}
                  </select>
                  {selectedEvent && (
                    <span className="text-xs text-[#4b635b] tabular-nums">
                      {selectedEvent.eventDate} · {selectedEvent.status}
                    </span>
                  )}
                </div>
                <span className="text-xs text-[#4b635b]">
                  {effectiveIsSuperAdmin
                    ? 'Super Admin'
                    : effectiveIsAdmin
                      ? 'Admin'
                      : previewAsMember
                        ? 'Member view'
                        : 'Member'}
                </span>
              </div>
            )}

            {/* EVENTS & THAALS */}
            {tab === 'events' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h1 className="text-3xl font-semibold text-[#064e3b]">Events &amp; Thaals</h1>
                  <div className="flex items-center gap-2">
                    {effectiveIsAdmin && (
                      <button
                        onClick={() => setShowNewEventForm((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#064e3b] text-white rounded-lg hover:bg-[#047857] transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" /> New Event
                      </button>
                    )}
                    {selectedEvent && (
                      <button
                        onClick={() => setShowBookForm((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#b48318] text-white rounded-lg hover:opacity-95 transition-opacity"
                      >
                        <Plus className="w-3.5 h-3.5" /> Book Thaal
                      </button>
                    )}
                  </div>
                </div>

                {/* Collapsible New Event Drawer */}
                {showNewEventForm && effectiveIsAdmin && (
                  <div className="bg-white border border-[#e3eae6] rounded-xl p-5 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        value={newEventName}
                        onChange={(e) => setNewEventName(e.target.value)}
                        placeholder="Event name"
                        className="px-3 py-2 text-sm border border-[#d6e0da] rounded-lg"
                      />
                      <input
                        type="date"
                        value={newEventDate}
                        onChange={(e) => setNewEventDate(e.target.value)}
                        className="px-3 py-2 text-sm border border-[#d6e0da] rounded-lg"
                      />
                      <input
                        type="time"
                        value={newEventTime}
                        onChange={(e) => setNewEventTime(e.target.value)}
                        className="px-3 py-2 text-sm border border-[#d6e0da] rounded-lg"
                      />
                      <input
                        value={newEventVenue}
                        onChange={(e) => setNewEventVenue(e.target.value)}
                        placeholder="Venue"
                        className="px-3 py-2 text-sm border border-[#d6e0da] rounded-lg"
                      />
                      <input
                        value={newEventPrice}
                        onChange={(e) => setNewEventPrice(e.target.value)}
                        placeholder="Price (INR)"
                        className="px-3 py-2 text-sm border border-[#d6e0da] rounded-lg tabular-nums"
                      />
                      <input
                        value={newEventUpi}
                        onChange={(e) => setNewEventUpi(e.target.value)}
                        placeholder="UPI ID"
                        className="px-3 py-2 text-sm border border-[#d6e0da] rounded-lg"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button onClick={() => setShowNewEventForm(false)} className="px-3.5 py-2 text-xs text-[#4b635b]">
                        Cancel
                      </button>
                      <button
                        onClick={handleCreateEvent}
                        className="px-4 py-2 text-xs font-medium bg-[#064e3b] text-white rounded-lg"
                      >
                        Create Event
                      </button>
                    </div>
                  </div>
                )}

                {/* Collapsible Book Thaal Drawer */}
                {showBookForm && selectedEvent && (
                  <div className="bg-white border border-[#e3eae6] rounded-xl p-5 flex flex-wrap items-center gap-3">
                    <input
                      value={beneficiaryName}
                      onChange={(e) => setBeneficiaryName(e.target.value)}
                      placeholder={`Beneficiary name for Thaal #${selectedEvent.nextThaalNumber}`}
                      className="flex-1 min-w-[220px] px-3 py-2 text-sm border border-[#d6e0da] rounded-lg"
                    />
                    {effectiveIsAdmin && (
                      <label className="flex items-center gap-1.5 text-xs text-[#4b635b] whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={bookUnregistered}
                          onChange={(e) => setBookUnregistered(e.target.checked)}
                        />
                        Unregistered
                      </label>
                    )}
                    <button
                      onClick={handleBookThaal}
                      className="px-4 py-2 text-xs font-medium bg-[#b48318] text-white rounded-lg whitespace-nowrap"
                    >
                      Confirm Booking
                    </button>
                  </div>
                )}

                {/* Thaals Grid */}
                <div className="bg-white border border-[#e3eae6] rounded-xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-[#eef3f0] flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#4b635b] tabular-nums">
                      {effectiveIsAdmin ? `Thaals (${visibleThaals.length})` : `My Thaals (${visibleThaals.length})`}
                    </span>
                    <div className="flex items-center gap-3">
                      {effectiveIsAdmin && selectedEvent && (
                        <button
                          onClick={() => void handleToggleEventStatus(selectedEvent)}
                          className="text-xs font-medium text-[#064e3b] hover:underline"
                        >
                          {selectedEvent.status === 'OPEN' ? 'Close Booking' : 'Reopen Booking'}
                        </button>
                      )}
                      {visibleThaals.length > 0 && (
                        <button
                          onClick={() =>
                            downloadCsv(
                              'toloba_thaals.csv',
                              ['Thaal #', 'Beneficiary', 'Payment', 'Guests', 'Owner UID'],
                              visibleThaals.map((t) => [
                                t.thaalNumber,
                                t.beneficiaryName,
                                t.paymentStatus,
                                `${t.activeGuestCount}/8`,
                                t.ownerUid,
                              ])
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs text-[#4b635b] hover:text-[#064e3b]"
                        >
                          <Download className="w-3.5 h-3.5" /> CSV
                        </button>
                      )}
                    </div>
                  </div>

                  {visibleThaals.length === 0 ? (
                    <div className="p-8 text-center text-sm text-[#4b635b]">
                      {selectedEvent
                        ? effectiveIsAdmin
                          ? 'No Thaals booked yet. Click "Book Thaal" to reserve Thaal #1.'
                          : 'You have not booked any Thaals for this event yet.'
                        : effectiveIsAdmin
                          ? 'Create your first monthly event to start booking Thaals.'
                          : 'No open events are available right now.'}
                    </div>
                  ) : (
                    <div className="divide-y divide-[#eef3f0]">
                      {visibleThaals.map((t) => (
                        <div key={t.thaalId} className="px-5 py-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="font-semibold text-[#10241d] tabular-nums">
                                Thaal #{t.thaalNumber} · {t.beneficiaryName}
                              </div>
                              <div className="text-xs text-[#4b635b] tabular-nums mt-0.5">
                                {t.activeGuestCount}/8 guests · {t.paymentStatus.replace(/_/g, ' ')}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {effectiveIsAdmin && (
                                <button
                                  onClick={() =>
                                    setTransferringThaalId(
                                      transferringThaalId === t.thaalId ? null : t.thaalId
                                    )
                                  }
                                  className="px-3 py-1.5 text-xs border border-[#d6e0da] rounded-lg hover:bg-[#f2f6f4]"
                                >
                                  Transfer
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  setSelectedThaalId(t.thaalId);
                                  setTab('guests');
                                }}
                                className="px-3.5 py-1.5 text-xs font-medium bg-[#064e3b] text-white rounded-lg hover:bg-[#047857]"
                              >
                                Guests
                              </button>
                            </div>
                          </div>
                          {transferringThaalId === t.thaalId && effectiveIsAdmin && (
                            <div className="flex items-center gap-2">
                              <input
                                value={transferUid}
                                onChange={(e) => setTransferUid(e.target.value)}
                                placeholder="New owner Firebase UID"
                                className="flex-1 px-3 py-1.5 text-xs font-mono border border-[#d6e0da] rounded-lg"
                              />
                              <button
                                onClick={() => void handleTransferOwnership(t)}
                                className="px-3 py-1.5 text-xs font-medium bg-[#064e3b] text-white rounded-lg"
                              >
                                Save
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* GUESTS & DUPLICATE LOCK */}
            {tab === 'guests' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {visibleThaals.map((t) => (
                      <button
                        key={t.thaalId}
                        onClick={() => setSelectedThaalId(t.thaalId)}
                        className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors tabular-nums ${
                          selectedThaal?.thaalId === t.thaalId
                            ? 'bg-[#064e3b] text-white border-[#064e3b]'
                            : 'bg-white text-[#4b635b] border-[#d6e0da] hover:border-[#064e3b]'
                        }`}
                      >
                        Thaal #{t.thaalNumber} ({t.activeGuestCount}/8)
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={() => setShowAddMemberForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#d6e0da] bg-white rounded-lg hover:bg-[#f2f6f4]"
                  >
                    <Plus className="w-3.5 h-3.5" /> Request Member
                    {pendingRequestsCount > 0 && effectiveIsAdmin ? ` (${pendingRequestsCount})` : ''}
                  </button>
                </div>

                {showAddMemberForm && (
                  <div className="bg-white border border-[#e3eae6] rounded-xl p-4 space-y-3">
                    <div className="flex flex-wrap gap-2">
                      <input
                        value={reqName}
                        onChange={(e) => setReqName(e.target.value)}
                        placeholder="Full name"
                        className="flex-1 min-w-[160px] px-3 py-2 text-sm border border-[#d6e0da] rounded-lg"
                      />
                      <input
                        value={reqPhone}
                        onChange={(e) => setReqPhone(e.target.value)}
                        placeholder="WhatsApp (+91...)"
                        className="flex-1 min-w-[160px] px-3 py-2 text-sm border border-[#d6e0da] rounded-lg"
                      />
                      <button
                        onClick={handleSubmitMemberRequest}
                        className="px-4 py-2 text-xs font-medium bg-[#064e3b] text-white rounded-lg"
                      >
                        Submit
                      </button>
                    </div>
                    {visibleMemberRequests.length > 0 && (
                      <div className="divide-y divide-[#eef3f0] text-xs pt-1">
                        {visibleMemberRequests.map((r) => (
                          <div key={r.requestId} className="py-2 flex items-center justify-between gap-2">
                            <span>
                              <strong className="text-[#10241d]">{r.fullName}</strong> · {r.status}
                            </span>
                            {effectiveIsAdmin && r.status === 'PENDING' && (
                              <div className="flex gap-1.5">
                                <button
                                  onClick={() => void handleApproveMemberRequest(r, true)}
                                  className="px-2.5 py-1 bg-[#064e3b] text-white rounded"
                                >
                                  Approve
                                </button>
                                <button
                                  onClick={() => void handleApproveMemberRequest(r, false)}
                                  className="px-2.5 py-1 border border-[#d6e0da] rounded"
                                >
                                  Reject
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {/* Active 8-Slot List */}
                  <div className="lg:col-span-7 bg-white border border-[#e3eae6] rounded-xl overflow-hidden">
                    <div className="px-5 py-3 border-b border-[#eef3f0] flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#4b635b] tabular-nums">
                        {selectedThaal
                          ? `Thaal #${selectedThaal.thaalNumber} · ${guests.length}/8 Slots`
                          : 'No Thaal selected'}
                      </span>
                      <div className="flex items-center gap-3">
                        {effectiveCanEditSelectedThaal &&
                          guests.some((g) => g.attendanceStatus === 'PENDING') && (
                            <button
                              onClick={() => {
                                const nextPending = guests.find(
                                  (g) => g.attendanceStatus === 'PENDING'
                                );
                                if (nextPending) void handleOpenInvite(nextPending);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#064e3b] hover:underline"
                            >
                              <Send className="w-3.5 h-3.5" /> Invite next
                            </button>
                          )}
                        {guests.length > 0 && (
                          <button
                            onClick={() =>
                              downloadCsv(
                                'toloba_attendance.csv',
                                ['Thaal #', 'Slot', 'Member', 'Status'],
                                guests.map((g) => [g.thaalNumber, g.slotNumber, g.memberName, g.attendanceStatus])
                              )
                            }
                            className="inline-flex items-center gap-1 text-xs text-[#4b635b] hover:text-[#064e3b]"
                          >
                            <Download className="w-3.5 h-3.5" /> CSV
                          </button>
                        )}
                      </div>
                    </div>

                    {!effectiveCanEditSelectedThaal && selectedThaal && guests.length > 0 && (
                      <div className="px-5 py-2 bg-[#f8faf9] border-b border-[#eef3f0] text-xs text-[#6c8279]">
                        View only — only the Thaal Owner can send WhatsApp invitations or edit this guest list.
                      </div>
                    )}

                    {guests.length === 0 ? (
                      <div className="p-8 text-center text-sm text-[#4b635b]">
                        {selectedThaal?.paymentStatus === 'APPROVED'
                          ? effectiveCanEditSelectedThaal
                            ? 'Click "Add" next to a member on the right to fill Slot 1.'
                            : 'No guests allocated yet.'
                          : 'Approve payment for this Thaal to unlock its 8 guest slots.'}
                      </div>
                    ) : (
                      <div className="divide-y divide-[#eef3f0]">
                        {guests.map((g) => {
                          const sentLabel = formatSentTime(g.whatsappSentAt);
                          const isComposerOpen =
                            effectiveCanEditSelectedThaal &&
                            invitingSlotNumber === g.slotNumber &&
                            Boolean(selectedThaal);
                          const memberMatch = members.find((m) => m.memberId === g.memberId);
                          return (
                            <div key={g.slotNumber} className="px-5 py-3.5 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <span className="text-sm font-medium text-[#10241d] tabular-nums">
                                    {g.slotNumber}. {g.memberName}
                                  </span>
                                  {sentLabel && (
                                    <span className="ml-2 text-[11px] text-[#047857] tabular-nums">
                                      Sent {sentLabel}
                                    </span>
                                  )}
                                </div>
                                {effectiveCanEditSelectedThaal && (
                                  <div className="flex items-center gap-2">
                                    <button
                                      onClick={() => void handleOpenInvite(g)}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                                        isComposerOpen
                                          ? 'bg-[#064e3b] text-white border-[#064e3b]'
                                          : 'border-[#d6e0da] text-[#064e3b] hover:bg-[#ecfdf5]'
                                      }`}
                                    >
                                      <Send className="w-3 h-3" />
                                      {sentLabel || g.attendanceStatus === 'INVITATION_SENT'
                                        ? 'Resend'
                                        : 'Invite'}
                                    </button>
                                    <button
                                      onClick={() => void handleRemoveGuest(g)}
                                      aria-label={`Remove ${g.memberName}`}
                                      className="p-1.5 text-[#b91c1c] hover:bg-[#fef2f2] rounded-md"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {ATTENDANCE_OPTIONS.map((opt) => (
                                  <button
                                    key={opt.value}
                                    disabled={!effectiveCanEditSelectedThaal}
                                    onClick={() => void handleUpdateAttendance(g, opt.value)}
                                    className={`px-2 py-1 text-[11px] rounded border transition-colors disabled:opacity-60 ${
                                      g.attendanceStatus === opt.value
                                        ? 'bg-[#064e3b] text-white border-[#064e3b]'
                                        : 'bg-white text-[#4b635b] border-[#d6e0da] hover:border-[#064e3b]'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                              {isComposerOpen && selectedThaal && (
                                <WhatsAppInviteComposer
                                  guest={g}
                                  member={memberMatch}
                                  event={selectedEvent}
                                  thaal={selectedThaal}
                                  initialPhone={savedPhones[g.memberId] || ''}
                                  loadingPhone={loadingPhoneFor === g.memberId}
                                  ownerName={
                                    selectedThaal.beneficiaryName ||
                                    profile?.displayName ||
                                    user?.displayName ||
                                    'Toloba Member'
                                  }
                                  onSent={handleMarkInviteSent}
                                  onClose={() => setInvitingSlotNumber(null)}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Quick Member Picker */}
                  <div className="lg:col-span-5 bg-white border border-[#e3eae6] rounded-xl overflow-hidden">
                    <div className="p-3 border-b border-[#eef3f0] relative">
                      <Search className="w-4 h-4 text-[#6c8279] absolute left-5 top-1/2 -translate-y-1/2" />
                      <input
                        value={memberSearch}
                        onChange={(e) => setMemberSearch(e.target.value)}
                        placeholder="Search member or ID"
                        className="w-full pl-8 pr-3 py-2 text-sm bg-[#f8faf9] border border-[#d6e0da] rounded-lg focus:outline-none focus:border-[#064e3b]"
                      />
                    </div>
                    <div className="divide-y divide-[#eef3f0] max-h-[460px] overflow-y-auto">
                      {filteredMembers.length === 0 ? (
                        <div className="p-6 text-center text-xs text-[#4b635b]">
                          No approved members yet.
                        </div>
                      ) : (
                        filteredMembers.map((m) => {
                          const lock = allocations[m.memberId];
                          return (
                            <div key={m.memberId} className="px-4 py-3 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-[#10241d] truncate">{m.fullName}</div>
                                {lock ? (
                                  <div className="text-xs text-[#b91c1c] font-medium">
                                    Already allocated to Thaal {lock.thaalNumber}.
                                  </div>
                                ) : (
                                  <div className="text-[11px] font-mono text-[#6c8279]">{m.memberId}</div>
                                )}
                              </div>
                              {effectiveCanEditSelectedThaal &&
                                selectedThaal &&
                                !lock &&
                                m.registrationStatus === 'APPROVED' && (
                                  <button
                                    onClick={() => void handleAllocateGuest(m)}
                                    className="px-3 py-1.5 text-xs font-medium bg-[#064e3b] text-white rounded-md hover:bg-[#047857] shrink-0"
                                  >
                                    Add
                                  </button>
                                )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* PAYMENTS */}
            {tab === 'payments' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-5 bg-white border border-[#e3eae6] rounded-xl p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-semibold text-[#064e3b]">Payment QR &amp; Proof</h2>
                      {selectedEvent && (
                        <p className="text-xs text-[#4b635b] mt-1 font-mono">
                          {selectedEvent.upiVpa} · ₹{selectedEvent.thaalPriceInr}
                        </p>
                      )}
                    </div>
                    {effectiveIsSuperAdmin && selectedEvent && (
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#064e3b] text-white rounded-lg hover:bg-[#047857] cursor-pointer shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingQr ? 'Uploading...' : selectedEvent.upiQrUrl ? 'Replace QR' : 'Upload QR'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          disabled={uploadingQr}
                          onChange={(e) => {
                            const f = e.target.files?.[0] || null;
                            void handleUploadQrCode(f);
                            e.currentTarget.value = '';
                          }}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </div>

                  {/* Live Uploaded Payment QR Preview */}
                  {selectedEvent?.upiQrUrl ? (
                    <div className="border border-[#e3eae6] rounded-lg p-3 bg-[#f8faf9] flex flex-col items-center gap-2">
                      <img
                        src={selectedEvent.upiQrUrl}
                        alt="Committee UPI payment QR code"
                        referrerPolicy="no-referrer"
                        className="w-48 h-48 object-contain bg-white rounded border border-[#eef3f0]"
                      />
                      <span className="text-xs text-[#4b635b]">Scan to pay via any UPI app</span>
                    </div>
                  ) : (
                    <div className="border border-dashed border-[#cbd7d1] rounded-lg p-6 text-center text-xs text-[#4b635b]">
                      {effectiveIsSuperAdmin
                        ? 'No payment QR uploaded yet. Click "Upload QR" above to publish your UPI QR code.'
                        : 'Payment QR code has not been uploaded yet.'}
                    </div>
                  )}

                  <input
                    value={upiRef}
                    onChange={(e) => setUpiRef(e.target.value)}
                    placeholder="UPI transaction reference"
                    className="w-full px-3 py-2 text-sm border border-[#d6e0da] rounded-lg font-mono"
                  />
                  <div className="space-y-2">
                    {visibleThaals
                      .filter((t) => t.paymentStatus === 'AWAITING_PAYMENT' || t.paymentStatus === 'REJECTED')
                      .map((t) => (
                        <button
                          key={t.thaalId}
                          onClick={() => void handleSubmitPayment(t)}
                          className="w-full py-2 text-xs font-medium bg-[#064e3b] text-white rounded-lg hover:bg-[#047857]"
                        >
                          Submit for Thaal #{t.thaalNumber}
                        </button>
                      ))}
                  </div>
                </div>

                <div className="lg:col-span-7 bg-white border border-[#e3eae6] rounded-xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-[#eef3f0] flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#4b635b] tabular-nums">
                      Payment History ({visiblePayments.length})
                    </span>
                    {visiblePayments.length > 0 && (
                      <button
                        onClick={() =>
                          downloadCsv(
                            'toloba_payments.csv',
                            ['Payment ID', 'Thaal #', 'Amount', 'UPI Ref', 'Status'],
                            visiblePayments.map((p) => [p.paymentId, p.thaalNumber, p.amountInr, p.upiTransactionRef, p.status])
                          )
                        }
                        className="inline-flex items-center gap-1 text-xs text-[#4b635b] hover:text-[#064e3b]"
                      >
                        <Download className="w-3.5 h-3.5" /> CSV
                      </button>
                    )}
                  </div>
                  {visiblePayments.length === 0 ? (
                    <div className="p-8 text-center text-sm text-[#4b635b]">No payment records yet.</div>
                  ) : (
                    <div className="divide-y divide-[#eef3f0]">
                      {visiblePayments.map((p) => (
                        <div key={p.paymentId} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="text-sm font-medium text-[#10241d] tabular-nums">
                              Thaal #{p.thaalNumber} · ₹{p.amountInr} · {p.status.replace(/_/g, ' ')}
                            </div>
                            <div className="text-xs font-mono text-[#6c8279]">{p.upiTransactionRef}</div>
                          </div>
                          {effectiveIsAdmin && p.status === 'PENDING_APPROVAL' && (
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => void handleReviewPayment(p, true)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#064e3b] text-white rounded-md"
                              >
                                <Check className="w-3.5 h-3.5" /> Approve
                              </button>
                              <button
                                onClick={() => void handleReviewPayment(p, false)}
                                className="px-3 py-1.5 text-xs border border-[#d6e0da] rounded-md"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ROLES */}
            {tab === 'roles' && (
              <RoleManagementView
                isSuperAdmin={effectiveIsSuperAdmin}
                isAdmin={effectiveIsAdmin}
                currentUid={user?.uid || ''}
                onSuccess={showSuccess}
                onError={setErrorBanner}
              />
            )}
          </>
        )}

        {/* CODE BROWSER (Admins & Super Admins only) */}
        {effectiveIsAdmin && tab === 'code' && <CodeBrowser />}
      </main>

      {/* Bottom Round-Button Menu */}
      <nav
        aria-label="Main navigation"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-16px)] bg-white/95 backdrop-blur border border-[#e3eae6] shadow-lg rounded-full px-2.5 py-2 flex items-center gap-1.5 sm:gap-2.5"
      >
        {visibleNavTabs.map(({ id, label, Icon }) => {
          const active = tab === id;
          const badge =
            id === 'payments' && effectiveIsAdmin && pendingPaymentsCount > 0
              ? pendingPaymentsCount
              : 0;
          return (
            <button
              key={id}
              onClick={() => setTab(id)}
              aria-current={active ? 'page' : undefined}
              className="group flex flex-col items-center gap-1 px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#064e3b] rounded-full"
            >
              <span
                className={`relative w-11 h-11 rounded-full flex items-center justify-center transition-all duration-150 ${
                  active
                    ? 'bg-[#064e3b] text-white shadow-sm scale-105'
                    : 'bg-[#f1f5f3] text-[#4b635b] group-hover:bg-[#e5ede9] group-hover:text-[#064e3b]'
                }`}
              >
                <Icon className="w-5 h-5" />
                {badge > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#b48318] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {badge}
                  </span>
                )}
              </span>
              <span
                className={`text-[10px] font-medium whitespace-nowrap transition-colors ${
                  active ? 'text-[#064e3b]' : 'text-[#6c8279] group-hover:text-[#064e3b]'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TolobaWorkspace />
    </ErrorBoundary>
  );
}
