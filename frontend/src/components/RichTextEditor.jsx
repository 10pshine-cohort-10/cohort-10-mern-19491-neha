import { useEffect } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder } from '@tiptap/extensions'

// Small inline SVG icons. currentColor lets the CSS pick the color.
function Icon({ children }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

// The toolbar, as groups of buttons. Groups are separated by a thin divider.
// isActive is left out for buttons that are actions (undo) and not on/off toggles.
const TOOLBAR_GROUPS = [
  [
    {
      name: 'bold',
      label: 'Bold',
      shortcut: 'Ctrl+B',
      icon: <strong>B</strong>,
      run: (editor) => editor.chain().focus().toggleBold().run(),
      isActive: (editor) => editor.isActive('bold'),
    },
    {
      name: 'italic',
      label: 'Italic',
      shortcut: 'Ctrl+I',
      icon: <em>I</em>,
      run: (editor) => editor.chain().focus().toggleItalic().run(),
      isActive: (editor) => editor.isActive('italic'),
    },
    {
      name: 'underline',
      label: 'Underline',
      shortcut: 'Ctrl+U',
      icon: <u>U</u>,
      run: (editor) => editor.chain().focus().toggleUnderline().run(),
      isActive: (editor) => editor.isActive('underline'),
    },
    {
      name: 'strike',
      label: 'Strikethrough',
      shortcut: 'Ctrl+Shift+S',
      icon: <s>S</s>,
      run: (editor) => editor.chain().focus().toggleStrike().run(),
      isActive: (editor) => editor.isActive('strike'),
    },
  ],
  [
    {
      name: 'heading',
      label: 'Heading',
      shortcut: 'Ctrl+Alt+2',
      icon: <strong>H2</strong>,
      run: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run(),
      isActive: (editor) => editor.isActive('heading', { level: 2 }),
    },
    {
      name: 'bulletList',
      label: 'Bullet list',
      shortcut: 'Ctrl+Shift+8',
      icon: (
        <Icon>
          <line x1="9" y1="6" x2="20" y2="6" />
          <line x1="9" y1="12" x2="20" y2="12" />
          <line x1="9" y1="18" x2="20" y2="18" />
          <circle cx="4.5" cy="6" r="1" />
          <circle cx="4.5" cy="12" r="1" />
          <circle cx="4.5" cy="18" r="1" />
        </Icon>
      ),
      run: (editor) => editor.chain().focus().toggleBulletList().run(),
      isActive: (editor) => editor.isActive('bulletList'),
    },
    {
      name: 'orderedList',
      label: 'Numbered list',
      shortcut: 'Ctrl+Shift+7',
      icon: (
        <Icon>
          <line x1="10" y1="6" x2="20" y2="6" />
          <line x1="10" y1="12" x2="20" y2="12" />
          <line x1="10" y1="18" x2="20" y2="18" />
          <path d="M4 5h1v4" />
          <path d="M4 15h2l-2 3h2" />
        </Icon>
      ),
      run: (editor) => editor.chain().focus().toggleOrderedList().run(),
      isActive: (editor) => editor.isActive('orderedList'),
    },
    {
      name: 'blockquote',
      label: 'Quote',
      shortcut: 'Ctrl+Shift+B',
      icon: (
        <Icon>
          <path d="M7 7H5a1 1 0 0 0-1 1v3a1 1 0 0 0 1 1h3v1a3 3 0 0 1-3 3" />
          <path d="M17 7h-2a1 1 0 0 0-1 1v3a1 1 0 0 0 1 1h3v1a3 3 0 0 1-3 3" />
        </Icon>
      ),
      run: (editor) => editor.chain().focus().toggleBlockquote().run(),
      isActive: (editor) => editor.isActive('blockquote'),
    },
    {
      name: 'code',
      label: 'Inline code',
      shortcut: 'Ctrl+E',
      icon: (
        <Icon>
          <polyline points="8 7 3 12 8 17" />
          <polyline points="16 7 21 12 16 17" />
        </Icon>
      ),
      run: (editor) => editor.chain().focus().toggleCode().run(),
      isActive: (editor) => editor.isActive('code'),
    },
  ],
  [
    {
      name: 'undo',
      label: 'Undo',
      shortcut: 'Ctrl+Z',
      icon: (
        <Icon>
          <path d="M9 14 4 9l5-5" />
          <path d="M4 9h11a5 5 0 0 1 0 10h-3" />
        </Icon>
      ),
      run: (editor) => editor.chain().focus().undo().run(),
    },
    {
      name: 'redo',
      label: 'Redo',
      shortcut: 'Ctrl+Shift+Z',
      icon: (
        <Icon>
          <path d="m15 14 5-5-5-5" />
          <path d="M20 9H9a5 5 0 0 0 0 10h3" />
        </Icon>
      ),
      run: (editor) => editor.chain().focus().redo().run(),
    },
    {
      name: 'clear',
      label: 'Clear formatting',
      icon: (
        <span>
          T<sub>×</sub>
        </span>
      ),
      // Removes bold/italic/etc. and turns headings, lists and quotes back into paragraphs.
      run: (editor) => editor.chain().focus().unsetAllMarks().clearNodes().run(),
    },
  ],
]

// value is the starting HTML. It is only read when the editor is created,
// so the parent should mount a new editor for each note.
// onChange gets '' for an empty editor, otherwise the editor's HTML. It is also
// called once right after the editor loads, with the HTML as the editor sees it.
function RichTextEditor({ value, onChange, placeholder, disabled = false }) {
  const editor = useEditor({
    extensions: [
      // Link is turned off, so notes can never contain javascript: links.
      StarterKit.configure({ link: false }),
      Placeholder.configure({ placeholder }),
    ],
    // Tiptap only keeps the tags it knows (paragraphs, bold, lists...),
    // so things like <script> are dropped when the HTML is loaded.
    content: value,
    editable: !disabled,
    editorProps: {
      attributes: {
        class: 'rich-text-content',
        'aria-label': 'Note content',
        'aria-multiline': 'true',
        role: 'textbox',
      },
    },
    onCreate: ({ editor }) => onChange(editor.isEmpty ? '' : editor.getHTML()),
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? '' : editor.getHTML()),
  })

  // Re-render the toolbar when the selection or formatting changes,
  // so the active buttons and undo/redo state stay correct.
  const toolbarState = useEditorState({
    editor,
    selector: ({ editor }) => {
      const state = {
        canUndo: editor.can().undo(),
        canRedo: editor.can().redo(),
      }
      for (const group of TOOLBAR_GROUPS) {
        for (const button of group) {
          if (button.isActive) {
            state[button.name] = button.isActive(editor)
          }
        }
      }
      return state
    },
  })

  useEffect(() => {
    // false: changing this is not an edit, so onChange is not called.
    editor.setEditable(!disabled, false)
  }, [editor, disabled])

  // useEditor only reads `content` once. If the parent passes a different value
  // later (e.g. another note), load it. Skip it when it already matches, so the
  // cursor does not jump while typing.
  useEffect(() => {
    const isSame = value === editor.getHTML() || (value === '' && editor.isEmpty)
    if (!isSame) {
      editor.commands.setContent(value, { emitUpdate: false })
    }
  }, [editor, value])

  function isButtonDisabled(button) {
    if (disabled) {
      return true
    }
    if (button.name === 'undo') {
      return !toolbarState.canUndo
    }
    if (button.name === 'redo') {
      return !toolbarState.canRedo
    }
    return false
  }

  return (
    <div className={disabled ? 'rich-text-editor disabled' : 'rich-text-editor'}>
      <div className="rte-toolbar" role="toolbar" aria-label="Formatting">
        {TOOLBAR_GROUPS.map((group, index) => (
          <div className="rte-group" key={index}>
            {group.map((button) => {
              const active = button.isActive ? toolbarState[button.name] : undefined
              return (
                <button
                  key={button.name}
                  type="button"
                  className={active ? 'rte-btn active' : 'rte-btn'}
                  onClick={() => button.run(editor)}
                  disabled={isButtonDisabled(button)}
                  aria-label={button.label}
                  aria-pressed={active}
                  title={button.shortcut ? `${button.label} (${button.shortcut})` : button.label}
                >
                  {button.icon}
                </button>
              )
            })}
          </div>
        ))}
      </div>

      <EditorContent editor={editor} className="rte-body" />
    </div>
  )
}

export default RichTextEditor
