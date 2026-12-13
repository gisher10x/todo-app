const express = require('express');
const fs = require('fs');
const path = require('path');

const PORT = 3000;
const DATA_FILE = path.join(__dirname, 'data', 'todos.json');
const EDITABLE_FIELDS = ['title', 'done', 'priority', 'category', 'dueDate'];
const PRIORITIES = ['low', 'medium', 'high'];

// Loaded once at startup. Changes live in memory only: the file is never written,
// so restarting the server brings the mock data back.
const todos = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
let nextId = todos.reduce((max, todo) => Math.max(max, todo.id), 0) + 1;

const app = express();
// The front end: plain HTML, CSS and JavaScript files from public/.
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

function findIndex(id) {
  const n = Number(id);
  return Number.isInteger(n) ? todos.findIndex((todo) => todo.id === n) : -1;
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

app.get('/api/todos', (req, res) => {
  res.json(todos);
});

app.get('/api/todos/:id', (req, res) => {
  const index = findIndex(req.params.id);
  if (index === -1) return notFound(res, req.params.id);
  res.json(todos[index]);
});

app.post('/api/todos', (req, res) => {
  // In Express 5, req.body is undefined when no body was sent.
  const body = req.body ?? {};
  if (!isPlainObject(body)) return badRequest(res, 'Request body must be a JSON object');
  if (typeof body.title !== 'string' || body.title.trim() === '') {
    return badRequest(res, 'title is required');
  }
  const error = validate(body, ['priority', 'category', 'dueDate']);
  if (error) return badRequest(res, error);

  const todo = {
    id: nextId++,
    title: body.title.trim(),
    done: false,
    priority: body.priority ?? 'medium',
    category: body.category ?? 'personal',
    dueDate: body.dueDate ?? null,
    createdAt: new Date().toISOString(),
  };
  todos.push(todo);
  res.status(201).json(todo);
});

app.patch('/api/todos/:id', (req, res) => {
  const index = findIndex(req.params.id);
  if (index === -1) return notFound(res, req.params.id);

  const body = req.body ?? {};
  if (!isPlainObject(body)) return badRequest(res, 'Request body must be a JSON object');
  const error = validate(body, EDITABLE_FIELDS);
  if (error) return badRequest(res, error);

  const todo = todos[index];
  for (const field of EDITABLE_FIELDS) {
    if (Object.hasOwn(body, field)) {
      todo[field] = field === 'title' ? body.title.trim() : body[field];
    }
  }
  res.json(todo);
});

app.delete('/api/todos/:id', (req, res) => {
  const index = findIndex(req.params.id);
  if (index === -1) return notFound(res, req.params.id);
  todos.splice(index, 1);
  res.status(204).end();
});

// Unknown routes and methods.
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Errors, including malformed JSON bodies from express.json().
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Internal server error' : err.message });
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
