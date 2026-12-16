import { Box, Flex, Text } from '@radix-ui/themes';

interface ITooltipRow {
  label: string;
  value: string;
  /** The colour of the series the row reads, where there are several */
  color?: string;
}

interface ITooltipBoxProps {
  heading?: string;
  rows: ITooltipRow[];
}

/** Dark, square chart tooltip: value leads, label follows. */
export const TooltipBox = ({ heading, rows }: ITooltipBoxProps) => (
  <Box className="rounded-sm border border-gray-700 bg-[#1a1a1e] px-2 py-1 text-sm shadow-none">
    {heading && (
      <Text as="div" size="2" className="text-gray-400">
        {heading}
      </Text>
    )}
    {rows.map(row => (
      <Flex key={row.label} gap="2" align="baseline">
        {row.color && (
          <span
            className="h-0.5 w-3 shrink-0 self-center"
            style={{ backgroundColor: row.color }}
          />
        )}
        <span className="tabular-nums text-gray-100">{row.value}</span>
        <span className="text-gray-400">{row.label}</span>
      </Flex>
    ))}
  </Box>
);
