const BASE_URL = import.meta.env.VITE_API_BASE_URL || ''
const TOKEN_KEY = 'noted_token'
const LIST_ALL_PAGE_SIZE = 50 // the backend's largest allowed limit
const LIST_ALL_MAX_PAGES = 100

// The token is kept in memory too, so the app still works if localStorage is blocked.
let currentToken = readStoredToken()
let onUnauthorized = null

function readStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function getToken() {
  return currentToken
}

export function saveToken(token) {
  currentToken = token
  try {
    localStorage.setItem(TOKEN_KEY, token)
  } catch {
    // Storage is unavailable; the token only lasts until the page reloads.
  }
}

export function clearToken() {
  currentToken = null
  try {
    localStorage.removeItem(TOKEN_KEY)
  } catch {
    // Nothing to remove if storage is unavailable.
  }
}

export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler
}

export async function request(path, options = {}) {
  const method = options.method || 'GET'
  const headers = {}
  const token = getToken()

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  let res
  try {
    res = await fetch(BASE_URL + path, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    })
  } catch {
    throw new Error('Could not reach the server. Please check your connection.')
  }

  if (res.status === 204) {
    return null
  }

  let json = null
  try {
    json = await res.json()
  } catch {
    // Some errors (e.g. from a proxy) have no JSON body.
  }

  if (!res.ok) {
    // Only a request that sent a token means "session expired". A 401 from
    // /login (wrong password) must not log anyone out.
    if (res.status === 401 && token) {
      clearToken()
      if (onUnauthorized) {
        onUnauthorized()
      }
    }

    const error = new Error(json?.error?.message || 'Something went wrong')
    error.status = res.status
    error.details = json?.error?.details || []
    throw error
  }

  return json ? json.data : null
}

export const authApi = {
  signup: (name, email, password) =>
    request('/api/auth/signup', { method: 'POST', body: { name, email, password } }),
  login: (email, password) =>
    request('/api/auth/login', { method: 'POST', body: { email, password } }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  me: () => request('/api/auth/me'),
}

export const notesApi = {
  list: ({ page, limit, search, tag }) => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (search) {
      params.set('search', search)
    }
    if (tag) {
      params.set('tag', tag)
    }
    return request(`/api/notes?${params.toString()}`)
  },
  get: (id) => request(`/api/notes/${id}`),
  create: (note) => request('/api/notes', { method: 'POST', body: note }),
  update: (id, changes) => request(`/api/notes/${id}`, { method: 'PATCH', body: changes }),
  remove: (id) => request(`/api/notes/${id}`, { method: 'DELETE' }),

  // Loads every note, one page at a time. Used by export and the profile stats.
  listAll: async () => {
    const allNotes = []
    let page = 1
    // The page cap is a safety net so this loop can never run forever.
    while (page <= LIST_ALL_MAX_PAGES) {
      const data = await notesApi.list({ page, limit: LIST_ALL_PAGE_SIZE })
      allNotes.push(...data.notes)
      if (page >= data.pagination.totalPages) {
        break
      }
      page += 1
    }
    return allNotes
  },
}
