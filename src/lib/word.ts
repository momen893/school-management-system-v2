import type { FileChild } from 'docx';

type DocxModule = typeof import('docx');

interface CellSpec {
  text: string;
  colSpan: number;
  rowSpan: number;
  fill?: string;
  header: boolean;
  align: 'right' | 'center';
}

const normalize = (s: string) => s.replace(/\s+/g, ' ').trim();

const CELL_BORDER = { style: 'single' as const, size: 4, color: 'CBD5E1' };
const CELL_BORDERS = { top: CELL_BORDER, bottom: CELL_BORDER, left: CELL_BORDER, right: CELL_BORDER };
const TABLE_BORDERS = { ...CELL_BORDERS, insideHorizontal: CELL_BORDER, insideVertical: CELL_BORDER };

function cellText(el: Element): string {
  const nested = Array.from(el.querySelectorAll('.cell'));
  if (nested.length) return nested.map((n) => normalize(n.textContent || '')).filter(Boolean).join(' | ');
  return normalize(el.textContent || '');
}

function cellFill(el: Element, header: boolean): string | undefined {
  if (header) return '0F766E';
  if (el.classList.contains('brk')) return 'ECFDF5';
  if (el.classList.contains('all-day')) return 'E2E8F0';
  if (el.classList.contains('all-period')) return 'F1F5F9';
  if (el.classList.contains('all-filled')) return 'F0FDFA';
  return undefined;
}

function parseTable(table: Element): CellSpec[][] {
  const rows = Array.from(table.querySelectorAll('tr'));
  return rows.map((tr) =>
    Array.from(tr.children)
      .filter((c): c is HTMLElement => c.tagName === 'TH' || c.tagName === 'TD')
      .map((c) => {
        const header = c.tagName === 'TH' || !!c.closest('thead');
        const centered =
          header ||
          c.classList.contains('per') ||
          c.classList.contains('all-period') ||
          c.classList.contains('all-day') ||
          c.classList.contains('empty') ||
          c.classList.contains('time');
        return {
          text: cellText(c),
          colSpan: Math.max(1, parseInt(c.getAttribute('colspan') || '1', 10) || 1),
          rowSpan: Math.max(1, parseInt(c.getAttribute('rowspan') || '1', 10) || 1),
          fill: cellFill(c, header),
          header,
          align: centered ? 'center' : 'right',
        } as CellSpec;
      }),
  );
}

function buildTable(rowsSpec: CellSpec[][], d: DocxModule, isAll: boolean) {
  const { AlignmentType, BorderStyle, Paragraph, Table, TableCell, TableRow, TextRun, VerticalAlign, VerticalMergeType, WidthType } = d;
  const colCount = rowsSpec.reduce((m, r) => Math.max(m, r.reduce((s, c) => s + c.colSpan, 0)), 0);
  if (!colCount) return null;
  const border = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
  const borders = { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border };
  const occupied = new Set<string>();
  const fontSize = isAll ? 12 : 17;

  const docxRows = rowsSpec.map((row, r) => {
    const cells: InstanceType<typeof TableCell>[] = [];
    let idx = 0;
    for (let c = 0; c < colCount; c++) {
      if (occupied.has(r + ',' + c)) {
        cells.push(new TableCell({
          children: [new Paragraph({ bidirectional: true, children: [] })],
          verticalMerge: VerticalMergeType.CONTINUE,
          borders,
          margins: { top: 40, bottom: 40, left: 60, right: 60 },
        }));
        continue;
      }
      const spec = row[idx];
      idx++;
      if (!spec) {
        cells.push(new TableCell({ children: [new Paragraph({ bidirectional: true, children: [] })], borders }));
        continue;
      }
      for (let rr = r; rr < r + spec.rowSpan; rr++) {
        for (let cc = c; cc < c + spec.colSpan; cc++) occupied.add(rr + ',' + cc);
      }
      cells.push(new TableCell({
        children: [new Paragraph({
          bidirectional: true,
          alignment: spec.align === 'center' ? AlignmentType.CENTER : AlignmentType.RIGHT,
          spacing: { before: 20, after: 20 },
          children: [new TextRun({
            text: spec.text || '—',
            bold: spec.header,
            boldComplexScript: spec.header,
            color: spec.header ? 'FFFFFF' : '0F172A',
            rightToLeft: true,
            font: 'Arial',
            size: fontSize,
          })],
        })],
        columnSpan: spec.colSpan > 1 ? spec.colSpan : undefined,
        verticalMerge: spec.rowSpan > 1 ? VerticalMergeType.RESTART : undefined,
        shading: spec.fill ? { fill: spec.fill } : undefined,
        verticalAlign: VerticalAlign.CENTER,
        borders,
        margins: { top: 45, bottom: 45, left: 65, right: 65 },
      }));
    }
    return new TableRow({ children: cells });
  });

  return new Table({ rows: docxRows, width: { size: 100, type: WidthType.PERCENTAGE }, visuallyRightToLeft: true, borders });
}

function makeTextRun(d: DocxModule, text: string, opts?: { bold?: boolean; size?: number; color?: string }) {
  return new d.TextRun({
    text,
    bold: opts?.bold ?? false,
    boldComplexScript: opts?.bold ?? false,
    rightToLeft: true,
    font: 'Arial',
    size: opts?.size ?? 17,
    color: opts?.color ?? '0F172A',
  });
}

export async function downloadWord(html: string, filename: string) {
  const d = await import('docx');
  const { AlignmentType, Document, PageBreak, Packer, Paragraph, Table, TableCell, TableRow, WidthType } = d;
  const dom = new DOMParser().parseFromString(html, 'text/html');
  const sheets = Array.from(dom.querySelectorAll<HTMLElement>('.sheet'));
  const isAll = !!sheets[0]?.classList.contains('all-sheet');
  const children: FileChild[] = [];

  sheets.forEach((sheet, index) => {
    if (index > 0) children.push(new Paragraph({ children: [new PageBreak()] }));

    const school = normalize(sheet.querySelector('.school')?.textContent || '');
    const title = normalize(sheet.querySelector('.title')?.textContent || '');
    const date = normalize(sheet.querySelector('.date')?.textContent || '');
    const academic = Array.from(sheet.querySelectorAll('.hdr-side .muted')).map((x) => normalize(x.textContent || '')).filter(Boolean).join('  •  ');

    if (school) children.push(new Paragraph({ bidirectional: true, alignment: AlignmentType.CENTER, spacing: { after: 40 }, children: [makeTextRun(d, school, { bold: true, size: 28, color: '0F766E' })] }));
    children.push(new Paragraph({ bidirectional: true, alignment: AlignmentType.CENTER, spacing: { after: 40 }, children: [makeTextRun(d, title, { bold: true, size: 30 })] }));
    if (academic || date) children.push(new Paragraph({ bidirectional: true, alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [makeTextRun(d, [academic, date].filter(Boolean).join('  |  '), { size: 16, color: '475569' })] }));

    const chips = Array.from(sheet.querySelectorAll<HTMLElement>('.chips .chip'));
    if (chips.length) {
      const chipCells = chips.map((chip) => new TableCell({
        children: [
          new Paragraph({ bidirectional: true, alignment: AlignmentType.CENTER, children: [makeTextRun(d, normalize(chip.querySelector('span')?.textContent || ''), { size: 15, color: '64748B' })] }),
          new Paragraph({ bidirectional: true, alignment: AlignmentType.CENTER, children: [makeTextRun(d, normalize(chip.querySelector('b')?.textContent || ''), { bold: true, size: 19 })] }),
        ],
        shading: { fill: 'F8FAFC' },
        margins: { top: 60, bottom: 60, left: 60, right: 60 },
        borders: CELL_BORDERS,
      }));
      children.push(new Table({ rows: [new TableRow({ children: chipCells })], width: { size: 100, type: WidthType.PERCENTAGE }, visuallyRightToLeft: true }));
    }

    Array.from(sheet.children).forEach((el) => {
      if (el.classList.contains('hdr') || el.classList.contains('chips') || el.classList.contains('ftr')) return;
      if (el.tagName === 'TABLE') {
        const table = buildTable(parseTable(el), d, isAll);
        if (table) {
          children.push(new Paragraph({ bidirectional: true, spacing: { before: 80, after: 80 }, children: [] }));
          children.push(table);
        }
        return;
      }
      const text = normalize(el.textContent || '');
      if (!text) return;
      const isSec = el.classList.contains('sec-t');
      children.push(new Paragraph({
        bidirectional: true,
        alignment: el.classList.contains('all-summary') || el.classList.contains('none') ? AlignmentType.CENTER : AlignmentType.RIGHT,
        spacing: { before: isSec ? 120 : 60, after: 60 },
        children: [makeTextRun(d, text, { bold: isSec || el.classList.contains('all-summary'), size: isSec ? 22 : 18, color: isSec ? '0F766E' : '334155' })],
      }));
    });

    const signers = Array.from(sheet.querySelectorAll('.signs .sign')).map((s) => normalize(s.textContent || ''));
    if (signers.length) children.push(new Paragraph({ bidirectional: true, alignment: AlignmentType.CENTER, spacing: { before: 160 }, children: [makeTextRun(d, signers.join('        '), { size: 17, color: '334155' })] }));
    const foot = normalize(sheet.querySelector('.footline')?.textContent || '');
    if (foot) children.push(new Paragraph({ bidirectional: true, alignment: AlignmentType.CENTER, spacing: { before: 60 }, children: [makeTextRun(d, foot, { size: 14, color: '64748B' })] }));
  });

  const doc = new Document({
    creator: 'School Management System',
    title: filename.replace(/\.(pdf|docx)$/i, ''),
    sections: [{
      properties: {
        page: isAll
          ? { size: { width: 16838, height: 11906, orientation: 'landscape' }, margin: { top: 450, right: 450, bottom: 450, left: 450 } }
          : { size: { width: 11906, height: 16838, orientation: 'portrait' }, margin: { top: 720, right: 720, bottom: 720, left: 720 } },
      },
      children,
    }],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.replace(/\.(pdf|docx)$/i, '') + '.docx';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
