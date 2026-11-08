# Playground 4 - Theory answers

## Task 1: Set up the API workspace

Node uses an **event loop** to handle many requests without creating a new thread for each one. It runs JavaScript tasks one after another on the main thread.

A slow synchronous task blocks that thread. While it is running, Node cannot handle another request, timer, or callback. This means one expensive loop or synchronous file operation can delay every user.

Async I/O works differently. Node starts the operation, such as reading a file or waiting for a database, and continues handling other requests. When the operation finishes, its callback is placed back in the event loop. Async I/O does not make the external operation faster; it keeps the server free while waiting.

A **health endpoint** is a small route that reports whether the service is running. Our `GET /health` returns the status, API version, and process uptime. Docker, deployment platforms, load balancers, monitoring systems, and developers can call it. They use it to decide whether the service should receive traffic or needs to be restarted.

## Task 2: Move the Wikipedia call behind a BFF

A **Backend for Frontend**, or BFF, is a backend made for the needs of one frontend. The browser calls our API, and our API calls Wikipedia.

The BFF changes several responsibilities:

- **Data shape:** Wikipedia data is complex. The BFF converts it into simple bear objects that the React app needs.
- **Secrets:** API keys can stay on the server instead of being included in browser code. This project does not need a Wikipedia key, but the BFF is the correct place for one.
- **Headers:** The server sends the required Wikimedia `User-Agent`. The browser does not need to know about it.
- **CORS:** The browser calls our own `/api` route. Only the server talks to Wikipedia, so Wikipedia's CORS rules are no longer a frontend problem.
- **Failures:** The BFF translates an upstream failure into a clear `502` response, or `504` when Wikipedia times out.

Returning an empty list with `200 OK` after an upstream failure is misleading. It says the request succeeded and there are no bears. The UI cannot tell the difference between a real empty result and a broken upstream service. A `502` clearly says our server could not get a valid response from Wikipedia, so the frontend can show an error and allow retrying.
