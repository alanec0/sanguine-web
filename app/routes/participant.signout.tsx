import { type ActionFunctionArgs, redirect } from 'react-router';
import { clearedParticipantCookie } from '~/services/participant.server';
import { bingoPath, bingoReturnPath } from '~/utils/bingo-ref';

export const loader = () => redirect(bingoPath());

/** Signs a bingo participant out and returns them to the bingo page they were on. */
export const action = async ({ request }: ActionFunctionArgs) =>
  redirect(
    bingoReturnPath((await request.formData()).get('returnTo')) ?? bingoPath(),
    { headers: { 'Set-Cookie': await clearedParticipantCookie() } },
  );
