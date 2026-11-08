interface ParsedBear {
  readonly name: string;
  readonly binomial: string;
  readonly fileName: string;
  readonly range: string;
}

function readField(row: string, field: string): string {
  const match = row.match(
    new RegExp('\\|\\s*' + field + '\\s*=([\\s\\S]*?)(?=\\|\\s*[\\w-]+\\s*=|$)')
  );
  return match?.[1]?.trim() ?? '';
}

function plainText(value: string): string {
  return value
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/<ref\b[^>]*\/>|<ref\b[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/'{2,3}/g, '')
    .trim();
}

export function parseBears(wikitext: string): ParsedBear[] {
  const bears: ParsedBear[] = [];
  const seen = new Set<string>();

  wikitext
    .split(/\{\{Species table\/row\s*/i)
    .slice(1)
    .forEach((row) => {
      const name = plainText(readField(row, 'name'));
      const binomial = plainText(readField(row, 'binomial'));
      const range = plainText(readField(row, 'range'));
      if (name === '' || binomial === '' || range === '') {
        throw new Error('A species row is missing required data.');
      }
      if (seen.has(binomial)) return;
      seen.add(binomial);
      bears.push({
        name,
        binomial,
        fileName: readField(row, 'image').replace(/^File:/i, ''),
        range,
      });
    });

  if (bears.length === 0) {
    throw new Error('No bear species rows were found.');
  }
  return bears;
}
