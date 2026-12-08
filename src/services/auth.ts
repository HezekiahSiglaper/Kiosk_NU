import { callPortalApi, callPortalApiWithError, isNeonConfigured } from './neon'
import {
  DEFAULT_KIOSK_OWNERS,
  type KioskOwnerProfile,
  type UserRole,
} from '../types/auth'

const OWNERS_STORAGE_KEY = 'nu_kiosk_owners_roster_v1'
const SESSION_STORAGE_KEY = 'nu_kiosk_active_session_v1'

type StoredOwnerRecord = KioskOwnerProfile & { demoPassword?: string }

function loadLocalOwners(): StoredOwnerRecord[] {
  try {
    const raw = localStorage.getItem(OWNERS_STORAGE_KEY)
    if (!raw) {
      localStorage.setItem(OWNERS_STORAGE_KEY, JSON.stringify(DEFAULT_KIOSK_OWNERS))
      return DEFAULT_KIOSK_OWNERS
    }
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as StoredOwnerRecord[]
    }
    return DEFAULT_KIOSK_OWNERS
  } catch {
    return DEFAULT_KIOSK_OWNERS
  }
}

function saveLocalOwners(owners: StoredOwnerRecord[]): void {
  try {
    localStorage.setItem(OWNERS_STORAGE_KEY, JSON.stringify(owners))
    window.dispatchEvent(new CustomEvent('nu-kiosk-owners-updated'))
  } catch (err) {
    console.warn('saveLocalOwners failed', err)
  }
}

export async function fetchAllKioskOwners(): Promise<KioskOwnerProfile[]> {
  if (isNeonConfigured()) {
    const rows = await callPortalApi<KioskOwnerProfile[]>({
      action: 'list_owners',
    })
    if (rows && rows.length > 0) {
      return rows
    }
  }
  return loadLocalOwners().map(({ demoPassword: _, ...profile }) => profile)
}

export function getSavedSessionProfile(): KioskOwnerProfile | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as KioskOwnerProfile
  } catch {
    return null
  }
}

export function saveSessionProfile(profile: KioskOwnerProfile | null): void {
  try {
    if (!profile) {
      localStorage.removeItem(SESSION_STORAGE_KEY)
    } else {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(profile))
    }
  } catch (err) {
    console.warn('saveSessionProfile error', err)
  }
}

/**
 * Signs in with email + password.
 * Verifies against Neon (`public.kiosk_owners`) when configured, or falls back to local seeded roster.
 */
export async function signInWithEmailPassword(
  email: string,
  password: string,
): Promise<{ user: KioskOwnerProfile | null; error: string | null }> {
  const normalizedEmail = email.trim().toLowerCase()
  if (!normalizedEmail || !password) {
    return { user: null, error: 'Please enter both your email address and password.' }
  }

  if (isNeonConfigured()) {
    const { data, error, status } = await callPortalApiWithError<{
      user: KioskOwnerProfile
    }>({
      action: 'login',
      email: normalizedEmail,
      password,
    })
    if (status > 0) {
      if (data?.user) {
        saveSessionProfile(data.user)
        return { user: data.user, error: null }
      }
      return { user: null, error: error || 'Invalid credentials.' }
    }
  }

  // Fallback: check local / seeded roster when Neon isn't configured or unreachable
  const localRoster = loadLocalOwners()
  const match = localRoster.find(
    (o) => o.email.toLowerCase() === normalizedEmail,
  )
  if (!match) {
    return {
      user: null,
      error:
        'No account found for that email. Please sign up with your @northwestu.edu email first.',
    }
  }

  const expectedPass = match.demoPassword || 'Northwest2026!'
  if (password !== expectedPass) {
    return {
      user: null,
      error: 'Invalid password for this account. Please try again.',
    }
  }

  const { demoPassword: _, ...cleanProfile } = match
  saveSessionProfile(cleanProfile)
  return { user: cleanProfile, error: null }
}

/**
 * Self-service registration for Northwest University staff & student leaders (`@northwestu.edu`).
 * New accounts start with 0 owned kiosks so submissions route through owner approval until assigned.
 */
export async function signUpWithEmailPassword(input: {
  full_name: string
  email: string
  department: string
  password: string
  requested_displays?: string[]
}): Promise<{ user: KioskOwnerProfile | null; error: string | null }> {
  const fullName = input.full_name.trim()
  const normalizedEmail = input.email.trim().toLowerCase()
  const department = input.department.trim() || 'Campus Staff'
  const password = input.password
  const requestedDisplays = Array.from(
    new Set(
      (input.requested_displays || [])
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  )

  if (fullName.length < 2) {
    return { user: null, error: 'Please enter your full name.' }
  }
  if (!/^[^\s@]+@northwestu\.edu$/i.test(normalizedEmail)) {
    return {
      user: null,
      error: 'Please sign up with your @northwestu.edu email address.',
    }
  }
  if (password.length < 8) {
    return {
      user: null,
      error: 'Password must be at least 8 characters.',
    }
  }

  if (isNeonConfigured()) {
    const { data, error, status } = await callPortalApiWithError<{
      user: KioskOwnerProfile
    }>({
      action: 'signup',
      full_name: fullName,
      email: normalizedEmail,
      department,
      password,
      requested_displays: requestedDisplays,
    })
    if (status > 0) {
      if (data?.user) {
        saveSessionProfile(data.user)
        window.dispatchEvent(new CustomEvent('nu-kiosk-owners-updated'))
        return { user: data.user, error: null }
      }
      return { user: null, error: error || 'Could not create account.' }
    }
  }

  // Fallback: localStorage when Neon isn't configured
  const current = loadLocalOwners()
  if (current.some((o) => o.email.toLowerCase() === normalizedEmail)) {
    return {
      user: null,
      error:
        'An account with this @northwestu.edu email already exists. Please sign in instead.',
    }
  }

  for (const reqId of requestedDisplays) {
    const takenBy = current.find(
      (o) => o.role !== 'super_admin' && o.assigned_displays.includes(reqId),
    )
    if (takenBy) {
      return {
        user: null,
        error: `Kiosk '${reqId}' is already owned by ${takenBy.full_name}. Please choose an unassigned kiosk.`,
      }
    }
  }

  const record: StoredOwnerRecord = {
    id: `owner-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    email: normalizedEmail,
    full_name: fullName,
    department,
    role: 'kiosk_owner',
    assigned_displays: [],
    requested_displays: requestedDisplays,
    demoPassword: password,
    created_at: new Date().toISOString(),
  }
  saveLocalOwners([...current, record])

  const { demoPassword: _, ...cleanProfile } = record
  saveSessionProfile(cleanProfile)
  return { user: cleanProfile, error: null }
}

export async function signOutUser(): Promise<void> {
  saveSessionProfile(null)
}

/**
 * Assigns a specific kiosk (`displayId`) to a Kiosk Owner (`ownerId`),
 * or unassigns it (`newOwnerId === ''`), ensuring no two kiosk_owner users ever share a screen.
 */
export async function assignKioskToOwner(
  displayId: string,
  newOwnerId: string,
): Promise<KioskOwnerProfile[]> {
  if (isNeonConfigured()) {
    const neonUpdated = await callPortalApi<KioskOwnerProfile[]>({
      action: 'reassign_kiosk',
      display_id: displayId,
      new_owner_id: newOwnerId || null,
    })
    if (neonUpdated) {
      saveLocalOwners(neonUpdated)
      return neonUpdated
    }
  }

  const current = loadLocalOwners()
  const updated = current.map((owner) => {
    if (owner.role === 'super_admin') return owner
    const withoutDisplay = owner.assigned_displays.filter((d) => d !== displayId)
    if (newOwnerId && owner.id === newOwnerId) {
      return {
        ...owner,
        assigned_displays: [...withoutDisplay, displayId],
        requested_displays: (owner.requested_displays || []).filter(
          (d) => d !== displayId,
        ),
      }
    }
    return {
      ...owner,
      assigned_displays: withoutDisplay,
    }
  })

  saveLocalOwners(updated)
  return updated.map(({ demoPassword: _, ...profile }) => profile)
}

/**
 * Super Admin action: approves or declines a pending kiosk ownership request from a staff member.
 */
export async function resolveKioskOwnershipRequest(
  ownerId: string,
  actionType: 'approve' | 'decline',
  displayId?: string,
): Promise<{ owners: KioskOwnerProfile[] | null; error: string | null }> {
  if (isNeonConfigured()) {
    const { data, error, status } = await callPortalApiWithError<
      KioskOwnerProfile[]
    >({
      action: 'resolve_kiosk_request',
      owner_id: ownerId,
      action_type: actionType,
      display_id: displayId,
    })
    if (status > 0) {
      if (data) {
        saveLocalOwners(data)
        return { owners: data, error: null }
      }
      return { owners: null, error: error || 'Failed to resolve request.' }
    }
  }

  const current = loadLocalOwners()
  const targetOwner = current.find((o) => o.id === ownerId)
  if (!targetOwner) {
    return { owners: null, error: 'Staff account not found.' }
  }
  const pending = targetOwner.requested_displays || []
  const targets = displayId ? [displayId] : pending

  if (actionType === 'approve') {
    for (const tid of targets) {
      const conflict = current.find(
        (o) =>
          o.role !== 'super_admin' &&
          o.id !== ownerId &&
          o.assigned_displays.includes(tid),
      )
      if (conflict) {
        return {
          owners: null,
          error: `Cannot approve '${tid}' because it is already owned by ${conflict.full_name}. Unassign it first.`,
        }
      }
    }
  }

  const updated = current.map((o) => {
    if (o.id === ownerId) {
      const remainingReq = (o.requested_displays || []).filter(
        (d) => !targets.includes(d),
      )
      const nextAssigned =
        actionType === 'approve'
          ? Array.from(new Set([...o.assigned_displays, ...targets]))
          : o.assigned_displays
      return {
        ...o,
        assigned_displays: nextAssigned,
        requested_displays: remainingReq,
      }
    }
    if (actionType === 'approve') {
      return {
        ...o,
        requested_displays: (o.requested_displays || []).filter(
          (d) => !targets.includes(d),
        ),
      }
    }
    return o
  })

  saveLocalOwners(updated)
  return {
    owners: updated.map(({ demoPassword: _, ...profile }) => profile),
    error: null,
  }
}

export async function createOrUpdateKioskOwner(input: {
  email: string
  full_name: string
  department: string
  role: UserRole
  assigned_displays: string[]
  password?: string
}): Promise<KioskOwnerProfile[]> {
  const normalizedEmail = input.email.trim().toLowerCase()
  const current = loadLocalOwners()
  const existingIdx = current.findIndex(
    (o) => o.email.toLowerCase() === normalizedEmail,
  )

  const record: StoredOwnerRecord = {
    id:
      existingIdx >= 0
        ? current[existingIdx].id
        : `owner-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    email: normalizedEmail,
    full_name: input.full_name.trim(),
    department: input.department.trim() || 'Campus Staff',
    role: input.role,
    assigned_displays: input.assigned_displays,
    demoPassword:
      input.password?.trim() ||
      (existingIdx >= 0 ? current[existingIdx].demoPassword : 'Northwest2026!'),
    created_at:
      existingIdx >= 0
        ? current[existingIdx].created_at
        : new Date().toISOString(),
  }

  const next = current.slice()
  if (existingIdx >= 0) {
    next[existingIdx] = record
  } else {
    next.push(record)
  }
  saveLocalOwners(next)

  if (isNeonConfigured()) {
    await callPortalApi({
      action: 'upsert_owner',
      owner: {
        email: record.email,
        full_name: record.full_name,
        department: record.department,
        role: record.role,
        assigned_displays: record.assigned_displays,
        password: input.password?.trim() || undefined,
      },
    })
    return fetchAllKioskOwners()
  }

  return next.map(({ demoPassword: _, ...profile }) => profile)
}

