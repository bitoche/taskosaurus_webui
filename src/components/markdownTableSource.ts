export type TableSource = {
  lines: string[];
  rows: string[][];
  alignment: string[];
};

function splitRow(line: string) {
  const trimmed = line.trim();
  const cells: string[] = [];
  let cell = '';
  let backslashes = 0;
  let delimiter = false;
  for (const char of trimmed) {
    delimiter = char === '|' && backslashes % 2 === 0;
    if (delimiter) {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += char;
    }
    backslashes = char === '\\' ? backslashes + 1 : 0;
  }
  cells.push(cell.trim());
  if (trimmed.startsWith('|')) cells.shift();
  if (delimiter && cells.length > 1) cells.pop();
  return cells;
}

export function readTableSource(raw: string): TableSource {
  const lines = raw.split('\n');
  const [header, separator, ...body] = lines;
  return {
    lines,
    rows: [header, ...body].map(splitRow),
    alignment: splitRow(separator),
  };
}

export function encodeTableCell(value: string) {
  let encoded = '';
  let backslashes = 0;
  for (const char of value.replace(/\r\n?|\n/g, '<br>')) {
    if (char === '|' && backslashes % 2 === 0) encoded += '\\';
    encoded += char;
    backslashes = char === '\\' ? backslashes + 1 : 0;
  }
  return encoded;
}

export function decodeTableCell(value: string) {
  return value.replace(/<br[ \t]*\/?>/gi, '\n').replace(/\\\|/g, '|');
}

function formatRow(cells: string[]) {
  return '| ' + cells.join(' | ') + ' |';
}

function padRow(row: string[], width: number) {
  return [...row, ...Array.from({ length: Math.max(0, width - row.length) }, () => '')];
}

export function editTableCell(table: TableSource, row: number, column: number, value: string) {
  const cells = padRow(table.rows[row], table.alignment.length);
  cells[column] = encodeTableCell(value);
  const lines = [...table.lines];
  lines[row === 0 ? 0 : row + 1] = formatRow(cells);
  return lines.join('\n');
}

export function editTableRow(table: TableSource, row: number, add: boolean) {
  const lines = [...table.lines];
  if (add) lines.splice(row + 2, 0, formatRow(padRow([], table.alignment.length)));
  else if (row > 0) lines.splice(row + 1, 1);
  return lines.join('\n');
}

export function editTableColumn(table: TableSource, column: number, add: boolean) {
  if (!add && table.alignment.length <= 1) return table.lines.join('\n');
  const position = add ? column + 1 : column;
  const alignment = [...table.alignment];
  alignment.splice(position, add ? 0 : 1, ...(add ? ['---'] : []));
  const rows = table.rows.map(row => {
    const cells = padRow(row, table.alignment.length);
    cells.splice(position, add ? 0 : 1, ...(add ? [''] : []));
    return formatRow(cells);
  });
  rows.splice(1, 0, formatRow(alignment));
  return rows.join('\n');
}
