import { Container, Text } from '@radix-ui/themes';
import {
  isRouteErrorResponse,
  Link,
  useParams,
  useRouteError,
} from 'react-router';
import { ArticleTitle } from '~/components/ArticleTitle';
import { proseLinkClass } from '~/utils/styles';

/** A Wrapped that is missing or not out yet; anything else bubbles to the root boundary. */
export function WrappedNotFound() {
  const error = useRouteError();
  const { year, id } = useParams();
  if (!isRouteErrorResponse(error) || error.status !== 404) {
    throw error;
  }
  const elsewhere = id
    ? { to: `/wrapped/${year}`, name: "the clan's year" }
    : year && { to: '/wrapped', name: 'the newest year' };
  return (
    <Container size="4" mt="3" pb="6">
      <ArticleTitle title="No Wrapped here" tagline="Sanguine Wrapped" />
      <Text as="p" size="3" className="mt-4 text-gray-400">
        There is no Sanguine Wrapped at this address. Nothing interesting
        happens.
        {elsewhere && (
          <>
            {' '}
            Try{' '}
            <Link to={elsewhere.to} className={proseLinkClass}>
              {elsewhere.name}
            </Link>{' '}
            instead.
          </>
        )}
      </Text>
    </Container>
  );
}
