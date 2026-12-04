/** One CSV cell: quoted when needed, and never starting a spreadsheet formula. */
export const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/^(.*[",\n].*)$/s, (m) => `"${m.replace(/"/g, '""')}"`);
};
export const csvRow = (cells: unknown[]) => cells.map(csvCell).join(',');

export function csvResponse(lines: string[], filename: string) {
  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
