import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import NoteModal from '../../src/components/NoteModal.jsx'

// Tiptap is ESM-heavy and needs a real browser, so the editor is replaced by a
// simple <textarea>. Like the real editor, it calls onChange once after loading.
jest.mock('../../src/components/RichTextEditor.jsx', () => ({
  __esModule: true,
  default: function MockRichTextEditor({ value, onChange }) {
    // require() here, because jest.mock factories can't use imported variables.
    const { useEffect } = require('react')
    useEffect(() => {
      onChange(value)
      // Only on mount, like the real editor's onCreate.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    return (
      <textarea
        aria-label="Note content"
        defaultValue={value}
        onChange={(event) => onChange(event.target.value)}
      />
    )
  },
}))

const existingNote = {
  _id: 'n1',
  title: 'Old title',
  content: '<p>Old content</p>',
  tags: ['work'],
  isPinned: false,
}

function renderModal(note, onSave = jest.fn().mockResolvedValue(undefined)) {
  const onClose = jest.fn()
  render(<NoteModal note={note} onSave={onSave} onClose={onClose} />)
  return { onSave, onClose }
}

describe('NoteModal', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('blocks saving a new note with an empty title', async () => {
    const user = userEvent.setup()
    const { onSave } = renderModal(null)

    await user.type(screen.getByLabelText('Note content'), '<p>Some text</p>')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(screen.getByText('Title is required')).toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('sends all four fields when creating a note', async () => {
    const user = userEvent.setup()
    const { onSave } = renderModal(null)

    await user.type(screen.getByLabelText('Title'), '  New note  ')
    await user.type(screen.getByLabelText('Note content'), '<p>Hello</p>')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(onSave).toHaveBeenCalledWith({
      title: 'New note',
      content: '<p>Hello</p>',
      tags: [],
      isPinned: false,
    })
  })

  it('sends only the changed fields when editing (PATCH)', async () => {
    const user = userEvent.setup()
    const { onSave } = renderModal(existingNote)

    const titleInput = screen.getByLabelText('Title')
    await user.clear(titleInput)
    await user.type(titleInput, 'New title')
    await user.click(screen.getByRole('checkbox', { name: 'Pin this note' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(onSave).toHaveBeenCalledWith({ title: 'New title', isPinned: true })
  })

  it('closes without an API call when nothing changed', async () => {
    const user = userEvent.setup()
    const { onSave, onClose } = renderModal(existingNote)

    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(onSave).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('asks for confirmation when Cancel is clicked with unsaved changes', async () => {
    const user = userEvent.setup()
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(false)
    const { onClose } = renderModal(existingNote)

    await user.type(screen.getByLabelText('Title'), ' edited')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(confirmSpy).toHaveBeenCalledWith('Discard your changes?')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes on Cancel without asking when nothing changed', async () => {
    const user = userEvent.setup()
    const confirmSpy = jest.spyOn(window, 'confirm')
    const { onClose } = renderModal(existingNote)

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(confirmSpy).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('shows the server error when saving fails', async () => {
    const user = userEvent.setup()
    const onSave = jest.fn().mockRejectedValue(new Error('Note not found'))
    renderModal(existingNote, onSave)

    await user.type(screen.getByLabelText('Title'), '!')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Note not found')).toHaveClass('banner-error')
  })
})
