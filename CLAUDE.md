# todo-app

A small todo app built with Node.js and Express: a REST API under `/api/todos` and a Hebrew front end in `public/`, both served by `server.js`. Run it with `npm start` and open http://localhost:3000.

## Rules

- **Express only.** Don't add any other npm packages.
- **Changes are saved to `data/todos.json`.** `server.js` reads it once at startup into an array. After every successful POST, PATCH and DELETE it writes the whole array back to the file (`fs.promises.writeFile`, JSON indented with 2 spaces) and answers only after the write has finished, so a restart keeps the changes. Changes run one at a time, and the array in memory changes only once the write has succeeded: if the write fails, the answer is 500 and nothing changes.
- **The original mock data is in `data/todos.seed.json`.** Don't change that file. `npm run reset` copies it back over `data/todos.json`. Run it while the server is stopped (or restart the server right after), because a running server keeps its own copy in memory and its next change would overwrite the reset file.
- **Every answer is JSON with the right status code:** 200 OK, 201 created, 204 deleted (no body), 400 bad input, 404 not found, 500 server error. Errors always have the shape `{"error": "..."}`.
- All API routes are under `/api/todos`.

## Front end

- `public/` is served with `express.static`. It's plain HTML, CSS and JavaScript (ES modules), with no framework and no build step.
- **The page reaches the server only through `public/api.js`.** No other file calls `fetch`. `api.js` exports `getTodos`, `addTodo`, `updateTodo` and `deleteTodo`, which throw an Error when the response is not ok.
- `public/app.js` sends every change to the server and updates the list from the server's answer, never on its own.
- Filtering, sorting and paging (10 todos per page) happen in the browser only, in `public/view.js`. Its functions are pure: they take the list and the current choices and return a new list without changing the original. They never send requests.
- The page is Hebrew and right-to-left (`lang="he"`, `dir="rtl"`). Colors are CSS variables in `public/style.css`. At a width of 360px the page must not scroll sideways.
