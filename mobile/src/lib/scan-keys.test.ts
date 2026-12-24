import { codeGate, keyChar, scanReader } from './scan-keys';

/** The key codes of a text, as a scanner sends them. */
const codes = (text: string) =>
  [...text].map((ch) => {
    for (let c = 4; c < 57; c++) if (keyChar(c) === ch) return c;
    throw new Error(ch);
  });
const ENTER = 40;
const SHIFT = 225;

function typeKeys(text: string, gap: number, reader = scanReader(), from = 1000) {
  let at = from;
  for (const c of codes(text)) {
    expect(reader.key(c, at)).toBeNull();
    at += gap;
  }
  return { reader, at };
}

it('reads a scan that ends with Return, capitals and signs included', () => {
  const { reader, at } = typeKeys('5700302834512', 12);
  expect(reader.key(ENTER, at)).toEqual({ code: '5700302834512', lasted: 144 });
  const again = scanReader();
  let t = 0;
  for (const c of codes('RNG-0007')) {
    again.key(SHIFT, t);
    again.key(c, t + 1);
    t += 20;
  }
  expect(again.key(ENTER, t)?.code).toBe('RNG-0007');
});

it('leaves a person’s typing alone', () => {
  const { reader, at } = typeKeys('850000', 110);
  expect(reader.key(ENTER, at)).toBeNull();
  const short = typeKeys('12', 10);
  expect(short.reader.key(ENTER, short.at)).toBeNull();
  // Typed a moment before the Return.
  const late = typeKeys('570030', 10);
  expect(late.reader.key(ENTER, late.at + 500)).toBeNull();
});

it('reads a scan with no Return, and never mixes two', () => {
  const { reader, at } = typeKeys('570030', 10);
  expect(reader.end()?.code).toBe('570030');
  expect(reader.key(ENTER, at)).toBeNull();
  typeKeys('57', 10, reader, 5000);
  const next = typeKeys('123456', 10, reader, 9000);
  expect(reader.key(ENTER, next.at)?.code).toBe('123456');
});

it('counts a barcode held before the camera once', () => {
  const fresh = codeGate(1000);
  expect(fresh('A', 0)).toBe(true);
  expect(fresh('A', 900)).toBe(false);
  expect(fresh('A', 1800)).toBe(false);
  expect(fresh('B', 1900)).toBe(true);
  expect(fresh('B', 3000)).toBe(true);
});
