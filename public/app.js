import { getTodos, addTodo, updateTodo, deleteTodo } from './api.js';

const PRIORITY_LABELS = { high: 'גבוהה', medium: 'בינונית', low: 'נמוכה' };
const CATEGORY_LABELS = { work: 'עבודה', home: 'בית', study: 'לימודים', personal: 'אישי' };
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

// The todos as the server last sent them. The page never changes this on its
// own: every change goes to the server first and the answer is stored here.
let todos = [];
let loaded = false;

// ---------- Helpers ----------

const dateFormat = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short', year: 'numeric' });

function formatDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const [, year, month, day] = match.map(Number);
  return dateFormat.format(new Date(year, month - 1, day));
}

function todayString() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function createEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function showError(message) {
  toastText.textContent = message;
  toast.hidden = false;
}

function hideError() {
  toast.hidden = true;
}

function handleChangeError(err, action) {
  if (err.status === 404) {
    // The server no longer has this todo (for example after a restart): reload the list.
    showError(`${action}: המשימה כבר לא קיימת בשרת, אז הרשימה נטענה מחדש.`);
    loadTodos();
  } else {
    showError(`${action}. ${err.message}`);
  }
}

// ---------- Rendering ----------

function renderCard(todo) {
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
    createEl('span', 'category', CATEGORY_LABELS[todo.category] ?? todo.category),
  );
  if (todo.dueDate) {
    const overdue = !todo.done && todo.dueDate < todayString();
    const due = createEl('time', overdue ? 'due overdue' : 'due',
      `עד ${formatDate(todo.dueDate)}${overdue ? ' · באיחור' : ''}`);
    due.dateTime = todo.dueDate;
    meta.append(due);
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

function updateSummary() {
  const total = todos.length;
  const done = todos.filter((todo) => todo.done).length;
  summary.textContent = total === 1 ? `משימה אחת · ${done} הושלמו` : `${total} משימות · ${done} הושלמו`;
}

function renderList() {
  loadError.hidden = true;
  // Newest first, so a todo you add shows up right under the form.
  const sorted = [...todos].sort((a, b) => b.id - a.id);
  list.replaceChildren(...sorted.map(renderCard));
  statusEl.textContent = 'אין משימות עדיין. הוסיפו את הראשונה בטופס למעלה.';
  statusEl.hidden = todos.length > 0;
  updateSummary();
}

// Puts the server's version of one todo into the list and redraws only its card.
function replaceTodo(updated, focusSelector) {
  todos = todos.map((todo) => (todo.id === updated.id ? updated : todo));
  const oldCard = list.querySelector(`[data-id="${updated.id}"]`);
  if (!oldCard) return;
  const active = document.activeElement;
  const refocus = focusSelector && (!active || active === document.body || oldCard.contains(active));
  const newCard = renderCard(updated);
  oldCard.replaceWith(newCard);
  if (refocus) newCard.querySelector(focusSelector)?.focus();
  updateSummary();
}

// ---------- Actions ----------

async function loadTodos() {
  loaded = false;
  list.replaceChildren();
  loadError.hidden = true;
  summary.textContent = '';
  statusEl.textContent = 'טוען משימות…';
  statusEl.hidden = false;
  try {
    todos = await getTodos();
    loaded = true;
    renderList();
  } catch (err) {
    statusEl.hidden = true;
    loadErrorDetail.textContent = err.message;
    loadError.hidden = false;
  }
}

async function toggleDone(todo, checkbox) {
  checkbox.disabled = true;
  try {
    replaceTodo(await updateTodo(todo.id, { done: checkbox.checked }), '.todo-check');
  } catch (err) {
    checkbox.checked = todo.done;
    checkbox.disabled = false;
    handleChangeError(err, 'לא הצלחנו לעדכן את המשימה');
  }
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
  async function finish(save) {
    if (finished) return;
    finished = true;
    const title = input.value.trim();
    if (!save || title === todo.title) {
      replaceTodo(todo, '.todo-title');
      return;
    }
    if (!title) {
      showError('שם המשימה לא יכול להיות ריק.');
      replaceTodo(todo, '.todo-title');
      return;
    }
    input.disabled = true;
    try {
      replaceTodo(await updateTodo(todo.id, { title }), '.todo-title');
    } catch (err) {
      replaceTodo(todo, '.todo-title');
      handleChangeError(err, 'לא הצלחנו לשמור את השם החדש');
    }
  }

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      finish(true);
    } else if (event.key === 'Escape') {
      finish(false);
    }
  });
  input.addEventListener('blur', () => finish(true));
}

async function removeTodo(todo, button) {
  if (!window.confirm(`למחוק את המשימה "${todo.title}"?`)) return;
  button.disabled = true;
  try {
    await deleteTodo(todo.id);
    todos = todos.filter((t) => t.id !== todo.id);
    const card = button.closest('.todo-card');
    const neighbor = card.nextElementSibling ?? card.previousElementSibling;
    card.remove();
    neighbor?.querySelector('.todo-title')?.focus();
    statusEl.hidden = todos.length > 0;
    updateSummary();
  } catch (err) {
    button.disabled = false;
    handleChangeError(err, 'לא הצלחנו למחוק את המשימה');
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = new FormData(form);
  const title = data.get('title').trim();
  if (!title) {
    showError('נא לכתוב שם למשימה.');
    titleInput.focus();
    return;
  }

  const newTodo = { title, priority: data.get('priority'), category: data.get('category') };
  if (data.get('dueDate')) newTodo.dueDate = data.get('dueDate');

  submitButton.disabled = true;
  try {
    const created = await addTodo(newTodo);
    form.reset();
    hideError();
    if (loaded) {
      todos.push(created);
      renderList();
    } else {
      await loadTodos();
    }
    titleInput.focus();
  } catch (err) {
    showError(`לא הצלחנו להוסיף את המשימה. ${err.message}`);
  } finally {
    submitButton.disabled = false;
  }
});

retryButton.addEventListener('click', loadTodos);
toastClose.addEventListener('click', hideError);

loadTodos();
