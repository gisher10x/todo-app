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

/** All todos. */
export async function getTodos() {
  return request();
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
