import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const pageSizes = [25, 50, 75, 100] as const;
export type PageSize = typeof pageSizes[number];

export function readPageSize(value: unknown): PageSize {
  return pageSizes.find(size => size === value) ?? 25;
}

export function useListPage(total: number, size: PageSize, filter: string, focusIndex = -1) {
  const [selection, setSelection] = useState({ index: 0, filter, size });
  const pageCount = Math.max(1, Math.ceil(total / size));
  const sameFilter = selection.filter === filter && selection.size === size;
  const index = focusIndex >= 0 ? Math.floor(focusIndex / size)
    : sameFilter ? Math.min(selection.index, pageCount - 1) : 0;

  useEffect(() => {
    if (!sameFilter || selection.index !== index) setSelection({ index, filter, size });
  }, [sameFilter, selection.index, index, filter, size]);

  return { index, pageCount, start: index * size, end: (index + 1) * size,
    goTo: (next: number) => setSelection({ index: next, filter, size }) };
}

export function PageSizeSelect({ label, value, onChange }: {
  label: string; value: PageSize; onChange: (value: PageSize) => void;
}) {
  return <label className="list-page-size">{label}
    <select value={value} onChange={event => onChange(readPageSize(Number(event.target.value)))}>
      {pageSizes.map(size => <option key={size} value={size}>{size}</option>)}
    </select>
  </label>;
}

export function ListPager({ label, page }: { label: string; page: ReturnType<typeof useListPage> }) {
  if (page.pageCount <= 1) return null;
  return <nav className="list-pager" aria-label={label}>
    <button className="icon-btn" type="button" aria-label="Предыдущая страница"
      disabled={page.index === 0} onClick={() => page.goTo(page.index - 1)}><ChevronLeft /></button>
    <span aria-live="polite">{page.index + 1} из {page.pageCount}</span>
    <button className="icon-btn" type="button" aria-label="Следующая страница"
      disabled={page.index + 1 === page.pageCount} onClick={() => page.goTo(page.index + 1)}><ChevronRight /></button>
  </nav>;
}
