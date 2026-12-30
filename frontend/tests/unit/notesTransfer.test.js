import {
  cleanImportedNote,
  htmlToPlainText,
  parseImportFile,
  plainTextToHtml,
  sanitizeNoteHtml,
} from '../../src/utils/notesTransfer.js'

// A small stand-in for a File: parseImportFile only uses size and text().
function fakeFile(text) {
  return { size: text.length, text: () => Promise.resolve(text) }
}

describe('notesTransfer', () => {
  describe('cleanImportedNote', () => {
    const validNote = { title: 'Groceries', content: '<p>Milk</p>', tags: ['home'], isPinned: true }

    it('keeps a valid note with exactly the four allowed fields', () => {
      expect(cleanImportedNote(validNote)).toEqual({
        title: 'Groceries',
        content: '<p>Milk</p>',
        tags: ['home'],
        isPinned: true,
      })
    })

    it('trims the title', () => {
      expect(cleanImportedNote({ ...validNote, title: '  Groceries  ' }).title).toBe('Groceries')
    })

    it('skips notes with a missing, empty or too long title', () => {
      expect(cleanImportedNote({ ...validNote, title: undefined })).toBeNull()
      expect(cleanImportedNote({ ...validNote, title: '   ' })).toBeNull()
      expect(cleanImportedNote({ ...validNote, title: 'a'.repeat(151) })).toBeNull()
    })

    it('skips things that are not objects', () => {
      expect(cleanImportedNote(null)).toBeNull()
      expect(cleanImportedNote('a note')).toBeNull()
    })

    it('skips notes with empty or too long content', () => {
      expect(cleanImportedNote({ ...validNote, content: '' })).toBeNull()
      expect(cleanImportedNote({ ...validNote, content: '<p>   </p>' })).toBeNull()
      expect(cleanImportedNote({ ...validNote, content: 'a'.repeat(10001) })).toBeNull()
    })

    it('keeps content of exactly 10000 characters', () => {
      const content = 'a'.repeat(10000)
      expect(cleanImportedNote({ ...validNote, content }).content).toBe(content)
    })

    it('lowercases, trims and removes duplicate tags', () => {
      const note = cleanImportedNote({ ...validNote, tags: [' Work ', 'work', 'HOME', ''] })
      expect(note.tags).toEqual(['work', 'home'])
    })

    it('drops tags that are too long or not strings', () => {
      const note = cleanImportedNote({ ...validNote, tags: ['a'.repeat(31), 42, 'ok'] })
      expect(note.tags).toEqual(['ok'])
    })

    it('keeps at most 10 tags', () => {
      const tags = Array.from({ length: 15 }, (_, i) => `tag${i}`)
      expect(cleanImportedNote({ ...validNote, tags }).tags).toHaveLength(10)
    })

    it('uses an empty tag list when tags is not an array', () => {
      expect(cleanImportedNote({ ...validNote, tags: 'work' }).tags).toEqual([])
    })

    it('only pins a note when isPinned is exactly true', () => {
      expect(cleanImportedNote({ ...validNote, isPinned: 'true' }).isPinned).toBe(false)
      expect(cleanImportedNote({ ...validNote, isPinned: 1 }).isPinned).toBe(false)
      expect(cleanImportedNote({ ...validNote, isPinned: true }).isPinned).toBe(true)
    })

    it('drops extra keys such as _id and userId', () => {
      const note = cleanImportedNote({ ...validNote, _id: '123', userId: 'u1', createdAt: 'x' })
      expect(Object.keys(note).sort()).toEqual(['content', 'isPinned', 'tags', 'title'])
    })
  })

  describe('parseImportFile', () => {
    it('accepts a plain array of notes', async () => {
      const notes = await parseImportFile(fakeFile('[{"title":"A"}]'))
      expect(notes).toEqual([{ title: 'A' }])
    })

    it('accepts an object with a notes array', async () => {
      const notes = await parseImportFile(fakeFile('{"exportedAt":"2026-01-01","notes":[{"title":"A"}]}'))
      expect(notes).toEqual([{ title: 'A' }])
    })

    it('rejects other JSON shapes', async () => {
      await expect(parseImportFile(fakeFile('{"title":"A"}'))).rejects.toThrow(
        "doesn't look like a Noted export",
      )
      await expect(parseImportFile(fakeFile('"hello"'))).rejects.toThrow(
        "doesn't look like a Noted export",
      )
    })

    it('rejects invalid JSON', async () => {
      await expect(parseImportFile(fakeFile('{not json'))).rejects.toThrow('not valid JSON')
    })

    it('rejects files larger than 1 MB', async () => {
      const bigFile = { size: 1024 * 1024 + 1, text: () => Promise.resolve('[]') }
      await expect(parseImportFile(bigFile)).rejects.toThrow('too large')
    })

    it('rejects more than 200 notes', async () => {
      const notes = Array.from({ length: 201 }, () => ({ title: 'A' }))
      await expect(parseImportFile(fakeFile(JSON.stringify(notes)))).rejects.toThrow(
        'at most 200 notes',
      )
    })
  })

  describe('htmlToPlainText', () => {
    it('removes tags and keeps a space between paragraphs', () => {
      expect(htmlToPlainText('<p>one</p><p><strong>two</strong></p>')).toBe('one two')
    })

    it('returns plain text unchanged apart from extra spaces', () => {
      expect(htmlToPlainText('  hello \n  world ')).toBe('hello world')
    })

    it('cuts long text and adds an ellipsis', () => {
      expect(htmlToPlainText('<p>abcdefghij</p>', 5)).toBe('abcde…')
    })
  })

  describe('plainTextToHtml', () => {
    it('returns an empty string for blank text', () => {
      expect(plainTextToHtml('   ')).toBe('')
    })

    it('turns blank lines into paragraphs and single newlines into <br>', () => {
      expect(plainTextToHtml('line 1\nline 2\n\nnext')).toBe('<p>line 1<br>line 2</p><p>next</p>')
    })

    it('escapes HTML so a <script> tag shows up as text', () => {
      expect(plainTextToHtml('<script>alert("x")</script>')).toBe(
        '<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</p>',
      )
    })
  })

  describe('sanitizeNoteHtml', () => {
    it('removes scripts and attributes but keeps basic formatting', () => {
      const html = '<p onclick="steal()">Hi <strong>there</strong></p><script>alert(1)</script>'
      expect(sanitizeNoteHtml(html)).toBe('<p>Hi <strong>there</strong></p>')
    })
  })
})
