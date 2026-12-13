# todo-app

A small todo app built with Node.js and Express: a REST API under `/api/todos` and a Hebrew front end in `public/`, both served by `server.js`. Run it with `npm start` and open http://localhost:3000.

## Rules

- **Express only.** Don't add any other npm packages.
- **Changes are saved to `data/todos.json`.** `server.js` reads it once at startup into an array. After every successful POST, PATCH and DELETE it writes the whole array back to the file (`fs.promises.writeFile`, JSON indented with 2 spaces) and answers only after the write has finished, so a restart keeps the changes. Changes run one at a time, and the array in memory changes only once the write has succeeded: if the write fails, the answer is 500 and nothing changes.
- **The original mock data is in `data/todos.seed.json`.** Don't change that file. `npm run reset` copies it back over `data/todos.json`. Run it while the server is stopped (or restart the server right after), because a running server keeps its own copy in memory and its next change would overwrite the reset file.
- **Every answer is JSON with the right status code:** 200 OK, 201 created, 204 deleted (no body), 400 bad input, 404 not found, 500 server error. Errors always have the shape `{"error": "..."}`.
- All API routes are under `/api/todos`.
- **Filtering, sorting and paging happen on the server, through query parameters.** `GET /api/todos` with no query parameters returns the plain array of all todos. With any of `status` (`all`, `open`, `done`, `overdue`), `category` (`all` or a category), `q` (words that must all appear in the title), `sort` (`dueDate`, `priority`, `createdAt`), `order` (`asc`, `desc`; by default soonest due, highest priority, newest), `page` (default 1) and `pageSize` (default 10, at most 100), it returns one page: `{ total, all, done, page, pages, categories, items }` (matching todos, all todos, done todos among all of them, the page given, the number of pages, every category in the data, the todos of this page). A page past the end gives the last page. An invalid value gets 400. The logic is in `todo-query.js`, as pure functions; it's the only copy.
- A todo is overdue when it is not done and its `dueDate` is before today, with today taken as `new Date().toISOString().slice(0, 10)`.

## Front end

- `public/` is served with `express.static`. It's plain HTML, CSS and JavaScript (ES modules), with no framework and no build step.
- **The page still reaches the server only through `public/api.js`.** No other file calls `fetch`. `api.js` exports `getTodos`, `getTodoPage` (one page, with the query parameters above), `addTodo`, `updateTodo` and `deleteTodo`, which throw an Error when the response is not ok.
- `public/app.js` sends every change to the server and updates the list from the server's answer, never on its own. Every change in the toolbar or the pager sends one `getTodoPage` request (the search waits 300 ms after typing stops), and only the answer to the newest request is shown. The header's count (from `all` and `done`, for example "48 משימות · 16 הושלמו"), the "נמצאו … מתוך …" counter, the page numbers and the category choices come from that answer. After adding, changing or deleting a todo it asks for the current page again, which moves back one page if the current one became empty.
- `public/view.js` holds only display helpers, as pure functions that never send requests: the starting choices, the query for a page (`pageQuery`), the pager's page numbers and the overdue check for the red date and the "באיחור" badge (the same rule the server uses).
- The page is Hebrew and right-to-left (`lang="he"`, `dir="rtl"`). Colors are CSS variables in `public/style.css`. At a width of 360px the page must not scroll sideways.
