export type UserRole = 'super_admin' | 'kiosk_owner'

export type KioskOwnerProfile = {
  id: string
  email: string
  full_name: string
  department: string
  role: UserRole
  /** Array of display IDs this user owns (e.g. ['chapel-display']). Super admins have access to all. */
  assigned_displays: string[]
  /** Array of display IDs requested on sign-up, awaiting Super Admin approval. */
  requested_displays?: string[]
  created_at: string
}

/**
 * Default Super Admin account mirrored in `2-sample-data.sql`.
 * All 10 campus kiosks start unassigned so real @northwestu.edu staff can sign up
 * and request exclusive ownership for Super Admin approval.
 */
export const DEFAULT_KIOSK_OWNERS: (KioskOwnerProfile & { demoPassword: string })[] = [
  {
    id: 'owner-super-admin',
    email: 'admin@northwestu.edu',
    full_name: 'Campus IT Admin',
    department: 'Campus Communications & IT',
    role: 'super_admin',
    assigned_displays: [
      'nu-display',
      'feehall',
      'hsc1',
      'hsc2',
      'pecota',
      '6710',
      'barton-downstairs',
      'barton-left-arrow',
      'barton-right-arrow',
      'chapel-display',
    ],
    demoPassword: 'EagleAdmin2026!',
    created_at: '2026-10-01T08:00:00.000Z',
  },
]

export const SHOWCASE_USER_ID = 'showcase-guest'

export const SHOWCASE_USER_PROFILE: KioskOwnerProfile = {
  id: SHOWCASE_USER_ID,
  email: 'showcase@northwestu.edu',
  full_name: 'Showcase Mode',
  department: 'Project Demo (No Sign-In)',
  role: 'super_admin',
  assigned_displays: [
    'nu-display',
    'feehall',
    'hsc1',
    'hsc2',
    'pecota',
    '6710',
    'barton-downstairs',
    'barton-left-arrow',
    'barton-right-arrow',
    'chapel-display',
  ],
  requested_displays: [],
  created_at: '2026-10-01T08:00:00.000Z',
}
