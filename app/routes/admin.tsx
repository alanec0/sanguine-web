import {
  LoaderFunctionArgs,
  ShouldRevalidateFunction,
  Form,
  Link,
  Outlet,
  useLoaderData,
  useParams,
} from 'react-router';

import { Box, Container, Flex, Text } from '@radix-ui/themes';
import { Button } from '~/components/button';
import { requireBingoAdmin } from '~/services/auth.server';
import { bingoPath } from '~/utils/bingo-ref';
import { ADMIN_MAX_WIDTH, isTabChange } from '~/utils/event-admin-forms';

// A screen's tabs change only the address, and every screen guards itself
export const shouldRevalidate: ShouldRevalidateFunction = args =>
  !isTabChange(args) && args.defaultShouldRevalidate;

// Layout gate for every /admin screen: staff, and on one bingo's screen (the
// only route with a slug) whoever requireBingoAdmin lets manage that bingo.
// Everyone else goes to /login. Child routes re-check in their own loaders and
// actions: layout loaders don't guard child actions.
export async function loader({ request, params }: LoaderFunctionArgs) {
  const user = await requireBingoAdmin(request, params.slug);
  return { user };
}

export default function AdminLayout() {
  const { user } = useLoaderData<typeof loader>();
  const { slug } = useParams();

  return (
    <Container size="4" maxWidth={ADMIN_MAX_WIDTH} mt="3" pb="6" px="4">
      <Flex
        align="center"
        justify="between"
        gap="3"
        className="mb-6 border-b-2 border-b-sanguine-red pb-2"
      >
        {user.isStaff ? (
          <Link to="/admin">
            <Text size="4" className="text-osrs-orange hover:text-white">
              Events admin
            </Text>
          </Link>
        ) : (
          <Text size="4" className="text-osrs-orange">
            Bingo admin
          </Text>
        )}
        <Flex align="center" gap="3">
          {user.avatarUrl && (
            <img
              src={user.avatarUrl}
              alt=""
              width={24}
              height={24}
              className="rounded-sm"
            />
          )}
          <Text size="4" className="text-sanguine-bright">
            {user.username}
          </Text>
          {user.isStaff ? (
            <Form method="post" action="/logout">
              <Button type="submit">Log out</Button>
            </Form>
          ) : (
            <Form method="post" action="/participant/signout">
              <input type="hidden" name="returnTo" value={bingoPath(slug)} />
              <Button type="submit">Log out</Button>
            </Form>
          )}
        </Flex>
      </Flex>
      <Box>
        <Outlet />
      </Box>
    </Container>
  );
}
