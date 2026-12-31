import { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Plus, Trash2, UserCog } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { RoleInvite, UserProfile, UserRole } from '../types/toloba';

interface Props {
  isSuperAdmin: boolean;
  isAdmin: boolean;
  currentUid: string;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

function makeInviteId() {
  return `INV_${crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`;
}

export function RoleManagementView({
  isSuperAdmin,
  isAdmin,
  currentUid,
  onSuccess,
  onError,
}: Props) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<RoleInvite[]>([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add User form
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [assignedRole, setAssignedRole] = useState<UserRole>('ADMIN');

  useEffect(() => {
    if (!isAdmin) return;
    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(150)),
      (snap) => setUsers(snap.docs.map((d) => d.data() as UserProfile)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    if (!isSuperAdmin) return unsubUsers;

    const unsubInvites = onSnapshot(
      query(collection(db, 'roleInvites'), limit(150)),
      (snap) => setInvites(snap.docs.map((d) => d.data() as RoleInvite)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'roleInvites')
    );

    return () => {
      unsubUsers();
      unsubInvites();
    };
  }, [isAdmin, isSuperAdmin]);

  const handleAddUser = async () => {
    if (!isSuperAdmin) return;
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim();
    if (cleanName.length < 2 || !cleanEmail.includes('@')) {
      onError('Enter a valid full name and email address.');
      return;
    }
    const cleanPhone = whatsapp.trim();
    if (cleanPhone && !/^(\+[0-9]{7,15}|[0-9]{10,15})$/.test(cleanPhone)) {
      onError('Enter a valid WhatsApp number (e.g. +919876543210) or leave it blank.');
      return;
    }

    const inviteId = makeInviteId();
    setBusyId(inviteId);
    try {
      await setDoc(doc(db, 'roleInvites', inviteId), {
        inviteId,
        emailLower: cleanEmail,
        displayName: cleanName,
        ...(cleanPhone ? { whatsappNumber: cleanPhone } : {}),
        role: assignedRole,
        status: 'INVITED',
        invitedByUid: currentUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setFullName('');
      setEmail('');
      setWhatsapp('');
      setAssignedRole('ADMIN');
      setShowAddForm(false);
      onSuccess(`Added ${cleanName} (${cleanEmail}) as ${assignedRole}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to add user.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateInviteRole = async (invite: RoleInvite, nextRole: UserRole) => {
    if (!isSuperAdmin) return;
    setBusyId(invite.inviteId);
    try {
      await updateDoc(doc(db, 'roleInvites', invite.inviteId), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      onSuccess(`Updated ${invite.displayName}'s invited role to ${nextRole}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update invite.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteInvite = async (invite: RoleInvite) => {
    if (!isSuperAdmin) return;
    setBusyId(invite.inviteId);
    try {
      await deleteDoc(doc(db, 'roleInvites', invite.inviteId));
      onSuccess(`Removed invite for ${invite.emailLower}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to remove invite.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSetRole = async (target: UserProfile, nextRole: 'ADMIN' | 'MEMBER') => {
    if (!isSuperAdmin) {
      onError('Only a Super Admin can change roles.');
      return;
    }
    if (target.role === 'SUPER_ADMIN') return;
    setBusyId(target.uid);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', target.uid), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      if (nextRole === 'ADMIN') {
        batch.set(doc(db, 'admins', target.uid), {
          uid: target.uid,
          grantedAt: serverTimestamp(),
        });
      } else {
        batch.delete(doc(db, 'admins', target.uid));
      }
      await batch.commit();
      onSuccess(`Updated ${target.displayName} to ${nextRole}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update role.');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveUser = async (target: UserProfile) => {
    if (!isAdmin) return;
    setBusyId(target.uid);
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        registrationStatus: 'APPROVED',
        updatedAt: serverTimestamp(),
      });
      onSuccess(`Approved ${target.displayName}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to approve user.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold text-[#064e3b]">Users &amp; Roles</h1>
        {isSuperAdmin && (
          <button
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#064e3b] text-white rounded-lg hover:bg-[#047857] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Add User
          </button>
        )}
      </div>

      {/* Super Admin Add User & Assign Role Drawer */}
      {showAddForm && isSuperAdmin && (
        <div className="bg-white border border-[#e3eae6] rounded-xl p-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Full name"
              className="px-3 py-2 text-sm border border-[#d6e0da] rounded-lg"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Google email address"
              className="px-3 py-2 text-sm border border-[#d6e0da] rounded-lg"
            />
            <input
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="WhatsApp (optional)"
              className="px-3 py-2 text-sm border border-[#d6e0da] rounded-lg"
            />
            <select
              value={assignedRole}
              onChange={(e) => setAssignedRole(e.target.value as UserRole)}
              className="px-3 py-2 text-sm bg-white border border-[#d6e0da] rounded-lg"
            >
              <option value="ADMIN">Admin</option>
              <option value="MEMBER">Member</option>
              <option value="SUPER_ADMIN">Super Admin</option>
            </select>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-[#4b635b]">
              Role activates automatically when this user signs in with their verified email.
            </span>
            <div className="flex gap-2 shrink-0">
              <button
                onClick={() => setShowAddForm(false)}
                className="px-3.5 py-2 text-xs text-[#4b635b]"
              >
                Cancel
              </button>
              <button
                onClick={handleAddUser}
                disabled={busyId !== null}
                className="px-4 py-2 text-xs font-medium bg-[#064e3b] text-white rounded-lg hover:bg-[#047857] disabled:opacity-50"
              >
                Save User &amp; Role
              </button>
            </div>
          </div>
        </div>
      )}

      {!isAdmin ? (
        <div className="bg-white border border-[#e3eae6] rounded-xl p-8 text-center text-sm text-[#4b635b]">
          Only Admins and Super Admins can view accounts and manage roles.
        </div>
      ) : (
        <div className="space-y-5">
          {/* Pre-Assigned / Added Users (Super Admin) */}
          {isSuperAdmin && invites.length > 0 && (
            <div className="bg-white border border-[#e3eae6] rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-[#eef3f0] text-xs font-semibold text-[#4b635b]">
                Added Users &amp; Pre-Assigned Roles ({invites.length})
              </div>
              <div className="divide-y divide-[#eef3f0]">
                {invites.map((inv) => (
                  <div
                    key={inv.inviteId}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-medium text-[#10241d]">{inv.displayName}</div>
                      <div className="text-xs text-[#4b635b] font-mono">
                        {inv.emailLower} · {inv.status}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={inv.role}
                        disabled={busyId === inv.inviteId}
                        onChange={(e) =>
                          void handleUpdateInviteRole(inv, e.target.value as UserRole)
                        }
                        className="px-2.5 py-1.5 text-xs bg-white border border-[#d6e0da] rounded-md"
                      >
                        <option value="ADMIN">Admin</option>
                        <option value="MEMBER">Member</option>
                        <option value="SUPER_ADMIN">Super Admin</option>
                      </select>
                      <button
                        onClick={() => void handleDeleteInvite(inv)}
                        disabled={busyId === inv.inviteId}
                        aria-label={`Remove ${inv.displayName}`}
                        className="p-1.5 text-[#b91c1c] hover:bg-[#fef2f2] rounded-md"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Active Signed-In Accounts */}
          <div className="bg-white border border-[#e3eae6] rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-[#eef3f0] flex items-center justify-between">
              <span className="text-xs font-semibold text-[#4b635b] flex items-center gap-1.5">
                <UserCog className="w-3.5 h-3.5" /> Active Accounts ({users.length})
              </span>
              {!isSuperAdmin && (
                <span className="text-xs text-[#b48318]">Super Admin required to change roles</span>
              )}
            </div>
            <div className="divide-y divide-[#eef3f0]">
              {users.length === 0 ? (
                <div className="p-6 text-sm text-[#4b635b]">No signed-in accounts yet.</div>
              ) : (
                users.map((u) => (
                  <div
                    key={u.uid}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-medium text-[#10241d]">
                        {u.displayName} {u.uid === currentUid ? '(You)' : ''}
                      </div>
                      <div className="text-xs font-mono text-[#6c8279]">
                        {u.role} · {u.registrationStatus}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {u.registrationStatus === 'PENDING' && (
                        <button
                          disabled={busyId === u.uid}
                          onClick={() => void handleApproveUser(u)}
                          className="px-2.5 py-1.5 text-xs font-medium bg-[#064e3b] text-white rounded-md"
                        >
                          Approve
                        </button>
                      )}
                      {isSuperAdmin && u.role !== 'SUPER_ADMIN' && (
                        <select
                          value={u.role}
                          disabled={busyId === u.uid}
                          onChange={(e) =>
                            void handleSetRole(u, e.target.value as 'ADMIN' | 'MEMBER')
                          }
                          className="px-2.5 py-1.5 text-xs bg-white border border-[#d6e0da] rounded-md"
                        >
                          <option value="ADMIN">Admin</option>
                          <option value="MEMBER">Member</option>
                        </select>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
