import { useState, useMemo, useEffect } from 'react';

export function CohesiveHooks({ initialQuery }: { initialQuery: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [page, setPage] = useState(1);

  const normalizedQuery = useMemo(() => query.trim().toLowerCase(), [query]);
  const cacheKey = useMemo(() => `${normalizedQuery}:${page}`, [normalizedQuery, page]);

  useEffect(() => {
    setPage(1);
  }, [normalizedQuery]);

  useEffect(() => {
    document.title = cacheKey;
  }, [cacheKey]);

  return (
    <div>
      <input value={query} onChange={(e) => setQuery(e.target.value)} />
      <button onClick={() => setPage((p) => p + 1)}>{page}</button>
    </div>
  );
}
