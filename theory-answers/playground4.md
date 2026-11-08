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

## Task 3: Design the comments API

- A **safe** method should only read data. `GET` is safe because it does not intentionally change comments.
- An **idempotent** method has the same final result when repeated. `DELETE` is idempotent because deleting the same comment again still leaves it deleted. The second response may be `404`, but the server state is still the same.
- A **cacheable** response may be stored and reused. `GET` responses are commonly cacheable when their cache headers allow it. Responses to methods that change data usually are not cached.

`POST` is used for creating a comment because the client sends the comment data and the server creates a new resource with a new UUID. Repeating the same `POST` can create another comment, so POST is not idempotent.

This matters when a response is lost. The server may create the comment, but the client only sees a timeout. If the client retries the POST, the API may create a duplicate. A production API can prevent this with an idempotency key or a client-generated unique ID. Our current API does not yet have that protection, so clients should not retry a timed-out POST automatically.

## Task 4: One error format for everything

One error contract means every endpoint returns errors in the same shape. The frontend needs one parser instead of special code for validation, missing resources, upstream failures, and server bugs. It also makes the API easier to document, test, and monitor.

Our API uses RFC 9457 Problem Details with these common fields:

- `type`: identifies the kind of problem
- `title`: short category name
- `status`: HTTP status code
- `detail`: safe explanation for the user
- `instance`: identifies this specific failed request
- `errors`: field-level validation messages when relevant

An error response must never expose stack traces, source paths, SQL, database details, environment variables, credentials, tokens, or other internal data. Unexpected errors return a general message. The full error stays in server logs.

Every request gets an `x-request-id`. The API accepts the incoming value or generates one. The same ID is returned in the response, included in the problem's `instance`, and attached to the log line. A user can report the ID, and a developer can search the logs for the exact failed request without exposing internal details to the user.

## Task 5: CORS and the API contract

CORS is enforced by the **browser**. The server only sends headers that say which origins are allowed. Tools such as curl and server-to-server requests do not enforce CORS.

A **simple request** uses a safe-listed method, header, and content type. The browser sends it directly and checks the CORS headers on the response. A **preflighted request** starts with an `OPTIONS` request. The browser asks whether the real method and headers are allowed. `DELETE` needs a preflight. A POST with `Content-Type: application/json` also needs one because JSON is not a simple content type.

`Access-Control-Allow-Origin: *` cannot be used with credentials. Credentials may include cookies or HTTP authentication belonging to a user. Allowing every website to read credentialed responses would be unsafe, so the browser requires the server to return one specific allowed origin.

A BFF removes most CORS problems because the frontend and BFF normally use the same origin. Vite or nginx forwards `/api` to the backend, but the browser sees one website. The BFF's request to Wikipedia is server-to-server, so browser CORS rules do not apply.
