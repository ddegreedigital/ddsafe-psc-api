import { TtlCache } from './ttl-cache';

describe('TtlCache', () => {
  it('caches values until TTL expires and evicts oldest entry at capacity', async () => {
    const cache = new TtlCache<string, number>(2, 100);
    cache.set('a', 1);
    cache.set('b', 2);

    expect(cache.get('a')).toBe(1);
    // 'a' was touched, so 'b' is now oldest
    cache.set('c', 3);

    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(1);
    expect(cache.get('c')).toBe(3);

    cache.set('short', 42, 15);
    expect(cache.get('short')).toBe(42);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(cache.get('short')).toBeUndefined();
  });

  it('deduplicates concurrent in-flight getOrLoad calls and supports deleteWhere', async () => {
    const cache = new TtlCache<string, string>(10, 5000);
    let calls = 0;

    const loader = async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return 'loaded-value';
    };

    const [r1, r2, r3] = await Promise.all([
      cache.getOrLoad('k1', loader),
      cache.getOrLoad('k1', loader),
      cache.getOrLoad('k1', loader),
    ]);

    expect(r1).toBe('loaded-value');
    expect(r2).toBe('loaded-value');
    expect(r3).toBe('loaded-value');
    expect(calls).toBe(1);

    // Subsequent read hits cache
    expect(await cache.getOrLoad('k1', loader)).toBe('loaded-value');
    expect(calls).toBe(1);

    cache.set('k2', 'keep');
    const removed = cache.deleteWhere((k) => k === 'k1');
    expect(removed).toBe(1);
    expect(cache.get('k1')).toBeUndefined();
    expect(cache.get('k2')).toBe('keep');
  });
});
