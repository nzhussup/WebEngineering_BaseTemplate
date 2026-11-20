# Playground 5 - Theory answers

## Task 1: Add PostgreSQL to the stack

**Liveness** checks whether the API process is running. A platform uses it to decide whether to restart the container. Our `/health` route does not contact the database.

**Readiness** checks whether the API can handle requests. A load balancer or container platform uses it to decide whether to send traffic. Our `/health/ready` runs `SELECT 1`, so it returns `503` when PostgreSQL is unavailable.

A readiness check should contain only required dependencies. If it checks optional or slow services, one small failure can remove a healthy API from service and cause a bigger outage.

A connection pool reuses database connections. Opening a connection for every HTTP request is slow and can overload PostgreSQL. Pool size is limited by the database connection limit, the number of API instances, and how many concurrent queries the application needs. Our default maximum is 10 connections per API instance.
