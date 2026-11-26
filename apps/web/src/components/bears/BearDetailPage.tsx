import type { ReactElement } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { CommentsSection } from '../comments/CommentsSection.tsx';
import type { Account } from '../LoginPanel.tsx';
import { Highlight } from '../search/Highlight.tsx';
import { BearCard } from './BearCard.tsx';
import { useBear } from './useBears.ts';

export function BearDetailPage({
  query,
  account,
}: {
  readonly query: string;
  readonly account: Account | null;
}): ReactElement {
  const { bearId } = useParams();
  const location = useLocation();
  const { state, reload } = useBear(bearId);

  const message =
    state.status === 'loading'
      ? 'Loading bear details...'
      : state.status === 'error'
        ? state.message
        : '';

  if (state.status === 'success') {
    return (
      <article>
        <p>
          <Link to={{ pathname: '/bears', search: location.search }}>
            Back to bear list
          </Link>
        </p>
        <section className="bear-detail">
          <h2>
            <Highlight text={state.bear.name} query={query} />
          </h2>
          <BearCard bear={state.bear} query={query} linkToDetail={false} />
          <CommentsSection
            bearId={state.bear.id}
            query={query}
            account={account}
          />
        </section>
      </article>
    );
  }

  return (
    <article aria-busy={state.status === 'loading'}>
      <p>
        <Link to={{ pathname: '/bears', search: location.search }}>
          Back to bear list
        </Link>
      </p>
      <h2>
        <Highlight text="Bear details" query={query} />
      </h2>
      <p className="bear-status" role="status" aria-live="polite">
        {message}
      </p>
      <button type="button" onClick={reload}>
        {state.status === 'error' ? 'Retry loading bear' : 'Reload bear'}
      </button>
    </article>
  );
}
