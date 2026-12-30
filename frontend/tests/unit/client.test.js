import { authApi, clearToken, notesApi, request, saveToken, setUnauthorizedHandler } from '../../src/api/client.js'

// Builds a fake fetch response.
function fakeResponse(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: body === undefined ? () => Promise.reject(new Error('no body')) : () => Promise.resolve(body),
  }
}

describe('api client', () => {
  beforeEach(() => {
    global.fetch = jest.fn()
    clearToken()
    setUnauthorizedHandler(null)
  })

  afterEach(() => {
    delete global.fetch
  })

  describe('Authorization header', () => {
    it('does not send Authorization when no token is saved', async () => {
      fetch.mockResolvedValue(fakeResponse(200, { data: { ok: true } }))

      await request('/api/notes')

      const options = fetch.mock.calls[0][1]
      expect(options.headers.Authorization).toBeUndefined()
    })

    it('sends Authorization: Bearer <token> when a token is saved', async () => {
      saveToken('abc123')
      fetch.mockResolvedValue(fakeResponse(200, { data: { ok: true } }))

      await request('/api/notes')

      const options = fetch.mock.calls[0][1]
      expect(options.headers.Authorization).toBe('Bearer abc123')
    })

    it('sends a JSON body with a Content-Type header', async () => {
      fetch.mockResolvedValue(fakeResponse(201, { data: { note: { id: '1' } } }))

      await notesApi.create({ title: 'Hello' })

      const [url, options] = fetch.mock.calls[0]
      expect(url).toBe('/api/notes')
      expect(options.method).toBe('POST')
      expect(options.headers['Content-Type']).toBe('application/json')
      expect(options.body).toBe(JSON.stringify({ title: 'Hello' }))
    })
  })

  describe('responses', () => {
    it('returns the data field of a successful response', async () => {
      fetch.mockResolvedValue(fakeResponse(200, { success: true, data: { user: { id: 'u1' } } }))

      const data = await authApi.me()

      expect(data).toEqual({ user: { id: 'u1' } })
    })

    it('returns null for a 204 response', async () => {
      fetch.mockResolvedValue(fakeResponse(204))

      const data = await notesApi.remove('n1')

      expect(data).toBeNull()
    })
  })

  describe('errors', () => {
    it('uses error.message from the response body', async () => {
      fetch.mockResolvedValue(
        fakeResponse(400, {
          success: false,
          error: { message: 'Validation failed', details: [{ field: 'title', message: 'Required' }] },
        }),
      )

      await expect(request('/api/notes')).rejects.toMatchObject({
        message: 'Validation failed',
        status: 400,
        details: [{ field: 'title', message: 'Required' }],
      })
    })

    it('falls back to a generic message when the body has no JSON', async () => {
      fetch.mockResolvedValue(fakeResponse(502))

      await expect(request('/api/notes')).rejects.toMatchObject({
        message: 'Something went wrong',
        status: 502,
      })
    })

    it('shows a friendly message when the server cannot be reached', async () => {
      fetch.mockRejectedValue(new TypeError('Failed to fetch'))

      await expect(request('/api/notes')).rejects.toThrow('Could not reach the server')
    })
  })

  describe('401 handling', () => {
    it('calls onUnauthorized for a 401 on a request that sent a token', async () => {
      const onUnauthorized = jest.fn()
      setUnauthorizedHandler(onUnauthorized)
      saveToken('expired-token')
      fetch.mockResolvedValue(fakeResponse(401, { error: { message: 'Token expired' } }))

      await expect(authApi.me()).rejects.toThrow('Token expired')

      expect(onUnauthorized).toHaveBeenCalledTimes(1)
    })

    it('does not call onUnauthorized for a 401 on login (no token)', async () => {
      const onUnauthorized = jest.fn()
      setUnauthorizedHandler(onUnauthorized)
      fetch.mockResolvedValue(fakeResponse(401, { error: { message: 'Invalid email or password' } }))

      await expect(authApi.login('a@b.com', 'wrong-password')).rejects.toThrow(
        'Invalid email or password',
      )

      expect(onUnauthorized).not.toHaveBeenCalled()
    })
  })

  describe('notesApi.listAll', () => {
    it('loads every page of notes', async () => {
      fetch
        .mockResolvedValueOnce(
          fakeResponse(200, { data: { notes: [{ id: '1' }], pagination: { totalPages: 2 } } }),
        )
        .mockResolvedValueOnce(
          fakeResponse(200, { data: { notes: [{ id: '2' }], pagination: { totalPages: 2 } } }),
        )

      const notes = await notesApi.listAll()

      expect(notes).toEqual([{ id: '1' }, { id: '2' }])
      expect(fetch).toHaveBeenCalledTimes(2)
    })
  })
})
