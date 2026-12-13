import { getTodoPage, addTodo, updateTodo, deleteTodo } from './api.js';
import {
  isFiltered, isOverdue, pageNumbers, pageQuery, DEFAULT_VIEW, DEFAULT_DIRECTION,
} from './view.js';

const PRIORITY_LABELS = { high: 'גבוהה', medium: 'בינונית', low: 'נמוכה' };
const CATEGORY_LABELS = { work: 'עבודה', home: 'בית', study: 'לימודים', personal: 'אישי' };
const DIRECTION_LABELS = {
  dueDate: { asc: 'הקרוב ראשון', desc: 'הרחוק ראשון' },
  priority: { desc: 'גבוהה ראשונה', asc: 'נמוכה ראשונה' },
  createdAt: { desc: 'החדש ראשון', asc: 'הישן ראשון' },
};
const TRASH_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none"
  stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>`;

const form = document.getElementById('add-form');
const titleInput = document.getElementById('new-title');
const submitButton = form.querySelector('button[type="submit"]');
const list = document.getElementById('todo-list');
const statusEl = document.getElementById('status');
const loadError = document.getElementById('load-error');
const loadErrorDetail = document.getElementById('load-error-detail');
const retryButton = document.getElementById('retry');
const summary = document.getElementById('summary');
const toast = document.getElementById('toast');
const toastText = document.getElementById('toast-text');
const toastClose = document.getElementById('toast-close');
const searchInput = document.getElementById('search');
const statusRadios = [...document.querySelectorAll('input[name="status"]')];
const categorySelect = document.getElementById('filter-category');
const sortSelect = document.getElementById('sort-by');
const directionButton = document.getElementById('sort-direction');
const directionLabel = document.getElementById('sort-direction-label');
const listInfo = document.getElementById('list-info');
const matchCount = document.getElementById('match-count');
const clearFiltersButton = document.getElementById('clear-filters');
const noMatch = document.getElementById('no-match');
const noMatchClearButton = document.getElementById('no-match-clear');
const pagination = document.getElementById('pagination');
const prevButton = document.getElementById('page-prev');
const nextButton = document.getElementById('page-next');
const pageNumberList = document.getElementById('page-numbers');
const pageStatus = document.getElementById('page-status');

// The server's answer for the page shown: { total, all, done, page, pages,
// categories, items }, or null before the first one. The page never changes it
// on its own: after every change it asks the server again and shows the new answer.
let answer = null;
// The current filter and sort choices. Every change asks the server for page 1.
let view = { ...DEFAULT_VIEW };
// The page asked for, counted from 1. The server moves a page past the end onto
// the last one, so when the current page empties the list shows the page before it.
let page = 1;
// Only the answer to the newest list request is shown; older ones are dropped.
let latestRequest = 0;
// While typing in the search box, the request waits until typing pauses.
const SEARCH_DELAY_MS = 300;
let searchTimer = null;
let pagerKey = '';
// One card element per todo id, reused while that todo's data and the date are unchanged.
const cards = new Map();
let rendering = false;
let categoryOptionsKey = '';
// True while a mouse button or finger is pressed anywhere on the page.
let pointerIsDown = false;
document.addEventListener('pointerdown', () => { pointerIsDown = true; }, true);
document.addEventListener('pointerup', () => { pointerIsDown = false; }, true);
document.addEventListener('pointercancel', () => { pointerIsDown = false; }, true);

// ---------- Helpers ----------

const dateFormat = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short', year: 'numeric' });

function formatDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const [, year, month, day] = match.map(Number);
  return dateFormat.format(new Date(year, month - 1, day));
}

// Today as "YYYY-MM-DD", the same format as dueDate.
function todayString() {
  return new Date().toISOString().slice(0, 10);
}

function categoryLabel(category) {
  return CATEGORY_LABELS[category] ?? category;
}

function createEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

let toastTimer = null;

// Errors stay until closed. Neutral notes ('info') close by themselves after 5 seconds.
function showToast(message, kind = 'error') {
  clearTimeout(toastTimer);
  toastText.textContent = message;
  toast.classList.toggle('toast-info', kind === 'info');
  toast.hidden = false;
  if (kind === 'info') toastTimer = setTimeout(hideToast, 5000);
}

function hideToast() {
  clearTimeout(toastTimer);
  toast.hidden = true;
}

function handleChangeError(err, action) {
  if (err.status === 404) {
    // The server no longer has this todo (for example after a reset): reload the list.
    showToast(`${action}: המשימה כבר לא קיימת בשרת, אז הרשימה נטענה מחדש.`);
    loadPage();
  } else {
    showToast(`${action}. ${err.message}`);
  }
}

// ---------- Rendering ----------

// `today` ("YYYY-MM-DD") decides whether the todo is shown as overdue.
function renderCard(todo, today) {
  const card = createEl('li', `todo-card priority-${todo.priority}`);
  card.dataset.id = todo.id;
  card.classList.toggle('is-done', todo.done);

  const checkbox = createEl('input', 'todo-check');
  checkbox.type = 'checkbox';
  checkbox.checked = todo.done;
  checkbox.setAttribute('aria-label', `בוצעה: ${todo.title}`);
  checkbox.addEventListener('change', () => toggleDone(todo, checkbox));

  const body = createEl('div', 'todo-body');

  const title = createEl('button', 'todo-title', todo.title);
  title.type = 'button';
  title.title = 'לחצו כדי לערוך';
  title.addEventListener('click', () => startEdit(todo, title));

  const meta = createEl('div', 'todo-meta');
  meta.append(
    createEl('span', `badge badge-${todo.priority}`, `עדיפות ${PRIORITY_LABELS[todo.priority] ?? todo.priority}`),
    createEl('span', 'category', categoryLabel(todo.category)),
  );
  if (todo.dueDate) {
    const overdue = isOverdue(todo, today);
    const due = createEl('time', overdue ? 'due overdue' : 'due', `עד ${formatDate(todo.dueDate)}`);
    due.dateTime = todo.dueDate;
    meta.append(due);
    if (overdue) meta.append(createEl('span', 'badge badge-overdue', 'באיחור'));
  }
  body.append(title, meta);

  const deleteButton = createEl('button', 'delete-btn');
  deleteButton.type = 'button';
  deleteButton.innerHTML = TRASH_ICON;
  deleteButton.title = 'מחיקה';
  deleteButton.setAttribute('aria-label', `מחיקת המשימה: ${todo.title}`);
  deleteButton.addEventListener('click', () => removeTodo(todo, deleteButton));

  card.append(checkbox, body, deleteButton);
  return card;
}

// The card for a todo: the cached one if the todo's data and the date are
// unchanged, otherwise a new one that takes the old card's place in the page.
// (Every answer brings new todo objects, so they're compared by content. A new
// day can make a todo overdue, so the date is part of what the card shows.)
function cardFor(todo, today) {
  const key = `${today} ${JSON.stringify(todo)}`;
  const cached = cards.get(todo.id);
  if (cached && cached.key === key) return cached.el;
  const el = renderCard(todo, today);
  if (cached?.el.isConnected) cached.el.replaceWith(el);
  cards.set(todo.id, { key, el });
  return el;
}

// Forces a fresh card for this todo on the next render (used when an edit or a change ends).
function invalidateCard(id) {
  const cached = cards.get(id);
  if (cached) cached.key = null;
}

// The category choices: every category the server reports, plus the chosen one
// if no todo has it any more, so the choice doesn't vanish from under the user.
function renderCategoryOptions(fromServer) {
  const categories = [...fromServer];
  if (view.category !== 'all' && !categories.includes(view.category)) categories.push(view.category);
  categories.sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b), 'he'));
  const key = categories.join('\n');
  if (key === categoryOptionsKey) return;
  categoryOptionsKey = key;
  categorySelect.replaceChildren(
    new Option('הכול', 'all'),
    ...categories.map((category) => new Option(categoryLabel(category), category)),
  );
  categorySelect.value = view.category;
}

// `all` and `done` count every todo, whatever the filter.
function updateSummary(all, done) {
  summary.textContent = all === 1 ? `משימה אחת · ${done} הושלמו` : `${all} משימות · ${done} הושלמו`;
}

function renderPagination(pageCount, hasItems) {
  pagination.hidden = !hasItems;
  prevButton.disabled = page <= 1;
  nextButton.disabled = page >= pageCount;
  pageStatus.textContent = `עמוד ${page} מתוך ${pageCount}`;
  const key = `${page}/${pageCount}`;
  if (key === pagerKey) return;
  pagerKey = key;
  pageNumberList.replaceChildren(...pageNumbers(page, pageCount).map((n) => {
    const item = document.createElement('li');
    if (n === '…') {
      item.className = 'page-gap';
      item.textContent = '…';
      item.setAttribute('aria-hidden', 'true');
      return item;
    }
    const button = createEl('button', 'page-number', String(n));
    button.type = 'button';
    button.dataset.page = n;
    button.setAttribute('aria-label', `עמוד ${n}`);
    if (n === page) button.setAttribute('aria-current', 'page');
    item.append(button);
    return item;
  }));
}

// Shows the server's last answer: one page of the todos that match the current
// choices, in the chosen order, with the counter, the pager and the category
// choices. Cards that didn't change stay in the page, so focus and clicks in
// progress are not lost. `focus` optionally names a control to focus afterwards:
// { id, selector, fallbackId } (fallbackId is used if that todo is not on this page).
function renderList(focus = null) {
  const { total, all, done, pages, categories, items } = answer;
  renderCategoryOptions(categories);
  const today = todayString();

  rendering = true;
  try {
    const elements = items.map((todo) => cardFor(todo, today));
    const wanted = new Set(elements);
    for (const child of [...list.children]) {
      if (wanted.has(child)) continue;
      // A card that leaves mid-edit gets a fresh card next time it shows.
      if (child.querySelector('.todo-title-input')) invalidateCard(Number(child.dataset.id));
      child.remove();
    }
    elements.forEach((el, index) => {
      if (list.children[index] !== el) list.insertBefore(el, list.children[index] ?? null);
    });
  } finally {
    rendering = false;
  }

  const ids = new Set(items.map((todo) => todo.id));
  for (const id of cards.keys()) if (!ids.has(id)) cards.delete(id);

  if (focus) {
    const target = list.querySelector(`.todo-card[data-id="${focus.id}"] ${focus.selector}`)
      ?? (focus.fallbackId !== undefined
        ? list.querySelector(`.todo-card[data-id="${focus.fallbackId}"] ${focus.selector}`)
        : null);
    target?.focus();
  }

  loadError.hidden = true;
  statusEl.textContent = 'אין משימות עדיין. הוסיפו את הראשונה בטופס למעלה.';
  statusEl.hidden = all > 0;
  noMatch.hidden = all === 0 || total > 0;
  listInfo.hidden = all === 0;
  matchCount.textContent = `נמצאו ${total} מתוך ${all}`;
  clearFiltersButton.hidden = !isFiltered(view);
  renderPagination(pages, total > 0);
  updateSummary(all, done);
}

// ---------- Asking the server for the list ----------

// Asks the server for the current page with the current choices and shows the
// answer. `focus` is as for renderList, or a function that returns it, called
// just before the answer is shown. Resolves to 'shown', 'stale' (a newer request
// took over and shows its own answer) or 'failed' (the error is shown).
async function loadPage(focus = null) {
  clearTimeout(searchTimer); // this request includes a search that was still waiting
  searchTimer = null;
  const request = ++latestRequest;
  list.setAttribute('aria-busy', 'true');
  let result;
  try {
    result = await getTodoPage(pageQuery(view, page));
  } catch (err) {
    if (request !== latestRequest) return 'stale';
    list.removeAttribute('aria-busy');
    showLoadError(err);
    return 'failed';
  }
  if (request !== latestRequest) return 'stale';
  list.removeAttribute('aria-busy');
  answer = result;
  page = result.page;
  renderList(typeof focus === 'function' ? focus() : focus);
  return 'shown';
}

// Before anything was shown, the error takes the list's place (with "try again").
// After that, the last list stays and a note says what went wrong.
function showLoadError(err) {
  if (answer) {
    showToast(`לא הצלחנו לטעון את הרשימה. ${err.message}`);
    return;
  }
  statusEl.hidden = true;
  loadErrorDetail.textContent = err.message;
  loadError.hidden = false;
}

// Where keyboard focus goes after a change to one todo, worked out when the new
// answer arrives: if focus was on that todo's card (or nowhere), it goes to
// `selector` in that card, or in its neighbor's card if the todo left this page.
// Call it before the change, while the old card is still in the page.
function focusNear(id, selector) {
  const oldCard = cards.get(id)?.el;
  const neighborId = (oldCard?.nextElementSibling ?? oldCard?.previousElementSibling)?.dataset.id;
  return () => {
    const active = document.activeElement;
    const keep = !active || active === document.body || oldCard?.contains(active);
    return keep ? { id, selector, fallbackId: neighborId } : null;
  };
}

// After a todo was changed or deleted: asks for the current page again (the
// server answers with the page before if this one is now empty). If the list
// can't be loaded, the last answer is shown again with a fresh card for the todo.
async function refreshAfterChange(id, focus) {
  invalidateCard(id);
  const outcome = await loadPage(focus);
  if (outcome === 'failed') renderList(typeof focus === 'function' ? focus() : focus);
  return outcome;
}

// ---------- Toolbar ----------

function updateDirectionButton() {
  const label = DIRECTION_LABELS[view.sortBy][view.direction];
  directionLabel.textContent = label;
  directionButton.setAttribute('aria-label', `כיוון המיון: ${label}. לחיצה הופכת את הכיוון`);
}

// Any change to a filter, the search or the sort starts again from page 1 and
// asks the server once.
function setView(changes) {
  view = { ...view, ...changes };
  page = 1;
  updateDirectionButton();
  loadPage();
}

function clearFilters() {
  view = { ...view, status: 'all', category: 'all', search: '' };
  page = 1;
  searchInput.value = '';
  for (const radio of statusRadios) radio.checked = radio.value === 'all';
  categorySelect.value = 'all';
  loadPage();
}

// Typing asks the server only once it pauses, so a word is one request, not one
// per letter. Spaces that don't change the words don't ask again.
searchInput.addEventListener('input', () => {
  const wordsChanged = searchInput.value.trim() !== view.search.trim();
  view = { ...view, search: searchInput.value };
  if (!wordsChanged) return;
  page = 1;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadPage(), SEARCH_DELAY_MS);
});
for (const radio of statusRadios) {
  radio.addEventListener('change', () => {
    if (radio.checked) setView({ status: radio.value });
  });
}
categorySelect.addEventListener('change', () => setView({ category: categorySelect.value }));
sortSelect.addEventListener('change', () => {
  setView({ sortBy: sortSelect.value, direction: DEFAULT_DIRECTION[sortSelect.value] });
});
directionButton.addEventListener('click', () => {
  setView({ direction: view.direction === 'asc' ? 'desc' : 'asc' });
});
clearFiltersButton.addEventListener('click', () => {
  clearFilters();
  searchInput.focus();
});
noMatchClearButton.addEventListener('click', () => {
  clearFilters();
  searchInput.focus();
});

// ---------- Pager ----------

// Asks the server for another page. (While an answer is on its way, `page` is
// already the page asked for, so quick clicks keep counting from it.)
async function goToPage(target) {
  if (target < 1 || target === page) return;
  const pagerHadFocus = pagination.contains(document.activeElement);
  page = target;
  if (await loadPage() !== 'shown') return;
  // The pager sits under the list: bring the top of the new page into view.
  if (listInfo.getBoundingClientRect().top < 0) listInfo.scrollIntoView({ block: 'start' });
  // Keep keyboard focus in the pager. If the control used is gone or now
  // disabled (for example "הבא" on the last page), focus the current page number.
  // If focus moved somewhere else while waiting, leave it there.
  const active = document.activeElement;
  const lost = !active || active === document.body || (pagination.contains(active) && active.disabled);
  if (pagerHadFocus && lost) {
    pageNumberList.querySelector('[aria-current="page"]')?.focus({ preventScroll: true });
  }
}

prevButton.addEventListener('click', () => goToPage(page - 1));
nextButton.addEventListener('click', () => goToPage(page + 1));
pageNumberList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-page]');
  if (button) goToPage(Number(button.dataset.page));
});

// ---------- Actions ----------

// Starts over: shows the loading message and asks for the current page.
// Used when the page opens and by the "try again" button.
async function loadTodos() {
  answer = null;
  rendering = true;
  list.replaceChildren();
  rendering = false;
  cards.clear();
  loadError.hidden = true;
  noMatch.hidden = true;
  listInfo.hidden = true;
  pagination.hidden = true;
  summary.textContent = '';
  statusEl.textContent = 'טוען משימות…';
  statusEl.hidden = false;
  await loadPage();
}

async function toggleDone(todo, checkbox) {
  const focus = focusNear(todo.id, '.todo-check');
  checkbox.disabled = true;
  try {
    await updateTodo(todo.id, { done: checkbox.checked });
  } catch (err) {
    checkbox.checked = todo.done;
    checkbox.disabled = false;
    handleChangeError(err, 'לא הצלחנו לעדכן את המשימה');
    return;
  }
  // The todo may no longer match the filter, so the page is asked for again.
  await refreshAfterChange(todo.id, focus);
}

function startEdit(todo, titleButton) {
  const input = createEl('input', 'todo-title-input');
  input.type = 'text';
  input.value = todo.title;
  input.maxLength = 200;
  input.setAttribute('aria-label', 'עריכת שם המשימה');
  titleButton.replaceWith(input);
  input.focus();
  input.select();

  let finished = false;
  // save: whether to send the new title. refocus: whether to put focus back on
  // the title afterwards (yes for Enter and Escape, no when the user clicked away).
  async function finish(save, refocus) {
    if (finished) return;
    finished = true;
    const focus = refocus ? { id: todo.id, selector: '.todo-title' } : null;
    const title = input.value.trim();
    if (!save || title === todo.title) {
      invalidateCard(todo.id);
      renderList(focus);
      return;
    }
    if (!title) {
      showToast('שם המשימה לא יכול להיות ריק.');
      invalidateCard(todo.id);
      renderList(focus);
      return;
    }
    input.disabled = true;
    try {
      await updateTodo(todo.id, { title });
    } catch (err) {
      invalidateCard(todo.id);
      renderList(focus);
      handleChangeError(err, 'לא הצלחנו לשמור את השם החדש');
      return;
    }
    // The new title may no longer match the search, so the page is asked for again.
    await refreshAfterChange(todo.id, focus);
  }

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      finish(true, true);
    } else if (event.key === 'Escape') {
      finish(false, true);
    }
  });
  input.addEventListener('blur', () => {
    if (rendering) return;
    // Closing the editor changes the card's height and moves the cards below it.
    // When focus left because the user pressed somewhere, close it only after
    // that click is done, or the click could land beside its target.
    const close = () => {
      document.removeEventListener('pointerup', close, true);
      document.removeEventListener('pointercancel', close, true);
      setTimeout(() => finish(true, false), 0);
    };
    if (pointerIsDown) {
      document.addEventListener('pointerup', close, true);
      document.addEventListener('pointercancel', close, true);
    } else {
      close();
    }
  });
}

async function removeTodo(todo, button) {
  if (!window.confirm(`למחוק את המשימה "${todo.title}"?`)) return;
  const focus = focusNear(todo.id, '.todo-title');
  button.disabled = true;
  try {
    await deleteTodo(todo.id);
  } catch (err) {
    button.disabled = false;
    handleChangeError(err, 'לא הצלחנו למחוק את המשימה');
    return;
  }
  // Stays on this page; if it was the page's last todo, the server answers with the page before.
  const outcome = await refreshAfterChange(todo.id, focus);
  if (outcome === 'shown' && (!document.activeElement || document.activeElement === document.body)) {
    list.lastElementChild?.querySelector('.todo-title')?.focus();
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = new FormData(form);
  const title = data.get('title').trim();
  if (!title) {
    showToast('נא לכתוב שם למשימה.');
    titleInput.focus();
    return;
  }

  const newTodo = { title, priority: data.get('priority'), category: data.get('category') };
  if (data.get('dueDate')) newTodo.dueDate = data.get('dueDate');

  submitButton.disabled = true;
  try {
    const created = await addTodo(newTodo);
    form.reset();
    hideToast();
    // Stays on the current page. Say so if the new todo isn't on it.
    const outcome = await loadPage();
    if (outcome === 'shown' && !answer.items.some((todo) => todo.id === created.id)) {
      showToast(isFiltered(view)
        ? 'המשימה נוספה, אבל היא לא בעמוד הזה: היא בעמוד אחר, או שהסינון מסתיר אותה.'
        : 'המשימה נוספה. היא מופיעה בעמוד אחר של הרשימה.', 'info');
    }
    titleInput.focus();
  } catch (err) {
    showToast(`לא הצלחנו להוסיף את המשימה. ${err.message}`);
  } finally {
    submitButton.disabled = false;
  }
});

retryButton.addEventListener('click', loadTodos);
toastClose.addEventListener('click', hideToast);

updateDirectionButton();
loadTodos();
