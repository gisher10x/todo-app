// Helpers for showing the list. Filtering, sorting and paging happen on the
// server (todo-query.js); the page only sends its choices as query parameters.
// These are pure functions: they don't touch the page and never send requests.

/** The choices the page starts with. */
export const DEFAULT_VIEW = Object.freeze({
  status: 'all', // 'all' | 'open' | 'done' | 'overdue'
  category: 'all', // 'all' or a category from the data
  search: '', // words that must all appear in the title
  sortBy: 'createdAt', // 'dueDate' | 'priority' | 'createdAt'
  direction: 'desc', // 'asc' | 'desc'
});

/** The direction each sort starts in when it is picked: soonest due, highest priority, newest. */
export const DEFAULT_DIRECTION = Object.freeze({ dueDate: 'asc', priority: 'desc', createdAt: 'desc' });

/** The query parameters that ask the server for one page of the list with these choices. */
export function pageQuery(view, page) {
  return {
    status: view.status,
    category: view.category,
    q: view.search.trim(),
    sort: view.sortBy,
    order: view.direction,
    page,
  };
}

/**
 * True when the todo is not done and its due date is before `today`
 * ("YYYY-MM-DD"). Only decides how a card looks (red date, "באיחור" badge); the
 * server's status=overdue filter uses the same rule.
 */
export function isOverdue(todo, today) {
  return !todo.done && Boolean(todo.dueDate) && Boolean(today) && todo.dueDate < today;
}

/**
 * The page numbers to show in the pager: all of them when there are up to 7,
 * otherwise the first, the last and the ones around the current page, with
 * '…' for each gap, e.g. [1, '…', 5, 6, 7, '…', 12]. Never more than 7 entries.
 */
export function pageNumbers(current, pageCount) {
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  if (pageCount <= 7) return range(1, pageCount);
  if (current <= 4) return [...range(1, 5), '…', pageCount];
  if (current >= pageCount - 3) return [1, '…', ...range(pageCount - 4, pageCount)];
  return [1, '…', current - 1, current, current + 1, '…', pageCount];
}

/** True when any filter (not the sort) is narrowing the list. */
export function isFiltered({ status = 'all', category = 'all', search = '' } = {}) {
  return status !== 'all' || category !== 'all' || search.trim() !== '';
}
