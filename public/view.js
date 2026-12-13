// What the list shows: filtering, sorting and paging, done in the browser.
// These are pure functions. They never change the array or the todos they get:
// each one returns a new array. They don't touch the page or the server.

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

const PRIORITY_RANK = { low: 1, medium: 2, high: 3 };

// The value each sort compares. null means "no value": those todos always go last.
const SORT_KEYS = {
  dueDate: (todo) => todo.dueDate || null, // "YYYY-MM-DD" strings sort in date order
  priority: (todo) => PRIORITY_RANK[todo.priority] ?? null,
  createdAt: (todo) => {
    const time = Date.parse(todo.createdAt);
    return Number.isNaN(time) ? null : time;
  },
};

// When two todos tie, these break the tie (in a fixed direction), then the id does.
const TIE_BREAKERS = {
  dueDate: [['priority', 'desc']],
  priority: [['dueDate', 'asc']],
  createdAt: [],
};

function compareValues(a, b, direction) {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const result = a < b ? -1 : 1;
  return direction === 'desc' ? -result : result;
}

/**
 * True when the todo is not done and its due date is before `today`, a
 * "YYYY-MM-DD" string like dueDate (those compare correctly as text). A done
 * todo, or one without a due date, is never overdue.
 */
export function isOverdue(todo, today) {
  return !todo.done && Boolean(todo.dueDate) && Boolean(today) && todo.dueDate < today;
}

/**
 * Returns the todos that match the status, category and search choices.
 * The 'overdue' status also needs `today` ("YYYY-MM-DD"), passed by the caller.
 */
export function filterTodos(todos, { status = 'all', category = 'all', search = '', today = '' } = {}) {
  const words = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return todos.filter((todo) => {
    if (status === 'open' && todo.done) return false;
    if (status === 'done' && !todo.done) return false;
    if (status === 'overdue' && !isOverdue(todo, today)) return false;
    if (category !== 'all' && todo.category !== category) return false;
    if (words.length > 0) {
      const title = String(todo.title).toLocaleLowerCase();
      return words.every((word) => title.includes(word));
    }
    return true;
  });
}

/** Returns a sorted copy of the todos. */
export function sortTodos(todos, { sortBy = 'createdAt', direction = 'desc' } = {}) {
  const key = SORT_KEYS[sortBy] ? sortBy : 'createdAt';
  const order = [[key, direction], ...TIE_BREAKERS[key]];
  return [...todos].sort((a, b) => {
    for (const [field, dir] of order) {
      const result = compareValues(SORT_KEYS[field](a), SORT_KEYS[field](b), dir);
      if (result !== 0) return result;
    }
    return a.id - b.id;
  });
}

/** Filters, then sorts: the list exactly as the page should show it. */
export function applyView(todos, view) {
  return sortTodos(filterTodos(todos, view), view);
}

/** Every category found in the todos, each once, in order of first appearance. */
export function getCategories(todos) {
  return [...new Set(todos.map((todo) => todo.category).filter(Boolean))];
}

/** How many todos one page shows. */
export const PAGE_SIZE = 10;

/**
 * One page of a list. Pages count from 1. A page number past either end is
 * moved to the nearest real page, so the result always describes a page that
 * exists. Returns { items, page, pageCount }: the items on that page, the page
 * they belong to, and the number of pages (at least 1, even for an empty list).
 */
export function paginate(list, page, pageSize = PAGE_SIZE) {
  const size = Math.max(1, Math.floor(pageSize) || 1);
  const pageCount = Math.max(1, Math.ceil(list.length / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
  const start = (current - 1) * size;
  return { items: list.slice(start, start + size), page: current, pageCount };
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
