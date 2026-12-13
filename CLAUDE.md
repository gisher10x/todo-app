# todo-app

A small REST API for todos, built with Node.js and Express. Run it with `npm start` (port 3000). There is no front end yet.

## Rules

- **Express only.** Don't add any other npm packages.
- **Data lives in memory.** `server.js` reads `data/todos.json` once at startup into an array. Every change stays in that array and the server never writes to the file, so a restart brings the mock data back.
- **Every answer is JSON with the right status code:** 200 OK, 201 created, 204 deleted (no body), 400 bad input, 404 not found, 500 server error. Errors always have the shape `{"error": "..."}`.
- All routes are under `/api/todos`.
