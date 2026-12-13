// Filtering, sorting and paging for GET /api/todos with query parameters.
// These are pure functions: they never change the array or the todos they get,
// and they don't touch the request, the response or the data file.

/** The query parameters that ask for one page instead of the plain array. */
const QUERY_PARAMS = ['status', 'category', 'q', 'sort', 'order', 'page', 'pageSize'];
const STATUSES = ['all', 'open', 'done', 'overdue'];
const SORTS = ['dueDate', 'priority', 'createdAt'];
const ORDERS = ['asc', 'desc'];
const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 100;

/** The order each sort uses when none is given: soonest due, highest priority, newest. */
const DEFAULT_ORDER = { dueDate: 'asc', priority: 'desc', createdAt: 'desc' };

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

// When two todos tie, these break the tie (in a fixed order), then the id does.
const TIE_BREAKERS = {
  dueDate: [['priority', 'desc']],
  priority: [['dueDate', 'asc']],
  createdAt: [],
};

function compareValues(a, b, order) {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const result = a < b ? -1 : 1;
  return order === 'desc' ? -result : result;
}

/**
 * True when the todo is not done and its due date is before `today`, a
 * "YYYY-MM-DD" string like dueDate (those compare correctly as text). A done
 * todo, or one without a due date, is never overdue.
 */
function isOverdue(todo, today) {
  return !todo.done && Boolean(todo.dueDate) && Boolean(today) && todo.dueDate < today;
}

/** The todos that match the status, the category and every word of `q` (in the title). */
function filterTodos(todos, { status, category, q, today }) {
  const words = q.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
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

/** A sorted copy of the todos. */
function sortTodos(todos, { sort, order }) {
  const fields = [[sort, order], ...TIE_BREAKERS[sort]];
  return [...todos].sort((a, b) => {
    for (const [field, fieldOrder] of fields) {
      const result = compareValues(SORT_KEYS[field](a), SORT_KEYS[field](b), fieldOrder);
      if (result !== 0) return result;
    }
    return a.id - b.id;
  });
}

/** Every category found in the todos, each once, in order of first appearance. */
function getCategories(todos) {
  return [...new Set(todos.map((todo) => todo.category).filter(Boolean))];
}

/** True when the query has any of the paging parameters. */
function wantsPage(query) {
  return QUERY_PARAMS.some((name) => Object.hasOwn(query, name));
}

// A whole number from 1 up written with digits only, or null. `fallback` when absent.
function positiveInteger(value, fallback) {
  if (value === undefined) return fallback;
  if (!/^[0-9]+$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 1 ? n : null;
}

/**
 * Reads the paging parameters from req.query, where every value is a string.
 * Returns { options } with every choice filled in, or { error } describing the
 * first invalid value. Other query parameters are ignored.
 */
function parsePageQuery(query) {
  const values = {};
  for (const name of QUERY_PARAMS) {
    if (!Object.hasOwn(query, name)) continue;
    if (typeof query[name] !== 'string') return { error: `${name} must be given once` };
    values[name] = query[name];
  }

  const { status = 'all', category = 'all', q = '', sort = 'createdAt' } = values;
  if (!STATUSES.includes(status)) return { error: `status must be one of: ${STATUSES.join(', ')}` };
  if (category.trim() === '') return { error: 'category must not be empty' };
  if (!SORTS.includes(sort)) return { error: `sort must be one of: ${SORTS.join(', ')}` };
  const order = values.order ?? DEFAULT_ORDER[sort];
  if (!ORDERS.includes(order)) return { error: `order must be one of: ${ORDERS.join(', ')}` };
  const page = positiveInteger(values.page, 1);
  if (page === null) return { error: 'page must be a whole number from 1 up' };
  const pageSize = positiveInteger(values.pageSize, DEFAULT_PAGE_SIZE);
  if (pageSize === null || pageSize > MAX_PAGE_SIZE) {
    return { error: `pageSize must be a whole number from 1 to ${MAX_PAGE_SIZE}` };
  }
  return { options: { status, category, q, sort, order, page, pageSize } };
}

/**
 * One page of the todos that match the options, as the API answers it:
 * { total, all, done, page, pages, categories, items } (`done` counts the done
 * todos among all of them, whatever the filter). `today` ("YYYY-MM-DD") decides
 * which todos are overdue. There is always at least 1 page, and a page past the
 * last one gives the last page, so `page` says which page the items are from.
 */
function queryTodos(todos, options, today) {
  const matching = sortTodos(filterTodos(todos, { ...options, today }), options);
  const pages = Math.max(1, Math.ceil(matching.length / options.pageSize));
  const page = Math.min(options.page, pages);
  const start = (page - 1) * options.pageSize;
  return {
    total: matching.length,
    all: todos.length,
    done: todos.filter((todo) => todo.done).length,
    page,
    pages,
    categories: getCategories(todos),
    items: matching.slice(start, start + options.pageSize),
  };
}

module.exports = { wantsPage, parsePageQuery, queryTodos };
