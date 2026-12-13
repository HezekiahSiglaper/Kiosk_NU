/**
 * api/portal.js — Serverless + Vite Dev API route for Neon Postgres over HTTPS (port 443).
 *
 * Uses Neon's native HTTP SQL endpoint (`https://<host>/sql`) so it works on
 * campus networks (where port 5432 is blocked), on Vercel, and in local Vite dev
 * with zero extra npm dependencies.
 */

import crypto from 'node:crypto'

const SEEDED_PASSWORDS = {
  'admin@northwestu.edu': 'EagleAdmin2026!',
}

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(plain, salt, 64).toString('hex')
  return `scrypt$${salt}$${hash}`
}

function verifyPassword(plain, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false
  const parts = stored.split('$')
  if (parts.length !== 3) return false
  const [, salt, hexHash] = parts
  if (!salt || !hexHash) return false
  const expected = Buffer.from(hexHash, 'hex')
  const derived = crypto.scryptSync(plain, salt, expected.length)
  if (derived.length !== expected.length) return false
  return crypto.timingSafeEqual(derived, expected)
}

function sanitizeOwner(row) {
  if (!row) return null
  const { password_hash: _ignored, ...clean } = row
  return {
    ...clean,
    assigned_displays: Array.isArray(clean.assigned_displays)
      ? clean.assigned_displays
      : [],
    requested_displays: Array.isArray(clean.requested_displays)
      ? clean.requested_displays
      : [],
  }
}

function normalizeDisplayIds(list) {
  if (!Array.isArray(list)) return []
  return Array.from(
    new Set(list.map((id) => String(id || '').trim()).filter(Boolean)),
  )
}

async function findConflictingOwner(dbUrl, displayIds, excludeEmail = '') {
  if (!displayIds || displayIds.length === 0) return null
  const others = await neonQuery(
    dbUrl,
    `SELECT email, full_name, assigned_displays
     FROM public.kiosk_owners
     WHERE role <> 'super_admin' AND lower(email) <> $1`,
    [excludeEmail.trim().toLowerCase()],
  )
  for (const other of others) {
    const owned = Array.isArray(other.assigned_displays)
      ? other.assigned_displays
      : []
    for (const id of displayIds) {
      if (owned.includes(id)) {
        return {
          displayId: id,
          ownerName: other.full_name,
          ownerEmail: other.email,
        }
      }
    }
  }
  return null
}

function normalizeConnectionString(raw) {
  return raw
    .trim()
    .replace(/([?&])channel_binding=[^&]*(&?)/g, (_, p1, p2) => (p2 ? p1 : ''))
}

async function neonQuery(connectionString, query, params = []) {
  const cleanConn = normalizeConnectionString(connectionString)
  const parsed = new URL(cleanConn)
  const endpoint = `https://${parsed.hostname}/sql`
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Neon-Connection-String': cleanConn,
      'Neon-Raw-Text-Output': 'false',
      'Neon-Array-Mode': 'false',
    },
    body: JSON.stringify({ query, params }),
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText)
    throw new Error(`Neon SQL error (${res.status}): ${errText}`)
  }
  const data = await res.json()
  return data.rows || []
}

export async function handlePortalAction(body, dbUrl) {
  if (!dbUrl) {
    return { status: 503, data: { error: 'DATABASE_URL not configured' } }
  }

  const { action } = body || {}

  switch (action) {
    case 'status': {
      return { status: 200, data: { configured: true, provider: 'neon' } }
    }

    case 'list_displays': {
      const rows = await neonQuery(
        dbUrl,
        'SELECT * FROM public.displays ORDER BY name ASC',
      )
      return { status: 200, data: rows }
    }

    case 'heartbeat': {
      const { id, fields } = body
      if (!id || !fields) return { status: 200, data: { ok: true } }
      const allowed = [
        'status',
        'current_page',
        'current_url',
        'response_time',
        'software_version',
        'last_touch',
        'is_blackout',
        'emergency_message',
        'last_seen',
      ]
      const sets = ['updated_at = now()']
      const params = []
      for (const k of allowed) {
        if (k in fields) {
          params.push(fields[k])
          sets.push(`${k} = $${params.length}`)
        }
      }
      params.push(id)
      await neonQuery(
        dbUrl,
        `UPDATE public.displays SET ${sets.join(', ')} WHERE id = $${params.length}`,
        params,
      )
      return { status: 200, data: { ok: true } }
    }

    case 'list_commands': {
      const limit = Number(body.limit) || 40
      const rows = await neonQuery(
        dbUrl,
        'SELECT * FROM public.display_commands ORDER BY created_at DESC LIMIT $1',
        [limit],
      )
      return { status: 200, data: rows }
    }

    case 'list_events': {
      const limit = Number(body.limit) || 60
      const rows = await neonQuery(
        dbUrl,
        'SELECT * FROM public.display_events ORDER BY created_at DESC LIMIT $1',
        [limit],
      )
      return { status: 200, data: rows }
    }

    case 'log_event': {
      const { display_id, event_type, message } = body
      await neonQuery(
        dbUrl,
        `INSERT INTO public.display_events (display_id, event_type, message)
         VALUES ($1, $2, $3)`,
        [display_id || null, event_type || 'info', message || null],
      )
      return { status: 200, data: { ok: true } }
    }

    case 'send_command': {
      const { display_id, command, payload } = body
      const rows = await neonQuery(
        dbUrl,
        `INSERT INTO public.display_commands (display_id, command, payload)
         VALUES ($1, $2, $3::jsonb)
         RETURNING *`,
        [display_id, command, JSON.stringify(payload || {})],
      )
      return { status: 200, data: rows[0] || null }
    }

    case 'list_content': {
      const rows = await neonQuery(
        dbUrl,
        'SELECT * FROM public.kiosk_content ORDER BY created_at DESC',
      )
      return { status: 200, data: rows }
    }

    case 'create_content': {
      const f = body.item || {}
      const rows = await neonQuery(
        dbUrl,
        `INSERT INTO public.kiosk_content (
          title, subtitle, body, content_type, theme, media_url,
          event_date, event_time, event_location, cta_label, cta_url,
          target_displays, start_date, end_date, duration_seconds,
          status, author_name
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11,
          $12::text[], $13, $14, $15,
          $16, $17
        ) RETURNING *`,
        [
          f.title,
          f.subtitle || null,
          f.body || null,
          f.content_type || 'poster',
          f.theme || 'midnight',
          f.media_url || null,
          f.event_date || null,
          f.event_time || null,
          f.event_location || null,
          f.cta_label || null,
          f.cta_url || null,
          Array.isArray(f.target_displays) && f.target_displays.length > 0
            ? f.target_displays
            : ['all'],
          f.start_date || null,
          f.end_date || null,
          Number(f.duration_seconds) || 15,
          f.status || 'published',
          f.author_name || 'Campus Staff',
        ],
      )
      return { status: 200, data: rows[0] }
    }

    case 'update_content': {
      const { id, updates } = body
      if (!id || !updates) {
        return { status: 400, data: { error: 'Missing id or updates' } }
      }
      const allowed = [
        'title',
        'subtitle',
        'body',
        'content_type',
        'theme',
        'media_url',
        'event_date',
        'event_time',
        'event_location',
        'cta_label',
        'cta_url',
        'target_displays',
        'start_date',
        'end_date',
        'duration_seconds',
        'status',
        'author_name',
      ]
      const sets = ['updated_at = now()']
      const params = []
      for (const key of allowed) {
        if (key in updates) {
          params.push(updates[key])
          sets.push(
            key === 'target_displays'
              ? `${key} = $${params.length}::text[]`
              : `${key} = $${params.length}`,
          )
        }
      }
      params.push(id)
      const rows = await neonQuery(
        dbUrl,
        `UPDATE public.kiosk_content SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING *`,
        params,
      )
      return { status: 200, data: rows[0] || null }
    }

    case 'delete_content': {
      const { id } = body
      await neonQuery(dbUrl, 'DELETE FROM public.kiosk_content WHERE id = $1', [id])
      return { status: 200, data: { ok: true } }
    }

    case 'list_owners': {
      const rows = await neonQuery(
        dbUrl,
        'SELECT * FROM public.kiosk_owners ORDER BY full_name ASC',
      )
      return { status: 200, data: rows.map(sanitizeOwner) }
    }

    case 'upsert_owner': {
      const o = body.owner || {}
      const email = String(o.email || '').trim().toLowerCase()
      const role = o.role || 'kiosk_owner'
      const assignedDisplays = normalizeDisplayIds(o.assigned_displays)
      if (role !== 'super_admin' && assignedDisplays.length > 0) {
        const conflict = await findConflictingOwner(dbUrl, assignedDisplays, email)
        if (conflict) {
          return {
            status: 409,
            data: {
              error: `Kiosk '${conflict.displayId}' is already owned by ${conflict.ownerName}. Unassign it first before assigning it to another owner.`,
            },
          }
        }
      }
      const passwordHash =
        typeof o.password === 'string' && o.password.trim()
          ? hashPassword(o.password.trim())
          : null
      const rows = await neonQuery(
        dbUrl,
        `INSERT INTO public.kiosk_owners (email, full_name, department, role, assigned_displays, password_hash, updated_at)
         VALUES ($1, $2, $3, $4, $5::text[], $6, now())
         ON CONFLICT (email) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           department = EXCLUDED.department,
           role = EXCLUDED.role,
           assigned_displays = EXCLUDED.assigned_displays,
           password_hash = COALESCE(EXCLUDED.password_hash, public.kiosk_owners.password_hash),
           updated_at = now()
         RETURNING *`,
        [
          email,
          o.full_name,
          o.department || 'Campus Staff',
          role,
          assignedDisplays,
          passwordHash,
        ],
      )
      return { status: 200, data: sanitizeOwner(rows[0]) }
    }

    case 'reassign_kiosk': {
      const displayId = String(body.display_id || '').trim()
      const newOwnerId = body.new_owner_id ? String(body.new_owner_id).trim() : ''
      if (!displayId) {
        return { status: 400, data: { error: 'Missing display_id' } }
      }
      await neonQuery(
        dbUrl,
        `UPDATE public.kiosk_owners
         SET assigned_displays = array_remove(assigned_displays, $1),
             updated_at = now()
         WHERE role <> 'super_admin' AND $1 = ANY(assigned_displays)`,
        [displayId],
      )
      if (newOwnerId) {
        await neonQuery(
          dbUrl,
          `UPDATE public.kiosk_owners
           SET assigned_displays = array_append(array_remove(assigned_displays, $1), $1),
               requested_displays = array_remove(requested_displays, $1),
               updated_at = now()
           WHERE id = $2 AND role <> 'super_admin'`,
          [displayId, newOwnerId],
        )
      }
      const rows = await neonQuery(
        dbUrl,
        'SELECT * FROM public.kiosk_owners ORDER BY full_name ASC',
      )
      return { status: 200, data: rows.map(sanitizeOwner) }
    }

    case 'resolve_kiosk_request': {
      const ownerId = String(body.owner_id || '').trim()
      const actionType = body.action_type === 'decline' ? 'decline' : 'approve'
      const singleDisplayId = body.display_id ? String(body.display_id).trim() : ''
      if (!ownerId) {
        return { status: 400, data: { error: 'Missing owner_id' } }
      }
      const found = await neonQuery(
        dbUrl,
        'SELECT * FROM public.kiosk_owners WHERE id = $1 LIMIT 1',
        [ownerId],
      )
      if (found.length === 0) {
        return { status: 404, data: { error: 'Staff account not found' } }
      }
      const owner = found[0]
      const currentRequested = normalizeDisplayIds(owner.requested_displays)
      const currentAssigned = normalizeDisplayIds(owner.assigned_displays)
      const targets = singleDisplayId ? [singleDisplayId] : currentRequested

      if (targets.length === 0) {
        const allRows = await neonQuery(
          dbUrl,
          'SELECT * FROM public.kiosk_owners ORDER BY full_name ASC',
        )
        return { status: 200, data: allRows.map(sanitizeOwner) }
      }

      if (actionType === 'approve') {
        const conflict = await findConflictingOwner(dbUrl, targets, owner.email)
        if (conflict) {
          return {
            status: 409,
            data: {
              error: `Cannot approve '${conflict.displayId}' because it is already owned by ${conflict.ownerName}. Unassign it first.`,
            },
          }
        }
        const nextAssigned = Array.from(new Set([...currentAssigned, ...targets]))
        const nextRequested = currentRequested.filter((id) => !targets.includes(id))
        await neonQuery(
          dbUrl,
          `UPDATE public.kiosk_owners
           SET assigned_displays = $1::text[],
               requested_displays = $2::text[],
               updated_at = now()
           WHERE id = $3`,
          [nextAssigned, nextRequested, ownerId],
        )
        for (const t of targets) {
          await neonQuery(
            dbUrl,
            `UPDATE public.kiosk_owners
             SET requested_displays = array_remove(requested_displays, $1),
                 updated_at = now()
             WHERE id <> $2 AND $1 = ANY(requested_displays)`,
            [t, ownerId],
          )
        }
      } else {
        const nextRequested = currentRequested.filter((id) => !targets.includes(id))
        await neonQuery(
          dbUrl,
          `UPDATE public.kiosk_owners
           SET requested_displays = $1::text[],
               updated_at = now()
           WHERE id = $2`,
          [nextRequested, ownerId],
        )
      }

      const allRows = await neonQuery(
        dbUrl,
        'SELECT * FROM public.kiosk_owners ORDER BY full_name ASC',
      )
      return { status: 200, data: allRows.map(sanitizeOwner) }
    }

    case 'login': {
      const normalizedEmail = String(body.email || '').trim().toLowerCase()
      const password = String(body.password || '')
      if (!normalizedEmail || !password) {
        return {
          status: 400,
          data: { error: 'Please enter both your email address and password.' },
        }
      }
      const rows = await neonQuery(
        dbUrl,
        'SELECT * FROM public.kiosk_owners WHERE lower(email) = $1 LIMIT 1',
        [normalizedEmail],
      )
      if (rows.length === 0) {
        return {
          status: 401,
          data: {
            error:
              'No account found for that email. Please sign up with your @northwestu.edu email first.',
          },
        }
      }
      const row = rows[0]
      const ok = row.password_hash
        ? verifyPassword(password, row.password_hash)
        : password === (SEEDED_PASSWORDS[normalizedEmail] || 'Northwest2026!')
      if (!ok) {
        return {
          status: 401,
          data: { error: 'Invalid password for this account. Please try again.' },
        }
      }
      return { status: 200, data: { user: sanitizeOwner(row) } }
    }

    case 'signup': {
      const email = String(body.email || '').trim().toLowerCase()
      const fullName = String(body.full_name || '').trim()
      const department = String(body.department || '').trim() || 'Campus Staff'
      const password = String(body.password || '')
      const requestedDisplays = normalizeDisplayIds(body.requested_displays)

      if (fullName.length < 2) {
        return { status: 400, data: { error: 'Please enter your full name.' } }
      }
      if (!/^[^\s@]+@northwestu\.edu$/i.test(email)) {
        return {
          status: 400,
          data: { error: 'Please sign up with your @northwestu.edu email address.' },
        }
      }
      if (password.length < 8) {
        return {
          status: 400,
          data: { error: 'Password must be at least 8 characters.' },
        }
      }

      const conflict = await findConflictingOwner(dbUrl, requestedDisplays, email)
      if (conflict) {
        return {
          status: 409,
          data: {
            error: `Kiosk '${conflict.displayId}' is already owned by ${conflict.ownerName}. Please choose an unassigned kiosk.`,
          },
        }
      }

      const existing = await neonQuery(
        dbUrl,
        'SELECT id FROM public.kiosk_owners WHERE lower(email) = $1 LIMIT 1',
        [email],
      )
      if (existing.length > 0) {
        return {
          status: 409,
          data: {
            error:
              'An account with this @northwestu.edu email already exists. Please sign in instead.',
          },
        }
      }

      const passwordHash = hashPassword(password)
      const rows = await neonQuery(
        dbUrl,
        `INSERT INTO public.kiosk_owners (email, full_name, department, role, assigned_displays, requested_displays, password_hash)
         VALUES ($1, $2, $3, 'kiosk_owner', '{}'::text[], $4::text[], $5)
         RETURNING *`,
        [email, fullName, department, requestedDisplays, passwordHash],
      )
      return { status: 200, data: { user: sanitizeOwner(rows[0]) } }
    }

    default:
      return { status: 400, data: { error: `Unknown action: ${action}` } }
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }
  try {
    const result = await handlePortalAction(req.body, process.env.DATABASE_URL)
    res.status(result.status).json(result.data)
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) })
  }
}
