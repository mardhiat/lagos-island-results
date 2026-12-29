import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const template = readFileSync(new URL('../assets/templates/Polling_Results.xlsx', import.meta.url));
export const excelType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function fill(sheet, values) {
  const xml = strFromU8(sheet).replace(/<x:c r="([B-K]\d+)" s="(\d+)"(?: t="\w+")?(?:\/>|>(<x:f>.*?<\/x:f>)(?:<x:v>.*?<\/x:v>)?<\/x:c>)/g,
    (cell, address, style, formula) => {
      if (!values.has(address)) return cell;
      const value = values.get(address);
      values.delete(address);
      return '<x:c r="' + address + '" s="' + style + '" t="n">' + (formula ?? '') +
        '<x:v>' + value + '</x:v></x:c>';
    });
  if (values.size) throw new Error('Missing Excel template cells.');
  return strToU8(xml);
}

export function makeExcel(wards, reports) {
  const files = unzipSync(template);
  const summary = new Map();
  const grand = Array(10).fill(0);
  const put = (cells, row, scores) => {
    scores.forEach((score, index) => cells.set('BCDEFGHIJK'[index] + row, score));
  };
  wards.forEach((ward, index) => {
    const cells = new Map();
    const total = Array(10).fill(0);
    for (const report of reports) {
      if (report.ward !== ward) continue;
      const values = [...report.scores, report.scores.reduce((sum, n) => sum + n, 0)];
      put(cells, Number(report.unit) + 1, values);
      values.forEach((score, i) => { total[i] += score; });
    }
    put(cells, 38, total);
    put(summary, index + 2, total);
    total.forEach((score, i) => { grand[i] += score; });
    const path = 'xl/worksheets/sheet' + (index + 1) + '.xml';
    files[path] = fill(files[path], cells);
  });
  const final = 'xl/worksheets/sheet11.xml';
  put(summary, 12, grand);
  files[final] = fill(files[final], summary);
  return zipSync(files, { level: 6 });
}

// Read the cached values from the fixed template, including Excel's formula totals.
export function readSheets(bytes, wards) {
  const files = unzipSync(new Uint8Array(bytes));
  return [...wards, 'Final Results'].map((name, index) => {
    const xml = strFromU8(files['xl/worksheets/sheet' + (index + 1) + '.xml']);
    const rows = [];
    for (const [, row, content] of xml.matchAll(/<x:row r="(\d+)"[^>]*>(.*?)<\/x:row>/g)) {
      const cells = Array(11).fill('');
      for (const [, column, cell] of content.matchAll(/<x:c r="([A-K])\d+"[^>]*?(?:\/>|>(.*?)<\/x:c>)/g)) {
        const value = cell?.match(/<x:v>(.*?)<\/x:v>/)?.[1];
        if (value === undefined) continue;
        const position = column.charCodeAt(0) - 65;
        cells[position] = row === '1' || column === 'A' ? value : Number(value);
      }
      if (index < wards.length && row !== '1' && row !== '38') {
        cells[0] = String(cells[0]).padStart(3, '0');
      }
      rows.push(cells);
    }
    if (rows.length !== (index < wards.length ? 38 : 12)) throw new Error('Incomplete worksheet.');
    return { name, rows };
  });
}
