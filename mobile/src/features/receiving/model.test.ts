import {
  addPiece,
  costNote,
  costToSave,
  deliveryInput,
  deliveryTotals,
  EMPTY_DELIVERY,
  setRow,
  switchCurrency,
} from './model';

const RATE = 7_000;
const ring = { id: 1, cost: 320_000, costUsd: null };
const chain = { id: 2, cost: 280_000, costUsd: 4_000 };
const pieces = new Map<number, { cost: number; costUsd: number | null }>([
  [1, ring],
  [2, chain],
]);

it('adds a piece with its cost, then one more each scan', () => {
  let f = addPiece(EMPTY_DELIVERY, ring, RATE);
  f = addPiece(addPiece(f, chain, RATE), ring, RATE);
  expect(f.rows).toEqual([
    { productId: 2, quantity: 1, cost: '280' },
    { productId: 1, quantity: 2, cost: '320' },
  ]);
  expect(deliveryTotals(f, pieces, RATE)).toEqual({ count: 3, total: 920_000 });
});

it('says what a changed cost was, and keeps an empty one', () => {
  const f = addPiece(EMPTY_DELIVERY, ring, RATE);
  expect(costNote(f.rows[0], ring, 'LYD', RATE)).toBe('مثل السابق');
  const [dearer] = setRow(f, 1, { cost: '340' }).rows;
  expect(costNote(dearer, ring, 'LYD', RATE)).toBe('كانت 320');
  expect(costToSave(dearer, ring, 'LYD', RATE)).toBe(340_000);
  const [empty] = setRow(f, 1, { cost: '' }).rows;
  expect(costToSave(empty, ring, 'LYD', RATE)).toBeNull();
  expect(costNote(empty, ring, 'LYD', RATE)).toBe('مثل السابق');
  expect(costNote({ ...empty, cost: '5' }, { cost: 0, costUsd: null }, 'LYD', RATE)).toBe(
    'تكلفة جديدة',
  );
});

it('moves to dollars and back without changing a cost nobody typed', () => {
  let f = addPiece(addPiece(EMPTY_DELIVERY, ring, RATE), chain, RATE);
  f = switchCurrency(f, 'USD', pieces, RATE);
  expect(f.rows.map((r) => r.cost)).toEqual(['40', '45.71']);
  // 320 dinars shown as 45.71 $ is still 320 dinars; the chain's 40 $ is a dollar cost.
  expect(deliveryInput(f, pieces, RATE).lines.map((l) => l.cost)).toEqual([4_000, null]);
  expect(costNote({ ...f.rows[1], cost: '50' }, ring, 'USD', RATE)).toBe('= 350 د.ل • كانت 320');
  expect(switchCurrency(f, 'LYD', pieces, RATE).rows.map((r) => r.cost)).toEqual(['280', '320']);
  const typed = setRow(f, 1, { cost: '50' });
  expect(switchCurrency(typed, 'LYD', pieces, RATE).rows[1].cost).toBe('350');
});

it('saves only the pieces that came', () => {
  let f = addPiece(addPiece(EMPTY_DELIVERY, ring, RATE), chain, RATE);
  f = setRow(f, 1, { quantity: 0 });
  expect(deliveryInput(f, pieces, RATE).lines).toEqual([
    { productId: 2, quantity: 1, cost: 280_000 },
  ]);
});
