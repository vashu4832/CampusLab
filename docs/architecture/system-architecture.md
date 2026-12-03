# System architecture

The browser calls the Express API over the same origin through the development proxy. A process health check answers immediately. A readiness request queries the Institution table, pings Redis and authenticates to object storage. Dependency failures produce a generic HTTP 503.

PostgreSQL holds relational business data. Redis coordinates BullMQ jobs. MinIO stores artifacts in the planned upload workflow. Docker Compose binds development services to loopback and keeps data in named volumes. The three worker processes connect independently. Each accepts a ping on its own foundation queue so connectivity can be checked before introducing business jobs.

The initial schema introduces the institution identity before any tenant-owned records. Subsequent migrations must carry institution ownership through related resources and enforce consistent foreign keys. Membership and scoped permissions must precede the first protected business endpoint.
