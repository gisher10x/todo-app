// The only module that talks to the server.
// Every function throws an Error when the server can't be reached or
// answers with a status that is not ok. The error carries the HTTP status
// (error.status) and the server's {"error": "..."} message when there is one.

const BASE_URL = '/api/todos';

async function request(path = '', { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(BASE_URL + path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('השרת לא עונה. ודאו שהשרת פועל ונסו שוב.');
  }

  if (!response.ok) {
    let message = `השרת החזיר שגיאה ${response.status}.`;
    try {
      const data = await response.json();
      if (data && data.error) message = data.error;
    } catch {
      // The error body was not JSON: keep the generic message.
    }
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  return response.status === 204 ? null : response.json();
}

/** All todos, as a plain array. */
export async function getTodos() {
  return request();
}

/**
 * One page of the todos that match the choices in `query`: status, category,
 * q, sort, order, page and pageSize (empty values are left out). The server
 * filters, sorts and pages, and answers { total, all, done, page, pages, categories, items }.
 */
export async function getTodoPage(query) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params.set(name, String(value));
  }
  return request(`?${params}`);
}

/** Creates a todo. Returns the new todo as the server saved it. */
export async function addTodo(todo) {
  return request('', { method: 'POST', body: todo });
}

/** Updates only the given fields of a todo. Returns the updated todo. */
export async function updateTodo(id, changes) {
  return request(`/${id}`, { method: 'PATCH', body: changes });
}

/** Deletes a todo. */
export async function deleteTodo(id) {
  await request(`/${id}`, { method: 'DELETE' });
}
