import { BOM, csvCell } from '../../lib/csv'
import { downloadFile } from '../../lib/download'

/** Download rows (first row = headings) as a CSV that opens cleanly in Excel. */
export function csvDownload(name: string, rows: (string | number)[][]): void {
  const file = name.endsWith('.csv') ? name : name + '.csv'
  downloadFile(file, BOM + rows.map((r) => r.map(csvCell).join(',')).join('\r\n'), 'text/csv;charset=utf-8')
}
