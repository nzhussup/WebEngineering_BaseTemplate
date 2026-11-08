import type { ReactElement } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { Bear } from '../../types.ts';
import { SafeImage } from '../shared/SafeImage.tsx';
import { Highlight } from '../search/Highlight.tsx';
import { getBearId } from './bearRoutes.ts';

export function BearCard({
  bear,
  query,
  linkToDetail = true,
}: {
  readonly bear: Bear;
  readonly query: string;
  readonly linkToDetail?: boolean;
}): ReactElement {
  const location = useLocation();
  const title = <Highlight text={bear.name} query={query} />;
  return (
    <div className="bear">
      <SafeImage
        src={bear.imageUrl}
        description={'Image of ' + bear.name}
        width={200}
      />
      <p>
        <b>
          {linkToDetail ? (
            <Link
              to={{
                pathname: '/bears/' + getBearId(bear),
                search: location.search,
              }}
            >
              {title}
            </Link>
          ) : (
            title
          )}
        </b>{' '}
        (<Highlight text={bear.binomial} query={query} />)
      </p>
      <p>
        <Highlight text={'Range: ' + bear.range} query={query} />
      </p>
    </div>
  );
}
export function BearList({
  bears,
  query,
}: {
  readonly bears: readonly Bear[];
  readonly query: string;
}): ReactElement {
  return (
    <div className="bear-list">
      {bears.map((bear) => (
        <BearCard key={bear.id} bear={bear} query={query} />
      ))}
    </div>
  );
}
