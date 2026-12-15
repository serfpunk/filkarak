/** Serialize every field consistently and guard common spreadsheet formula prefixes. */
export function csvCell(value: string): string {
  const unsafePrefix = /^[\u0000-\u0020]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value);
  const safe = unsafePrefix ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function encodeCsv(rows: string[][]): string {
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n');
}
