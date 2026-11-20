# Playground 5 - Theory answers

## Task 1: Add PostgreSQL to the stack

**Liveness** checks whether the API process is running. A platform uses it to decide whether to restart the container. Our `/health` route does not contact the database.

**Readiness** checks whether the API can handle requests. A load balancer or container platform uses it to decide whether to send traffic. Our `/health/ready` runs `SELECT 1`, so it returns `503` when PostgreSQL is unavailable.

A readiness check should contain only required dependencies. If it checks optional or slow services, one small failure can remove a healthy API from service and cause a bigger outage.

A connection pool reuses database connections. Opening a connection for every HTTP request is slow and can overload PostgreSQL. Pool size is limited by the database connection limit, the number of API instances, and how many concurrent queries the application needs. Our default maximum is 10 connections per API instance.

## Task 2: Model bears and comments

Migrations are versioned SQL files. They make the same database change in development, testing, and production. Creating tables in application startup code hides the database history and can cause multiple API instances to change the schema at the same time.

**Forward-only** means an applied migration is not edited. If it has a mistake, we add a new migration that fixes it. When two branches both create migration `0003`, their order and starting schema are unclear after merging. One branch must regenerate or rename its migration so the history stays linear.

A **natural key** already has meaning in the data. The bear slug is stable and readable, so it works as the bear ID. A **surrogate key** is generated only as an identifier. Comments use UUIDs because their text and author are not unique or stable. Surrogate keys are better when no reliable natural key exists or when the real value may change.

## Task 3: Introduce a repository layer

A repository hides how data is stored. Routes call methods such as `getBear`, `list`, or `create`; they do not contain SQL or Drizzle code. This makes the routes easier to test with memory repositories and allows the database implementation to change without changing HTTP code.

The cost is extra interfaces, classes, and mapping between database rows and API objects. A repository can also hide useful database features if its methods are too general.

The **N+1 problem** happens if we load all bears with one query and then run one comments query for every bear. Eight bears would cause nine queries. More bears produce more queries and more database round trips. `listForBears` accepts all bear IDs and the Drizzle repository uses one `WHERE bear_id IN (...)` query, so loading bears and their comments takes two queries instead of N+1.

## Task 4: Pagination, filtering and an index

Offset pagination must scan and discard earlier rows, so large offsets get slower. It also uses row positions. If a new comment is inserted or one is deleted between requests, rows shift and a client can skip or receive a comment twice.

A cursor remembers the last `(created_at, id)` pair. The next query asks for rows after that exact pair. The UUID breaks ties when comments have the same time. Inserts before the cursor do not move it, so pages stay stable.

A **B-tree index** stores sorted values and lets PostgreSQL find a range without scanning the whole table. Column order matters: `(bear_id, created_at, id)` first selects one bear, then follows comments in time and ID order. A different first column may not support this query efficiently.

On a small table, reading all rows can be cheaper than opening and following an index. PostgreSQL estimates both costs and may correctly choose a sequential scan even when an index exists.

## Task 5: Transactions and the lost update

**ACID** means:

- **Atomicity:** a transaction fully succeeds or fully rolls back.
- **Consistency:** database constraints remain valid.
- **Isolation:** concurrent transactions do not see unfinished changes as if they were committed.
- **Durability:** committed changes survive a crash.

A **lost update** happens when two requests read the same count, both calculate `count + 1`, and both store the same result. One increment overwrites the other. In our test, the naive version stored 11 after 50 requests.

PostgreSQL's default **read committed** isolation prevents dirty reads. Each statement sees data committed before that statement starts. It does not keep one fixed snapshot for the whole transaction and does not automatically prevent a read–modify–write lost update.

**Pessimistic locking** uses `FOR UPDATE` and makes other writers wait. It is clear and safe but long transactions reduce concurrency and can deadlock. **Atomic updates** such as `SET count = count + 1` are shorter and ideal for simple counters. **Optimistic concurrency** stores a version and updates only if the version is unchanged; conflicts retry or fail. It avoids waiting when conflicts are rare but needs retry logic.
