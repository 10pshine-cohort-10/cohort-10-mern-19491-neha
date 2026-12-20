import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import NoteCard from '../../src/components/NoteCard.jsx'

const note = {
  _id: 'n1',
  title: 'Shopping list',
  content: '<p>Buy <strong>milk</strong></p><script>alert(1)</script>',
  tags: ['home', 'errands'],
  isPinned: false,
  updatedAt: '2026-12-01T10:00:00.000Z',
}

function renderCard(handlers = {}) {
  const props = {
    note,
    onEdit: jest.fn(),
    onDelete: jest.fn(),
    onTogglePin: jest.fn(),
    onTagClick: jest.fn(),
    ...handlers,
  }
  const { container } = render(<NoteCard {...props} />)
  return { props, container }
}

describe('NoteCard', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('shows the note title', () => {
    renderCard()
    expect(screen.getByRole('heading', { name: 'Shopping list' })).toBeInTheDocument()
  })

  it('shows a plain-text preview without raw HTML tags or scripts', () => {
    const { container } = renderCard()
    const preview = container.querySelector('.note-card-preview')

    expect(preview).toHaveTextContent('Buy milk')
    expect(preview.textContent).not.toMatch(/<[^>]+>/)
    expect(container.querySelector('script')).toBeNull()
  })

  it('shows "No content" for an empty note', () => {
    render(
      <NoteCard
        note={{ ...note, content: '<p></p>' }}
        onEdit={jest.fn()}
        onDelete={jest.fn()}
        onTogglePin={jest.fn()}
        onTagClick={jest.fn()}
      />,
    )
    expect(screen.getByText('No content')).toBeInTheDocument()
  })

  it('calls the filter handler when a tag is clicked', async () => {
    const user = userEvent.setup()
    const { props } = renderCard()

    await user.click(screen.getByRole('button', { name: '#errands' }))

    expect(props.onTagClick).toHaveBeenCalledWith('errands')
  })

  it('calls onTogglePin and onEdit with the note', async () => {
    const user = userEvent.setup()
    const { props } = renderCard()

    await user.click(screen.getByRole('button', { name: 'Pin note' }))
    await user.click(screen.getByRole('button', { name: 'Edit note' }))

    expect(props.onTogglePin).toHaveBeenCalledWith(note)
    expect(props.onEdit).toHaveBeenCalledWith(note)
  })

  // The "Delete ...? This cannot be undone." confirm lives in NotesPage's
  // delete handler (passed in as onDelete), so the card itself never confirms.
  it('passes the note to onDelete and leaves the confirmation to the page', async () => {
    const user = userEvent.setup()
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(false)
    const { props } = renderCard()

    await user.click(screen.getByRole('button', { name: 'Delete note' }))

    expect(props.onDelete).toHaveBeenCalledWith(note)
    expect(confirmSpy).not.toHaveBeenCalled()
  })
})
