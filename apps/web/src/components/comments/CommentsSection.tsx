import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import {
  createComment,
  deleteComment,
  fetchComments,
  type Comment,
} from '../../api/comments.ts';
import { Highlight } from '../search/Highlight.tsx';
import { apiUrl } from '../../api/config.ts';
import type { Account } from '../LoginPanel.tsx';

interface Props {
  readonly account: Account | null;
  readonly bearId: string;
  readonly query: string;
}

function CommentList({
  comments,
  query,
  onDelete,
  account,
}: {
  readonly comments: readonly Comment[];
  readonly query: string;
  readonly onDelete: (id: string) => Promise<void>;
  readonly account: Account | null;
}): ReactElement {
  return (
    <ul className="comment-container">
      {comments.map((comment) => (
        <li key={comment.id}>
          <p>
            <Highlight text={comment.author} query={query} />
          </p>
          <p>
            <Highlight text={comment.text} query={query} />
          </p>
          {account !== null &&
            (account.role === 'moderator' ||
              account.id === comment.authorId) && (
              <button
                type="button"
                onClick={() => {
                  void onDelete(comment.id);
                }}
              >
                Delete
              </button>
            )}
        </li>
      ))}
    </ul>
  );
}

function CommentForm({
  onAdd,
}: {
  readonly onAdd: (author: string, text: string) => Promise<boolean>;
}): ReactElement {
  const [author, setAuthor] = useState('');
  const [text, setText] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const authorMissing = author.trim() === '';
  const textMissing = text.trim() === '';
  const showError = attempted && (authorMissing || textMissing);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setAttempted(true);
    if (authorMissing || textMissing) return;
    setSubmitting(true);
    const added = await onAdd(author.trim(), text.trim());
    setSubmitting(false);
    if (!added) return;
    setAuthor('');
    setText('');
    setAttempted(false);
  }

  return (
    <form
      className="comment-form"
      onSubmit={(event) => {
        void submit(event);
      }}
      noValidate
    >
      <div className="flex-pair">
        <label htmlFor="name">Your name:</label>
        <input
          name="name"
          id="name"
          placeholder="Enter your name"
          required
          maxLength={80}
          value={author}
          onChange={(event) => {
            setAuthor(event.currentTarget.value);
          }}
          aria-invalid={attempted && authorMissing}
          aria-describedby={showError ? 'comment-error' : undefined}
        />
      </div>
      <div className="flex-pair">
        <label htmlFor="comment">Your comment:</label>
        <input
          name="comment"
          id="comment"
          placeholder="Enter your comment"
          value={text}
          maxLength={1000}
          onChange={(event) => {
            setText(event.currentTarget.value);
          }}
          aria-invalid={attempted && textMissing}
          aria-describedby={showError ? 'comment-error' : undefined}
          required
        />
      </div>
      {showError && (
        <p id="comment-error" role="alert">
          Enter your name and a comment.
        </p>
      )}
      <div>
        <input
          type="submit"
          value={submitting ? 'Submitting...' : 'Submit comment'}
          disabled={submitting}
        />
      </div>
    </form>
  );
}

export function CommentsSection({
  bearId,
  query,
  account,
}: Props): ReactElement {
  const [visible, setVisible] = useState(false);
  const [comments, setComments] = useState<readonly Comment[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const activeLoad = useRef<AbortController | null>(null);

  useEffect(() => {
    const stream = new EventSource(
      apiUrl('/api/bears/' + encodeURIComponent(bearId) + '/comments/stream'),
      { withCredentials: true }
    );
    function sync(): void {
      activeLoad.current?.abort();
      setReload((previous) => previous + 1);
    }
    stream.addEventListener('comments.reset', sync);
    stream.addEventListener('comment.created', sync);
    stream.addEventListener('comment.deleted', sync);
    return () => {
      stream.close();
    };
  }, [bearId]);

  useEffect(() => {
    const controller = new AbortController();
    activeLoad.current = controller;
    setLoading(true);
    setLoadingMore(false);
    setError('');
    fetchComments(bearId, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        setComments(page.comments);
        setNextCursor(page.nextCursor);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          reason instanceof Error ? reason.message : 'Could not load comments.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [bearId, reload]);

  async function add(author: string, text: string): Promise<boolean> {
    try {
      const comment = await createComment(bearId, author, text);
      setComments((previous) =>
        previous.some((item) => item.id === comment.id)
          ? previous
          : [comment, ...previous]
      );
      setError('');
      return true;
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Could not add the comment.'
      );
      return false;
    }
  }

  async function loadMore(): Promise<void> {
    const controller = activeLoad.current;
    if (nextCursor === null || loading || loadingMore || controller === null)
      return;
    setLoadingMore(true);
    try {
      const page = await fetchComments(
        bearId,
        controller.signal,
        20,
        nextCursor
      );
      if (controller.signal.aborted) return;
      setComments((previous) => [
        ...previous,
        ...page.comments.filter(
          (item) => !previous.some((existing) => existing.id === item.id)
        ),
      ]);
      setNextCursor(page.nextCursor);
      setError('');
    } catch (reason) {
      if (controller.signal.aborted) return;
      setError(
        reason instanceof Error
          ? reason.message
          : 'Could not load more comments.'
      );
    } finally {
      if (!controller.signal.aborted) setLoadingMore(false);
    }
  }

  async function remove(id: string): Promise<void> {
    try {
      await deleteComment(id);
      setComments((previous) =>
        previous.filter((comment) => comment.id !== id)
      );
      setError('');
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Could not delete the comment.'
      );
    }
  }

  return (
    <section className="comments">
      <button
        type="button"
        className="show-hide"
        aria-expanded={visible}
        aria-controls="comment-wrapper"
        onClick={() => {
          setVisible((previous) => !previous);
        }}
      >
        {visible ? 'Hide comments' : 'Show comments'}
      </button>
      <div className="comment-wrapper" id="comment-wrapper" hidden={!visible}>
        <h2>
          <Highlight text="Add comment" query={query} />
        </h2>
        {account === null ? (
          <p>Log in to add a comment.</p>
        ) : (
          <CommentForm onAdd={add} />
        )}
        <h2>
          <Highlight text="Comments" query={query} />
        </h2>
        {loading && <p role="status">Loading comments...</p>}
        {error !== '' && (
          <p role="alert">
            {error}{' '}
            <button
              type="button"
              onClick={() => {
                setReload((previous) => previous + 1);
              }}
            >
              Try again
            </button>
          </p>
        )}
        {!loading && error === '' && comments.length === 0 && (
          <p>No comments yet.</p>
        )}
        <CommentList
          comments={comments}
          query={query}
          onDelete={remove}
          account={account}
        />
        {nextCursor !== null && error === '' && (
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => {
              void loadMore();
            }}
          >
            {loadingMore ? 'Loading...' : 'Load more comments'}
          </button>
        )}
      </div>
    </section>
  );
}
