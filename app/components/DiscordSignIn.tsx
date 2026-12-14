import { Form } from 'react-router';
import { Button } from '~/components/button';

/**
 * Starts Discord sign-in. From a bingo page, `returnTo` brings the visitor back
 * to it signed in as a participant; without it this is the staff login.
 */
export function DiscordSignIn({ returnTo }: { returnTo?: string }) {
  return (
    <Form method="post" action="/auth/discord">
      {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
      <Button variant="primary" size="md" type="submit">
        Sign in with Discord
      </Button>
    </Form>
  );
}
