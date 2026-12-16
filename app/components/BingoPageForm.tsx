import { Form } from 'react-router';
import { Flex, Text } from '@radix-ui/themes';
import { Button } from '~/components/button';
import { Input } from '~/components/input';
import { Label } from '~/components/label';
import {
  ActionErrors,
  fieldClass,
  usePendingIntent,
} from '~/components/EventAdminForms';
import type { IBingoLink } from '~/services/bingo-service.server';
import {
  MAX_BINGO_LINK_LABEL_LENGTH,
  MAX_BINGO_LINKS,
  MAX_BINGO_RULES_LENGTH,
} from '~/utils/event-admin-forms';

interface IBingoPageFormProps {
  rules: string | null;
  links: IBingoLink[];
  womCompetitionId: number | null;
  errors?: string[] | null;
}

/**
 * What a bingo says about itself: its rules, the links shown with them and the
 * Wise Old Man competition behind its stats. The whole form is saved each time,
 * so emptying a field clears it. Posts intent `updatepage`.
 */
export function BingoPageForm({
  rules,
  links,
  womCompetitionId,
  errors,
}: IBingoPageFormProps) {
  const pendingIntent = usePendingIntent();
  // Room for two more than there are; saving brings the next ones
  const linkRows = Math.min(MAX_BINGO_LINKS, links.length + 2);
  return (
    <>
      <Form
        method="post"
        // A save re-seeds the fields from what was stored
        key={JSON.stringify([rules, links, womCompetitionId])}
        className="mt-3 flex max-w-3xl flex-col gap-4"
      >
        <input type="hidden" name="intent" value="updatepage" />
        <div className={fieldClass}>
          <Label className="text-lg" htmlFor="pageRules">
            Rules
          </Label>
          <textarea
            id="pageRules"
            name="rules"
            rows={8}
            maxLength={MAX_BINGO_RULES_LENGTH}
            defaultValue={rules ?? ''}
            className="border-input bg-background focus-visible:ring-ring w-full rounded-md border px-3 py-2 text-lg focus-visible:outline-none focus-visible:ring-2"
          />
          <Text size="2" className="text-gray-500">
            Shown on the bingo&apos;s page and under its Discord instructions.
            Post the instructions again after changing them.
          </Text>
        </div>
        <div className={fieldClass}>
          <Label className="text-lg" htmlFor="pageLink0">
            Links
          </Label>
          {Array.from({ length: linkRows }, (_, row) => (
            <Flex key={row} gap="2" wrap="wrap">
              <Input
                id={`pageLink${row}`}
                name="linkLabel"
                aria-label={`Link ${row + 1} name`}
                placeholder="Name"
                maxLength={MAX_BINGO_LINK_LABEL_LENGTH}
                defaultValue={links[row]?.label ?? ''}
                className="text-lg sm:w-56"
              />
              <Input
                name="linkUrl"
                aria-label={`Link ${row + 1} address`}
                placeholder="https://"
                maxLength={512}
                defaultValue={links[row]?.url ?? ''}
                className="min-w-0 flex-1 text-lg"
              />
            </Flex>
          ))}
        </div>
        <div className={fieldClass}>
          <Label className="text-lg" htmlFor="pageCompetition">
            Wise Old Man competition
          </Label>
          <Input
            id="pageCompetition"
            name="competition"
            placeholder="Competition id or link"
            defaultValue={womCompetitionId ?? ''}
            className="text-lg sm:w-80"
          />
          <Text size="2" className="text-gray-500">
            Adds what everyone gained in it to the stats page.
          </Text>
        </div>
        <Button
          type="submit"
          className="self-start"
          disabled={pendingIntent !== null}
          loading={pendingIntent === 'updatepage'}
        >
          Save rules and links
        </Button>
      </Form>
      {errors && <ActionErrors errors={errors} />}
    </>
  );
}
