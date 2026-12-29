/**
 * The records of a CSV file (RFC 4180): quoted fields can contain
 * commas, line breaks, and doubled quotes. A blank line is a record
 * with one empty cell, so that row numbers match a spreadsheet.
 */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let record: string[] = [];
  let cell = '';
  let quotedFrom: number | null = null;

  const endCell = () => {
    record.push(cell);
    cell = '';
  };
  const endRecord = () => {
    endCell();
    records.push(record);
    record = [];
  };

  for (let i = 0; i < source.length; i++) {
    const char = source.charAt(i);

    if (quotedFrom !== null) {
      if (char !== '"') {
        cell += char;
      } else if (source[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        quotedFrom = null;
      }
    } else if (char === '"' && cell === '') {
      quotedFrom = records.length + 1;
    } else if (char === ',') {
      endCell();
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      endRecord();
    } else {
      cell += char;
    }
  }

  if (quotedFrom !== null) {
    throw new Error(`Row ${quotedFrom} has a quote that does not close.`);
  }

  if (cell !== '' || record.length > 0) endRecord();

  return records;
}

export function toCsv(records: string[][]) {
  return records.map((record) => `${record.map(toCell).join(',')}\r\n`).join('');
}

/**
 * A spreadsheet runs a cell that starts with one of these characters as
 * a formula. The apostrophe makes it text.
 */
function toCell(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;

  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
