import React, { useMemo, useState } from 'react';
import { BookOpen, Edit3, Pin, PinOff, Plus, Search, Trash2 } from 'lucide-react';
import { DailyMetric, PersonalNote } from '../../shared/types';

interface DiaryNotesViewProps {
  notes: PersonalNote[];
  dailyMetrics: DailyMetric[];
  onCreateNote: (input: {
    title: string;
    content: string;
    pinned?: boolean;
    tags?: string[];
  }) => Promise<void>;
  onUpdateNote: (
    id: string,
    patch: Partial<{ title: string; content: string; pinned: boolean; tags: string[] }>
  ) => Promise<void>;
  onDeleteNote: (id: string) => Promise<void>;
}

export function DiaryNotesView({
  notes,
  dailyMetrics,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
}: DiaryNotesViewProps) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [pinned, setPinned] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [busy, setBusy] = useState(false);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [notes, searchQuery]);

  const diaryArchive = useMemo(
    () =>
      dailyMetrics
        .filter((m) => m.diaryEntry.trim().length > 0 || m.mood)
        .sort((a, b) => (a.date < b.date ? 1 : -1)),
    [dailyMetrics]
  );

  function startEdit(note: PersonalNote) {
    setEditingId(note.id);
    setTitle(note.title);
    setContent(note.content);
    setTagsRaw(note.tags.join(', '));
    setPinned(note.pinned);
  }

  function resetForm() {
    setEditingId(null);
    setTitle('');
    setContent('');
    setTagsRaw('');
    setPinned(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() && !content.trim()) return;
    setBusy(true);
    try {
      const tags = tagsRaw
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      if (editingId) {
        await onUpdateNote(editingId, {
          title: title.trim() || 'Untitled Note',
          content,
          pinned,
          tags,
        });
      } else {
        await onCreateNote({
          title: title.trim() || 'Untitled Note',
          content,
          pinned,
          tags,
        });
      }
      resetForm();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Personal Notes &amp; Private Diary</h1>
          <p className="page-subtitle">
            Your private notebook and reflection archive. Encrypted in transit, strictly scoped to
            you, never shared.
          </p>
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <form className="card stack" onSubmit={handleSubmit}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <h2 className="card-title">
              <Plus size={18} /> {editingId ? 'Edit Personal Note' : 'New Personal Note'}
            </h2>
            {editingId && (
              <button type="button" className="btn btn-sm" onClick={resetForm}>
                Cancel
              </button>
            )}
          </div>

          <div className="field">
            <label htmlFor="note-title">Title</label>
            <input
              id="note-title"
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Study Goals, Workout Ideas, Grocery List"
            />
          </div>

          <div className="field">
            <label htmlFor="note-content">Content</label>
            <textarea
              id="note-content"
              className="textarea"
              style={{ minHeight: 150 }}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write your private thoughts or plans..."
            />
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="note-tags">Tags (comma separated)</label>
              <input
                id="note-tags"
                className="input"
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
                placeholder="study, health, ideas"
              />
            </div>

            <div className="field" style={{ justifyContent: 'flex-end' }}>
              <label className="row" style={{ cursor: 'pointer', paddingBottom: 8 }}>
                <input
                  type="checkbox"
                  checked={pinned}
                  onChange={(e) => setPinned(e.target.checked)}
                />
                Pin to top of notes
              </label>
            </div>
          </div>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {editingId ? 'Update Note' : 'Save Private Note'}
            </button>
          </div>
        </form>

        <div className="card stack">
          <div className="card-header" style={{ marginBottom: 0 }}>
            <h2 className="card-title">Your Private Notes ({notes.length})</h2>
          </div>

          <div className="row">
            <div style={{ position: 'relative', flex: 1 }}>
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  left: 11,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                }}
              />
              <input
                className="input"
                style={{ paddingLeft: 34 }}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search only your own notes..."
                aria-label="Search personal notes"
              />
            </div>
          </div>

          {filteredNotes.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              {notes.length === 0
                ? 'No personal notes saved yet.'
                : 'No personal notes match your search.'}
            </p>
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              {filteredNotes.map((note) => (
                <div key={note.id} className="activity-item" style={{ flexDirection: 'column', gap: 8 }}>
                  <div className="row" style={{ width: '100%', justifyContent: 'space-between' }}>
                    <div className="row" style={{ gap: 8 }}>
                      {note.pinned && <span className="badge badge-primary">Pinned</span>}
                      <strong>{note.title}</strong>
                    </div>
                    <div className="row" style={{ gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title={note.pinned ? 'Unpin' : 'Pin'}
                        onClick={() => void onUpdateNote(note.id, { pinned: !note.pinned })}
                      >
                        {note.pinned ? <PinOff size={14} /> : <Pin size={14} />}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Edit note"
                        onClick={() => startEdit(note)}
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        title="Delete note"
                        onClick={() => void onDeleteNote(note.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  {note.content && (
                    <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.88rem' }}>{note.content}</div>
                  )}
                  <div className="row" style={{ justifyContent: 'space-between', width: '100%' }}>
                    <div className="row" style={{ gap: 6 }}>
                      {note.tags.map((t) => (
                        <span key={t} className="badge badge-neutral">
                          #{t}
                        </span>
                      ))}
                    </div>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      Updated {new Date(note.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Daily Diary Archive */}
      <div className="card stack">
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 className="card-title">
            <BookOpen size={18} /> Daily Diary Archive ({diaryArchive.length})
          </h2>
        </div>

        {diaryArchive.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Your daily reflections from the Today view will appear here chronologically.
          </p>
        ) : (
          <div className="grid-2">
            {diaryArchive.map((entry) => (
              <div key={entry.date} className="activity-item" style={{ flexDirection: 'column', gap: 6 }}>
                <div className="row" style={{ justifyContent: 'space-between', width: '100%' }}>
                  <strong>{entry.date}</strong>
                  <div className="row" style={{ gap: 6 }}>
                    {entry.mood && <span className="badge badge-primary">{entry.mood}</span>}
                    {entry.stepCount > 0 && (
                      <span className="badge badge-neutral">
                        {entry.stepCount.toLocaleString()} steps
                      </span>
                    )}
                  </div>
                </div>
                {entry.diaryEntry && (
                  <p style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: '0.88rem' }}>
                    {entry.diaryEntry}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
