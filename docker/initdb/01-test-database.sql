-- Runs once, when Compose creates an empty data volume: the database that `pnpm test:integration` uses.
-- It inherits the cluster's C.UTF-8 collation (POSTGRES_INITDB_ARGS), like the main database.
create database shadowgraph_test;
