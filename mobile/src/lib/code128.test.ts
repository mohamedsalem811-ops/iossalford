import { canBarcode, code128Path, code128Values } from './code128';

it('makes the symbols of a code with its check symbol', () => {
  // The textbook example: "PJJ123C" in set B has check value 54 with start A; with start B, 55.
  expect(code128Values('PJJ123C')).toEqual([104, 48, 42, 42, 17, 18, 19, 35, 55, 106]);
});

it('draws every symbol 11 modules wide, 13 for the stop, with white sides', () => {
  const { path, width } = code128Path('RNG-0007');
  expect(width).toBe(10 + 11 * 10 + 13 + 10);
  expect(path.startsWith('M10 0h2v1h-2z')).toBe(true);
  // Three bars a symbol, four in the stop.
  expect(path.match(/M/g)).toHaveLength(3 * 10 + 4);
});

it('says when a code has letters bars can’t hold', () => {
  expect(canBarcode('RNG-0007')).toBe(true);
  expect(canBarcode('خاتم-1')).toBe(false);
  expect(canBarcode('')).toBe(false);
});
