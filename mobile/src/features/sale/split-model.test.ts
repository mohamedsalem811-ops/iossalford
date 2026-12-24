import {
  leftOf,
  leftText,
  partsOf,
  pickWay,
  pressKey,
  startSplit,
  type SplitDraft,
} from './split-model';

const type = (d: SplitDraft, keys: string) => [...keys].reduce(pressKey, d);

it('gives a tapped way what is left, and typing replaces it', () => {
  let d = pickWay(startSplit(null), 'cash', 850_000);
  expect(partsOf(d)).toMatchObject({ cash: 850_000 });
  d = type(d, '500');
  expect(d.texts.cash).toBe('500');
  expect(leftOf(d, 850_000)).toBe(350_000);
  expect(leftText(350_000)).toBe('بقي 350 د.ل');
  d = pickWay(d, 'card', 850_000);
  expect(partsOf(d)).toEqual({ cash: 500_000, card: 350_000, transfer: 0, credit: 0 });
  expect(leftText(leftOf(d, 850_000))).toBeNull();
  // Everything is shared: another way tapped stays empty, and one with an amount keeps it.
  d = pickWay(d, 'credit', 850_000);
  expect(partsOf(d).credit).toBe(0);
  expect(pickWay(d, 'cash', 850_000).texts.cash).toBe('500');
});

it('types dinars with up to 3 decimals, and deletes', () => {
  let d = type(startSplit(null), '012.5');
  expect(d.selected).toBe('cash');
  expect(partsOf(d).cash).toBe(12_500);
  d = type(d, '999');
  expect(d.texts.cash).toBe('12.599');
  expect(pressKey(d, '.').texts.cash).toBe('12.599');
  expect(pressKey(d, 'del').texts.cash).toBe('12.59');
  expect(type(startSplit(null), '.5').texts.cash).toBe('0.5');
  expect(type(startSplit(null), '1234567').texts.cash).toBe('123456');
});

it('says when too much was typed, and starts from an earlier split', () => {
  const d = startSplit({ cash: 500_000, card: 350_500, transfer: 0, credit: 0 });
  expect(d.texts).toEqual({ cash: '500', card: '350.5', transfer: '', credit: '' });
  expect(leftText(leftOf(d, 800_000))).toBe('زيادة 50.5 د.ل');
  // The first key after choosing a way starts it again.
  expect(type(pickWay(d, 'card', 800_000), '300').texts.card).toBe('300');
});
