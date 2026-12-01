# Playground 7 - Theory answers

## Task 1 – HTTP caching with ETags

Freshness lets a cache reuse a response without contacting the server. After it becomes stale, validation can send its ETag in `If-None-Match`. A matching ETag gives a bodyless 304, so the client can reuse its copy.

A private cache belongs to one client. A public response may also be reused by shared caches. `no-store` tells caches to avoid storing the response. `no-cache` allows storage but requires validation before reuse. `Vary` tells caches which request headers distinguish response variants, such as `Origin` for CORS.

- Cache first is closest to `max-age`, which allows immediate reuse while fresh.
- Network first has no exact header equivalent. `no-cache` makes reuse contact the server first, and a service worker can handle offline fallback.
- Stale-while-revalidate allows a cache to serve stale data briefly while checking for an update in the background.

[HTTP caching specification](https://www.rfc-editor.org/rfc/rfc9111.html)
