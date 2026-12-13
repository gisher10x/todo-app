const express = require('express');
const fs = require('fs');
const path = require('path');
const { wantsPage, parsePageQuery, queryTodos } = require('./todo-query');

const PORT = 3000;
const DATA_FILE = path.join(__dirname, 'data', 'todos.json');
const EDITABLE_FIELDS = ['title', 'done', 'priority', 'category', 'dueDate'];
const PRIORITIES = ['low', 'medium', 'high'];

// Loaded once at startup. Every successful change is written back to the file, so a
// restart keeps the changes. The original mock data is in data/todos.seed.json
// (`npm run reset` copies it back).
let todos = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
let nextId = todos.reduce((max, todo) => Math.max(max, todo.id), 0) + 1;

// ---------- Saving ----------

/** A change that was not made because data/todos.json could not be written. */
class SaveError extends Error {
  constructor(cause) {
    super('Could not save the change. Nothing was changed.', { cause });
  }
}

// Writes the whole list to the data file as JSON indented with 2 spaces.
function saveTodos(list) {
  return fs.promises.writeFile(DATA_FILE, `${JSON.stringify(list, null, 2)}\n`, 'utf8');
}

// Changes run one at a time, in the order they arrive, so writes to the file never
// overlap and no change starts from a list that another change is replacing.
let changeQueue = Promise.resolve();

/**
 * Makes one change. `change(list)` gets the current list and must not modify it:
 * it returns `{ list: newList, ...result }`, or `{ list: null, ...result }` when
 * there is nothing to change. The new list is written to the file first and
 * replaces the list in memory only once the write has finished, so a failed write
 * changes nothing. Resolves to `result`; rejects with a SaveError if the write fails.
 */
function applyChange(change) {
  const run = changeQueue.then(async () => {
    const { list, ...result } = change(todos);
    if (list) {
      try {
        await saveTodos(list);
      } catch (err) {
        throw new SaveError(err);
      }
      todos = list;
    }
    return result;
  });
  changeQueue = run.catch(() => {});
  return run;
}

const app = express();
// The front end: plain HTML, CSS and JavaScript files from public/.
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

function findIndex(id, list = todos) {
  const n = Number(id);
  return Number.isInteger(n) ? list.findIndex((todo) => todo.id === n) : -1;
}

function notFound(res, id) {
  return res.status(404).json({ error: `Todo ${id} not found` });
}

function badRequest(res, message) {
  return res.status(400).json({ error: message });
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Checks the given fields, but only those present in body.
// Returns an error message for the first invalid one, or null.
function validate(body, fields) {
  const has = (field) => fields.includes(field) && Object.hasOwn(body, field);

  if (has('title') && (typeof body.title !== 'string' || body.title.trim() === '')) {
    return 'title must be a non-empty string';
  }
  if (has('done') && typeof body.done !== 'boolean') {
    return 'done must be true or false';
  }
  if (has('priority') && !PRIORITIES.includes(body.priority)) {
    return `priority must be one of: ${PRIORITIES.join(', ')}`;
  }
  if (has('category') && typeof body.category !== 'string') {
    return 'category must be a string';
  }
  if (has('dueDate') && body.dueDate !== null && typeof body.dueDate !== 'string') {
    return 'dueDate must be a string or null';
  }
  return null;
}

// With no paging parameters: the plain array of all todos. With any of status,
// category, q, sort, order, page or pageSize: one page of the matching todos,
// { total, all, done, page, pages, categories, items } (see todo-query.js).
app.get('/api/todos', (req, res) => {
  if (!wantsPage(req.query)) return res.json(todos);
  const { options, error } = parsePageQuery(req.query);
  if (error) return badRequest(res, error);
  // Today as "YYYY-MM-DD" (UTC), the same way the page works it out for the overdue badge.
  const today = new Date().toISOString().slice(0, 10);
  res.json(queryTodos(todos, options, today));
});

app.get('/api/todos/:id', (req, res) => {
  const index = findIndex(req.params.id);
  if (index === -1) return notFound(res, req.params.id);
  res.json(todos[index]);
});

app.post('/api/todos', async (req, res) => {
  // In Express 5, req.body is undefined when no body was sent.
  const body = req.body ?? {};
  if (!isPlainObject(body)) return badRequest(res, 'Request body must be a JSON object');
  if (typeof body.title !== 'string' || body.title.trim() === '') {
    return badRequest(res, 'title is required');
  }
  const error = validate(body, ['priority', 'category', 'dueDate']);
  if (error) return badRequest(res, error);

  const { todo } = await applyChange((list) => {
    const created = {
      id: nextId++,
      title: body.title.trim(),
      done: false,
      priority: body.priority ?? 'medium',
      category: body.category ?? 'personal',
      dueDate: body.dueDate ?? null,
      createdAt: new Date().toISOString(),
    };
    return { list: [...list, created], todo: created };
  });
  res.status(201).json(todo);
});

app.patch('/api/todos/:id', async (req, res) => {
  if (findIndex(req.params.id) === -1) return notFound(res, req.params.id);

  const body = req.body ?? {};
  if (!isPlainObject(body)) return badRequest(res, 'Request body must be a JSON object');
  const error = validate(body, EDITABLE_FIELDS);
  if (error) return badRequest(res, error);

  const { todo } = await applyChange((list) => {
    // Looked up again: a change queued before this one may have deleted it.
    const index = findIndex(req.params.id, list);
    if (index === -1) return { list: null, todo: null };
    const updated = { ...list[index] };
    for (const field of EDITABLE_FIELDS) {
      if (Object.hasOwn(body, field)) {
        updated[field] = field === 'title' ? body.title.trim() : body[field];
      }
    }
    return { list: list.with(index, updated), todo: updated };
  });
  if (!todo) return notFound(res, req.params.id);
  res.json(todo);
});

app.delete('/api/todos/:id', async (req, res) => {
  const { removed } = await applyChange((list) => {
    const index = findIndex(req.params.id, list);
    if (index === -1) return { list: null, removed: false };
    return { list: list.toSpliced(index, 1), removed: true };
  });
  if (!removed) return notFound(res, req.params.id);
  res.status(204).end();
});

// Unknown routes and methods.
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Errors, including malformed JSON bodies from express.json() and failed saves
// (Express 5 passes errors thrown in async route handlers here).
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }
  if (err instanceof SaveError) {
    console.error(`Could not write ${DATA_FILE}:`, err.cause);
    return res.status(500).json({ error: err.message });
  }
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Internal server error' : err.message });
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
