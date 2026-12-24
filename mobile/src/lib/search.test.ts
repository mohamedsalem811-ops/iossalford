import { matchesSearch, searchGlobs } from './search';

describe('matchesSearch', () => {
  it.each([
    ['اسورة', 'إسورة ذهب'],
    ['إسوره', 'اسورة ذهب'],
    ['فضه', 'خاتم فضة'],
    ['خاتم زركون', 'خاتم ذهب زركون'],
    ['زركون خاتم', 'خاتم ذهب زركون'],
    ['ليلي', 'ليلى'],
    ['لؤلو', 'لؤلؤ'],
    ['ذهـب', 'خاتم ذَهَب'],
    ['tiff', 'TIFFANY & Co'],
    ['٠٠١', 'RNG-0001'],
    ['  ', 'أي شيء'],
  ])('«%s» finds «%s»', (search, name) => {
    expect(matchesSearch(search, [name])).toBe(true);
  });

  it('finds the words in different fields, and needs every word', () => {
    expect(matchesSearch('خاتم pandora', ['خاتم زركون', 'RNG-0001', 'Pandora'])).toBe(true);
    expect(matchesSearch('خاتم فضة', ['خاتم زركون', null, undefined])).toBe(false);
  });
});

describe('searchGlobs', () => {
  it('gives one pattern a word, with the letters written more than one way', () => {
    expect(searchGlobs('فضه a1')).toEqual(['*فض[ةه]*', '*[aA]1*']);
  });
  it('is empty for nothing typed, and takes *, ? and [ as they are', () => {
    expect(searchGlobs(' ')).toEqual([]);
    expect(searchGlobs('*?[]')).toEqual(['*[*][?][[]]*']);
  });
});
