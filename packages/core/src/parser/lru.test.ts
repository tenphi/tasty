import { Lru } from './lru';

describe('Lru', () => {
  it('should return all keys via keys() method', () => {
    const lru = new Lru<string, string>(3);

    lru.set('first', 'value1');
    lru.set('second', 'value2');
    lru.set('third', 'value3');

    const keys = Array.from(lru.keys());
    expect(keys).toHaveLength(3);
    expect(keys).toContain('first');
    expect(keys).toContain('second');
    expect(keys).toContain('third');
  });

  it('evicts the oldest entry over the limit', () => {
    const lru = new Lru<string, string>(2);

    lru.set('a', 'value-a');
    lru.set('b', 'value-b');
    lru.set('c', 'value-c');

    expect(lru.get('a')).toBeUndefined();
    expect(lru.get('b')).toBe('value-b');
    expect(lru.get('c')).toBe('value-c');
  });

  it('evicts the least-recently-used entry, not the oldest insert', () => {
    const lru = new Lru<string, string>(2);

    lru.set('a', 'value-a');
    lru.set('b', 'value-b');

    // Reading 'a' makes it the MRU entry, so 'b' becomes the eviction target.
    expect(lru.get('a')).toBe('value-a');

    lru.set('c', 'value-c');

    expect(lru.get('a')).toBe('value-a');
    expect(lru.get('b')).toBeUndefined();
    expect(lru.get('c')).toBe('value-c');
  });

  it('keeps eviction order correct when the middle entry is read', () => {
    const lru = new Lru<string, string>(3);

    lru.set('a', '1');
    lru.set('b', '2');
    lru.set('c', '3');

    // 'b' is in the middle of the list; touching it must rewire both neighbours.
    expect(lru.get('b')).toBe('2');

    lru.set('d', '4'); // evicts 'a' (LRU)
    expect(Array.from(lru.keys()).sort()).toEqual(['b', 'c', 'd']);

    lru.set('e', '5'); // evicts 'c' (next LRU)
    expect(Array.from(lru.keys()).sort()).toEqual(['b', 'd', 'e']);
  });

  it('re-setting an existing key refreshes recency without growing the cache', () => {
    const lru = new Lru<string, string>(2);

    lru.set('a', '1');
    lru.set('b', '2');
    lru.set('a', '1-updated');

    expect(Array.from(lru.keys()).sort()).toEqual(['a', 'b']);

    lru.set('c', '3');

    expect(lru.get('b')).toBeUndefined();
    expect(lru.get('a')).toBe('1-updated');
  });

  it('deleting the head, tail and a middle entry keeps the list traversable', () => {
    const lru = new Lru<string, string>(4);

    lru.set('a', '1');
    lru.set('b', '2');
    lru.set('c', '3');
    lru.set('d', '4'); // head is 'd', tail is 'a'

    lru.delete('d'); // head
    lru.delete('a'); // tail
    lru.delete('b'); // middle of what remains

    expect(Array.from(lru.keys())).toEqual(['c']);
    expect(lru.get('c')).toBe('3');

    // The cache must still evict correctly after the surgery.
    lru.set('e', '5');
    lru.set('f', '6');
    lru.set('g', '7');
    lru.set('h', '8'); // limit is 4, so 'c' (LRU) goes

    expect(lru.get('c')).toBeUndefined();
    expect(Array.from(lru.keys()).sort()).toEqual(['e', 'f', 'g', 'h']);
  });

  it('survives clear() followed by reuse', () => {
    const lru = new Lru<string, string>(2);

    lru.set('a', '1');
    lru.set('b', '2');
    lru.clear();

    expect(lru.get('a')).toBeUndefined();
    expect(Array.from(lru.keys())).toEqual([]);

    lru.set('c', '3');
    lru.set('d', '4');
    lru.set('e', '5');

    expect(lru.get('c')).toBeUndefined();
    expect(lru.get('d')).toBe('4');
    expect(lru.get('e')).toBe('5');
  });
});
