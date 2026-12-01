# Playground 7 - Theory answers

## Task 1 – HTTP caching with ETags

Freshness lets a cache reuse a response without contacting the server. After it becomes stale, validation can send its ETag in `If-None-Match`. A matching ETag gives a bodyless 304, so the client can reuse its copy.

A private cache belongs to one client. A public response may also be reused by shared caches. `no-store` tells caches to avoid storing the response. `no-cache` allows storage but requires validation before reuse. `Vary` tells caches which request headers distinguish response variants, such as `Origin` for CORS.

- Cache first is closest to `max-age`, which allows immediate reuse while fresh.
- Network first has no exact header equivalent. `no-cache` makes reuse contact the server first, and a service worker can handle offline fallback.
- Stale-while-revalidate allows a cache to serve stale data briefly while checking for an update in the background.

[HTTP caching specification](https://www.rfc-editor.org/rfc/rfc9111.html)

## Task 2 – Server-side caching

With cache-aside, the application checks the cache, loads on a miss, and stores the result. A read-through cache handles that loading itself through a configured loader.

TTL bounds how long a copy can stay stale. Event-based invalidation clears it soon after a known write. The seed sends a PostgreSQL notification after commit, and the 30-second TTL covers missed notifications. Coalescing prevents a stampede by sharing one pending load for the same key.

Redis helps when several API instances need one shared cache or when the cache needs more memory than one process can spare. Include the query and relevant scope in the key. If instances keep local copies too, send invalidation events to each instance. For shared loads, use distributed coordination if one load per instance is too much.

## Task 3 – Live comments

Polling sends requests on a timer. Long polling keeps each request open until there is an update or a timeout. SSE keeps one HTTP response open for server-to-browser events. WebSockets support messages in both directions. SSE fits comments because writes already use ordinary HTTP and browsers only need to receive updates.

Ordering per entity means updates for the same bear are delivered in the order the server publishes them. A slow client can fill a stream's write buffer. The API closes that stream so the browser can reconnect and replay recent events or request a fresh snapshot.

Each API instance has its own in-memory bus and replay history. A shared event transport would let both instances see each other's updates. After a restart, the browser fetches the latest comment list because the old event history is gone.

## Task 4 – Background jobs

The API saves the comment and queues moderation in one transaction. The user gets a response quickly and the worker can retry independently.

At-least-once delivery retries after failure, so a handler may run more than once. At-most-once delivery avoids repeated delivery but may lose work after a crash. This queue retries up to three attempts and keeps exhausted jobs for inspection.

`SKIP LOCKED` lets workers claim other jobs while one row is locked. The visibility timeout is the lease period during which a claimed job stays unavailable to other workers. An expired lease can be reclaimed. The attempt number prevents an old worker from finalizing a newer claim.

A broker such as BullMQ or RabbitMQ makes sense when job traffic, routing, or queue-specific monitoring outgrows what the application database should handle.

## Task 5 – Idempotency

A request can commit and its response can be lost. The client cannot tell whether it should retry, so exactly-once delivery cannot be guaranteed end to end. An idempotency key lets the server recognize a retry and return the saved response. The key, comment, and moderation job commit together.

Repeated GET requests leave server state unchanged. Repeated DELETE requests leave the resource absent even if their status codes differ. A keyed POST adds similar retry safety for creating a comment.

Workers retry for the same reason. A completed job cannot apply its update again, and the moderation update also preserves an existing hide timestamp.
