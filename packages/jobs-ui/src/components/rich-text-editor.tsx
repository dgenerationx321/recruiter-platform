'use client';

import { cn } from '@recruit/ui';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Redo2,
  Underline,
  Undo2,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';

/**
 * Job-description editor. Only the formatting the API keeps is offered (paragraphs, h2/h3,
 * lists, quotes, bold/italic/underline, links), so what the author sees is what gets published.
 */
export function RichTextEditor({
  id,
  value,
  onChange,
  labelledBy,
  describedBy,
  invalid,
  placeholder = 'Describe the role, the team and what success looks like…',
}: {
  id: string;
  value: string;
  onChange: (html: string) => void;
  labelledBy: string;
  describedBy?: string;
  invalid?: boolean;
  placeholder?: string;
}) {
  const editor = useEditor({
    // Rendered on the client only; avoids a hydration mismatch in Next.
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        horizontalRule: false,
        strike: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
      }),
    ],
    content: value,
    editorProps: {
      attributes: {
        id,
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-labelledby': labelledBy,
        ...(describedBy ? { 'aria-describedby': describedBy } : {}),
        ...(invalid ? { 'aria-invalid': 'true' } : {}),
        'data-placeholder': placeholder,
        class: 'jd-prose min-h-56 px-4 py-3 outline-none',
      },
    },
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? '' : e.getHTML()),
  });

  // Follow outside changes (form reset, loading a job) without fighting the user's typing.
  useEffect(() => {
    if (editor && !editor.isFocused && value !== editor.getHTML()) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive('bold'),
            italic: e.isActive('italic'),
            underline: e.isActive('underline'),
            h2: e.isActive('heading', { level: 2 }),
            h3: e.isActive('heading', { level: 3 }),
            bullet: e.isActive('bulletList'),
            ordered: e.isActive('orderedList'),
            quote: e.isActive('blockquote'),
            link: e.isActive('link'),
            canUndo: e.can().undo(),
            canRedo: e.can().redo(),
            empty: e.isEmpty,
          }
        : null,
  });

  const [linkDraft, setLinkDraft] = useState<string | null>(null);

  function toggleLink() {
    if (!editor) return;
    if (editor.isActive('link')) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    setLinkDraft('');
  }

  function applyLink() {
    const href = linkDraft?.trim();
    if (editor && href) {
      const url = /^(https?:|mailto:)/i.test(href) ? href : `https://${href}`;
      editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
    }
    setLinkDraft(null);
  }

  const tool = (
    label: string,
    icon: ReactNode,
    active: boolean,
    run: () => void,
    disabled = false,
  ) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={!editor || disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
      className={cn(
        'flex size-9 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-4',
        active && 'bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft',
      )}
    >
      {icon}
    </button>
  );

  const chain = () => editor?.chain().focus();
  const s = state ?? {
    bold: false,
    italic: false,
    underline: false,
    h2: false,
    h3: false,
    bullet: false,
    ordered: false,
    quote: false,
    link: false,
    canUndo: false,
    canRedo: false,
    empty: true,
  };

  return (
    <div
      className={cn(
        'overflow-hidden rounded-md border border-input bg-card transition-[border-color,box-shadow] duration-150',
        'focus-within:border-primary focus-within:shadow-[0_0_0_3px_var(--color-primary-soft)]',
        invalid && 'border-destructive',
      )}
    >
      <div
        role="toolbar"
        aria-label="Formatting"
        className="flex flex-wrap items-center gap-0.5 border-b bg-subtle px-1.5 py-1"
      >
        {tool('Bold', <Bold />, s.bold, () => chain()?.toggleBold().run())}
        {tool('Italic', <Italic />, s.italic, () => chain()?.toggleItalic().run())}
        {tool('Underline', <Underline />, s.underline, () => chain()?.toggleUnderline().run())}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        {tool('Heading', <Heading2 />, s.h2, () => chain()?.toggleHeading({ level: 2 }).run())}
        {tool('Subheading', <Heading3 />, s.h3, () => chain()?.toggleHeading({ level: 3 }).run())}
        {tool('Bulleted list', <List />, s.bullet, () => chain()?.toggleBulletList().run())}
        {tool('Numbered list', <ListOrdered />, s.ordered, () =>
          chain()?.toggleOrderedList().run(),
        )}
        {tool('Quote', <Quote />, s.quote, () => chain()?.toggleBlockquote().run())}
        {tool('Link', <Link2 />, s.link, toggleLink)}
        <span className="ml-auto flex gap-0.5">
          {tool('Undo', <Undo2 />, false, () => chain()?.undo().run(), !s.canUndo)}
          {tool('Redo', <Redo2 />, false, () => chain()?.redo().run(), !s.canRedo)}
        </span>
      </div>
      {linkDraft !== null ? (
        <div className="flex items-center gap-2 border-b bg-subtle px-2 py-1.5">
          <label htmlFor={`${id}-link`} className="sr-only">
            Link address
          </label>
          <input
            id={`${id}-link`}
            autoFocus
            inputMode="url"
            placeholder="acme.in/careers"
            value={linkDraft}
            onChange={(e) => setLinkDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyLink();
              } else if (e.key === 'Escape') {
                setLinkDraft(null);
              }
            }}
            className="h-9 min-w-0 flex-1 rounded-md border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-primary"
          />
          <button
            type="button"
            onClick={applyLink}
            className="h-9 cursor-pointer rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            Add link
          </button>
          <button
            type="button"
            onClick={() => setLinkDraft(null)}
            className="h-9 cursor-pointer rounded-md px-2 text-sm text-muted-foreground hover:bg-muted"
          >
            Cancel
          </button>
        </div>
      ) : null}
      <div className={cn('relative', s.empty && 'jd-empty')}>
        <EditorContent editor={editor} />
        {!editor ? <div className="min-h-56" aria-hidden /> : null}
      </div>
    </div>
  );
}

/** Read-only rendering of a stored (already sanitised) description. */
export function JobDescription({ html, className }: { html: string; className?: string }) {
  return (
    <div
      className={cn('jd-prose', className)}
      // The API stores descriptions after an allow-list sanitiser (ADR 0005).
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
