import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { fetchDisplays } from '../services/displays'
import { NuMark } from '../components/NuMark'
import { Button } from '../components/Button'
import {
  DEFAULT_CAMPUS_DISPLAYS,
  type CampusDisplayOption,
} from '../types/content'

export default function LoginPage() {
  const { user, owners, login, signup, enterShowcaseMode } = useAuth()
  const navigate = useNavigate()

  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [fullName, setFullName] = useState('')
  const [department, setDepartment] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [requestedDisplays, setRequestedDisplays] = useState<string[]>([])
  const [campusDisplays, setCampusDisplays] = useState<CampusDisplayOption[]>(
    DEFAULT_CAMPUS_DISPLAYS,
  )
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchDisplays()
      .then((rows) => {
        if (!cancelled && rows.length > 0) {
          setCampusDisplays(
            rows.map((d) => ({
              id: d.id,
              name: d.name,
              location: d.location,
              orientation: d.orientation || 'Portrait',
              notes:
                d.notes ||
                DEFAULT_CAMPUS_DISPLAYS.find((def) => def.id === d.id)?.notes,
            })),
          )
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  if (user) {
    return <Navigate to="/portal" replace />
  }

  const switchMode = (nextMode: 'signin' | 'signup') => {
    setMode(nextMode)
    setError(null)
  }

  const handleShowcaseEntry = () => {
    enterShowcaseMode()
    navigate('/portal', { replace: true })
  }

  const toggleRequestedDisplay = (displayId: string) => {
    setRequestedDisplays((prev) =>
      prev.includes(displayId)
        ? prev.filter((id) => id !== displayId)
        : [...prev, displayId],
    )
  }

  const hasAvailableKiosks = campusDisplays.some(
    (d) =>
      !owners.some(
        (o) => o.role === 'kiosk_owner' && o.assigned_displays.includes(d.id),
      ),
  )

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (mode === 'signup') {
      if (password !== confirmPassword) {
        setError('Passwords do not match. Please re-enter your password.')
        return
      }
      setSubmitting(true)
      try {
        const res = await signup({
          full_name: fullName,
          email,
          department,
          password,
          requested_displays: requestedDisplays,
        })
        if (!res.ok) {
          setError(res.error || 'Could not create account')
        } else {
          navigate('/portal', { replace: true })
        }
      } finally {
        setSubmitting(false)
      }
      return
    }

    setSubmitting(true)
    try {
      const res = await login(email, password)
      if (!res.ok) {
        setError(res.error || 'Invalid credentials')
      } else {
        navigate('/portal', { replace: true })
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col justify-between">
      {/* Top Branding Bar */}
      <header className="border-b border-white/10 bg-nu-midnight/95">
        <div className="max-w-7xl mx-auto px-8 py-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <NuMark size={32} />
            <div className="leading-tight">
              <div className="font-serif text-[18px] text-nu-wisp leading-none">
                Northwest University
              </div>
              <div className="text-[11px] font-bold tracking-[0.28em] uppercase text-nu-tour mt-1">
                Kiosk Content & Operations Portal
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleShowcaseEntry}
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-nu-tour/15 hover:bg-nu-tour/25 text-nu-tour border border-nu-tour/40 transition-colors"
            >
              Skip Sign-In (Showcase)
            </button>
            <span className="nu-pill hidden sm:inline-flex">Authorized Staff Only</span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-xl w-full mx-auto px-6 py-12 flex items-center">
        <div className="w-full nu-card p-8 border border-white/15 space-y-6">
            <div className="space-y-3">
              <div className="inline-flex p-1 rounded-full bg-nu-midnight/90 border border-white/15">
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className={[
                    'px-4 py-1.5 rounded-full text-xs font-bold transition-colors',
                    mode === 'signin'
                      ? 'bg-nu-tour text-nu-midnight'
                      : 'text-nu-skylight hover:text-nu-wisp',
                  ].join(' ')}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className={[
                    'px-4 py-1.5 rounded-full text-xs font-bold transition-colors',
                    mode === 'signup'
                      ? 'bg-nu-tour text-nu-midnight'
                      : 'text-nu-skylight hover:text-nu-wisp',
                  ].join(' ')}
                >
                  Sign Up (@northwestu.edu)
                </button>
              </div>

              <div>
                <div className="nu-eyebrow">
                  {mode === 'signin' ? 'Staff Authentication' : 'New Staff Registration'}
                </div>
                <h1 className="text-3xl font-serif text-nu-wisp mt-1">
                  {mode === 'signin' ? 'Kiosk Owner Sign In' : 'Create Staff Account'}
                </h1>
                <p className="text-xs text-nu-skylight mt-2 leading-relaxed">
                  {mode === 'signin'
                    ? 'Sign in with your Northwest University account to manage slides on your assigned campus kiosks or request placement on other building screens.'
                    : 'Register with your @northwestu.edu email to submit campus posters and event slides for kiosk owner approval.'}
                </p>
              </div>
            </div>

            {error && (
              <div className="p-3.5 rounded-xl bg-nu-amber/15 border border-nu-amber/50 text-xs text-nu-tour font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" autoComplete="on">
              {mode === 'signup' && (
                <>
                  <div>
                    <label
                      htmlFor="signup-name"
                      className="block text-xs font-semibold text-nu-skylight mb-1.5"
                    >
                      Full Name
                    </label>
                    <input
                      id="signup-name"
                      name="full_name"
                      type="text"
                      autoComplete="name"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g., Caleb Wright"
                      className="w-full rounded-xl bg-nu-midnight/90 border border-white/15 px-3.5 py-2.5 text-sm text-nu-wisp placeholder:text-nu-skylight/40 focus:outline-none focus:border-nu-tour"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="signup-department"
                      className="block text-xs font-semibold text-nu-skylight mb-1.5"
                    >
                      Department / Campus Organization
                    </label>
                    <input
                      id="signup-department"
                      name="department"
                      type="text"
                      autoComplete="organization"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="e.g., Eagle Athletics or Student Club"
                      className="w-full rounded-xl bg-nu-midnight/90 border border-white/15 px-3.5 py-2.5 text-sm text-nu-wisp placeholder:text-nu-skylight/40 focus:outline-none focus:border-nu-tour"
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold text-nu-skylight mb-1.5"
                >
                  University Email Address
                </label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete={mode === 'signin' ? 'username' : 'email'}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@northwestu.edu"
                  className="w-full rounded-xl bg-nu-midnight/90 border border-white/15 px-3.5 py-2.5 text-sm text-nu-wisp placeholder:text-nu-skylight/40 focus:outline-none focus:border-nu-tour"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-nu-skylight mb-1.5"
                >
                  {mode === 'signin' ? 'Password' : 'Password (8+ characters)'}
                </label>
                <input
                  id="login-password"
                  name="password"
                  type="password"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  required
                  minLength={mode === 'signup' ? 8 : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full rounded-xl bg-nu-midnight/90 border border-white/15 px-3.5 py-2.5 text-sm text-nu-wisp placeholder:text-nu-skylight/40 focus:outline-none focus:border-nu-tour"
                />
              </div>

              {mode === 'signup' && (
                <>
                  <div>
                    <label
                      htmlFor="signup-confirm-password"
                      className="block text-xs font-semibold text-nu-skylight mb-1.5"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="signup-confirm-password"
                      name="confirm_password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full rounded-xl bg-nu-midnight/90 border border-white/15 px-3.5 py-2.5 text-sm text-nu-wisp placeholder:text-nu-skylight/40 focus:outline-none focus:border-nu-tour"
                    />
                  </div>

                  {/* Exclusive Kiosk Request Picker (Super Admin Approves) */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-nu-skylight">
                        Request Kiosk Ownership (Optional · Super Admin Approves)
                      </label>
                      <span className="text-[10px] text-nu-tour font-semibold">
                        1 Owner / Kiosk
                      </span>
                    </div>
                    <p className="text-[11px] text-nu-skylight/75 leading-snug">
                      Each screen can only have one Kiosk Owner. Pick any unassigned
                      screen for your building, or skip to submit slides for approval.
                    </p>
                    <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                      {campusDisplays.map((d) => {
                        const existingOwner = owners.find(
                          (o) =>
                            o.role === 'kiosk_owner' &&
                            o.assigned_displays.includes(d.id),
                        )
                        const locked = Boolean(existingOwner)
                        const selected = requestedDisplays.includes(d.id)

                        return (
                          <label
                            key={d.id}
                            className={[
                              'p-2.5 rounded-xl border flex items-start gap-2.5 transition-colors',
                              locked
                                ? 'bg-white/[0.02] border-white/10 opacity-60 cursor-not-allowed'
                                : selected
                                  ? 'bg-nu-tour/15 border-nu-tour cursor-pointer'
                                  : 'bg-nu-midnight/70 border-white/15 hover:border-nu-sky/50 cursor-pointer',
                            ].join(' ')}
                          >
                            <input
                              type="checkbox"
                              disabled={locked}
                              checked={!locked && selected}
                              onChange={() => !locked && toggleRequestedDisplay(d.id)}
                              className="mt-0.5 accent-[#fbd945] shrink-0"
                            />
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-nu-wisp truncate">
                                  {d.name}
                                </span>
                                {locked ? (
                                  <span className="text-[9px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-nu-skylight shrink-0">
                                    Owned by {existingOwner?.full_name}
                                  </span>
                                ) : (
                                  <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-nu-leaf/20 text-nu-leaf border border-nu-leaf/40 shrink-0">
                                    Available
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-nu-skylight truncate">
                                {d.location} · {d.orientation}
                                {d.notes ? ` — ${d.notes}` : ''}
                              </div>
                            </div>
                          </label>
                        )
                      })}
                    </div>
                    {!hasAvailableKiosks && (
                      <div className="text-[11px] text-nu-skylight/75 bg-white/[0.03] border border-white/10 rounded-xl p-2.5">
                        All 10 kiosks currently have an owner assigned (locked to enforce
                        exclusive ownership). You can still register now as a Staff
                        Contributor or ask a Super Admin to transfer/unassign a screen.
                      </div>
                    )}
                  </div>
                </>
              )}

              <div className="pt-2">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={submitting}
                  className="w-full"
                >
                  {submitting
                    ? mode === 'signin'
                      ? 'Signing in...'
                      : 'Creating Account...'
                    : mode === 'signin'
                      ? 'Sign In to Kiosk Portal'
                      : 'Create Account & Continue'}
                </Button>
              </div>
            </form>

            {/* Temporary Project Showcase Entry (No Sign-In Required) */}
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.2em] text-nu-skylight/50">
                <span className="h-px flex-1 bg-white/10" />
                <span>or demo without signing in</span>
                <span className="h-px flex-1 bg-white/10" />
              </div>
              <Button
                type="button"
                variant="secondary"
                onClick={handleShowcaseEntry}
                className="w-full"
              >
                Continue Without Signing In (Showcase Mode)
              </Button>
              <p className="text-[11px] text-center text-nu-skylight/70">
                Opens the full Content Portal and Displays Operations Center without
                entering credentials.
              </p>
            </div>

            <div className="pt-4 border-t border-white/10 text-[11px] text-nu-skylight/75 space-y-2">
              <div>
                {mode === 'signin' ? (
                  <>
                    New Northwest University staff member?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className="text-nu-tour font-semibold hover:underline"
                    >
                      Create an account
                    </button>
                  </>
                ) : (
                  <>
                    Already have a staff account?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('signin')}
                      className="text-nu-tour font-semibold hover:underline"
                    >
                      Sign in instead
                    </button>
                  </>
                )}
              </div>
              <div className="space-y-1">
                <p>
                  <strong className="text-nu-wisp">How Kiosk Ownership Works:</strong>
                </p>
                <p>
                  • Each campus kiosk has an assigned owner who can publish updates
                  immediately to their screen(s).
                </p>
                <p>
                  • New sign-ups start with 0 owned kiosks and route submissions to kiosk
                  owners for approval until assigned a screen by a Super Admin.
                </p>
              </div>
            </div>
        </div>
      </main>

      <footer className="border-t border-white/10 bg-nu-midnight/95">
        <div className="max-w-7xl mx-auto px-8 py-4 flex items-center justify-between text-[12px] text-nu-skylight">
          <span>Northwest University · Campus Digital Signage</span>
          <span>Kirkland, Washington · Since 1934</span>
        </div>
      </footer>
    </div>
  )
}

