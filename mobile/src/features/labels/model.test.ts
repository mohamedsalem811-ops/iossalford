import { labelsHtml, labelsParam, labelTotal, parseLabels, sheetsOf } from './model';

const pieces = new Map([
  [1, { id: 1, name: 'خاتم <زركون>', sku: 'RNG-0007', price: 350_000 }],
  [2, { id: 2, name: 'سلسلة', sku: 'كود-1', price: 500_000 }],
]);
const count = (html: string, cls: string) => html.split(`class="${cls}"`).length - 1;

it('carries the pieces in the address', () => {
  const counts = [
    { id: 1, count: 6 },
    { id: 2, count: 2 },
  ];
  expect(labelsParam(counts)).toBe('1-6.2-2');
  expect(parseLabels('1-6.2-2')).toEqual(counts);
  expect(parseLabels('x.1-.2-3')).toEqual([{ id: 2, count: 3 }]);
  expect(parseLabels(undefined)).toEqual([]);
  expect(labelTotal(counts)).toBe(8);
  expect([1, 24, 25].map(sheetsOf)).toEqual([1, 1, 2]);
});

it('prints one label a piece: 24 on a sheet, or one a page on a label printer', () => {
  const counts = [
    { id: 1, count: 25 },
    { id: 2, count: 1 },
  ];
  const a4 = labelsHtml(pieces, counts, { paper: 'a4', price: true });
  expect([count(a4, 'page'), count(a4, 'l'), count(a4, 'p')]).toEqual([2, 26, 26]);
  expect(a4).toContain('خاتم &lt;زركون&gt;');
  expect(a4).toContain('350 د.ل');
  // A code bars can't hold is printed as text alone.
  expect(a4.match(/<svg/g)).toHaveLength(25);
  const roll = labelsHtml(pieces, counts, { paper: 'roll', price: false });
  expect([count(roll, 'page'), count(roll, 'p')]).toEqual([26, 0]);
  expect(
    count(labelsHtml(pieces, counts, { paper: 'a4', price: true, previewWidth: 500 }), 'l'),
  ).toBe(24);
});
