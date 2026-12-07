import type { FlowData } from "./flow-data";

/**
 * Request-flow scenarios for the database week. Every plan, count, timing and log line is real:
 * PostgreSQL 18.7 (postgres:18-alpine) in Docker Desktop 4.94 on a Windows laptop, December 2026,
 * with a table of 1,000,000 orders (7,470 pages of 8 KB) and 50,000 customers.
 */

/* ------------------------------------------------------------------ one SELECT */

export const QUERY: FlowData = {
  title: "One SELECT, from your app to the pages and back",
  sub: "PostgreSQL 18.7 · orders: 1,000,000 rows in 7,470 pages · no index on customer_id",
  logTitle: "What Postgres reported",
  actors: [
    { id: "app", label: "Your app", sub: "node-postgres", icon: "server" },
    { id: "backend", label: "Backend process", sub: "one per connection", icon: "database" },
    { id: "buffers", label: "Shared buffers", sub: "128 MB page cache", icon: "memory" },
    { id: "disk", label: "Table file", sub: "orders: 7,470 pages", icon: "disk" },
  ],
  scenarios: [
    {
      id: "cold",
      label: "First run",
      intro:
        "Postgres was just restarted, so its cache is empty. One customer has 17 orders. Watch how much work it takes to find them when nothing points to them.",
      steps: [
        {
          title: "The query arrives at its own process",
          caption:
            "Postgres starts a separate process for every connection, and that process does everything for every query sent on it. The query arrives as plain text.",
          msgs: [{ from: "app", to: "backend", label: "SELECT … WHERE customer_id = 4242" }],
          badges: { backend: { text: "PID 125" } },
          log: ["$ ps -o pid,args   # inside the container", "125 postgres: postgres shop 127.0.0.1(38300) SELECT"],
        },
        {
          title: "Parse: is this valid SQL?",
          caption:
            "The parser checks only the grammar: keywords, commas, brackets. It doesn't know your tables yet. A typo stops the query right here, before a single page is read.",
          msgs: [{ from: "backend", to: "backend", label: "parse" }],
          log: ["# grammar OK. A typo would stop here:", 'ERROR:  syntax error at or near "SELEC"', 'ERROR:  syntax error at or near "order"   # FROM order: ORDER is a keyword'],
        },
        {
          title: "Analyze: do these names exist?",
          caption:
            "Now every name is looked up in Postgres's own catalog: `orders` is a table, `customer_id` is an integer column. A misspelled column fails here, often with a hint.",
          msgs: [{ from: "backend", to: "backend", label: "look up names" }],
          log: ["# orders → a table; customer_id → integer. A wrong name stops here:", 'ERROR:  column "idd" does not exist', 'HINT:  Perhaps you meant to reference the column "orders.id".'],
        },
        {
          title: "Plan: guess the rows, pick a way",
          caption:
            "The planner reads its statistics: about 1,000,000 rows in 7,470 pages, 48,048 different customers. So it expects about 21 rows. With no index on `customer_id`, the only way is to read every page, so it splits the job between itself and two helper processes.",
          msgs: [{ from: "backend", to: "backend", label: "plan: expect 21 rows" }],
          badges: { backend: { text: "Parallel Seq Scan · 2 workers" } },
          log: ["Gather  (cost=1000.00..13680.43 rows=21 width=22)", "  Workers Planned: 2", "  ->  Parallel Seq Scan on orders  (cost=0.00..12678.33 rows=9 width=22)", "        Filter: (customer_id = 4242)"],
        },
        {
          title: "Execute: ask for every page",
          caption:
            "The executor asks the cache for each page. After the restart it was empty, so every page had to come from outside Postgres: 7,470 reads, 58 MB.",
          msgs: [
            { from: "backend", to: "buffers", label: "pages 0 … 7469?" },
            { from: "buffers", to: "disk", label: "miss: read 7,470 pages", tone: "warn" },
            { from: "disk", to: "buffers", label: "58 MB" },
          ],
          badges: { buffers: { text: "hit 0 · read 7,470", tone: "warn" } },
          log: ["Buffers: shared read=7470"],
        },
        {
          title: "Check every row, keep 17",
          caption:
            "Each of the three processes checks about a third of the million rows against the WHERE clause and throws away the rest: 999,983 rows read for nothing. The 17 that match go back to your app, in whatever order the three processes found them.",
          msgs: [{ from: "backend", to: "app", label: "17 rows", tone: "ok" }],
          badges: { backend: { text: "999,983 rows thrown away", tone: "warn" } },
          log: [
            "Gather  (… rows=21 …) (actual time=20.352..90.108 rows=17.00 loops=1)",
            "  ->  Parallel Seq Scan on orders (actual … rows=5.67 loops=3)",
            "        Rows Removed by Filter: 333328",
            "Execution Time: 90.147 ms",
          ],
          result: { ok: true, text: "17 rows · 7,470 pages read · 90 ms" },
        },
      ],
    },
    {
      id: "warm",
      label: "Run it again",
      intro: "The same query, straight after the first run. You'd expect every page to come from the cache now. Most of them didn't.",
      steps: [
        {
          title: "Same text, same plan",
          caption: "Nothing about the query changed, so the planner makes the same choice: read every page, in three processes.",
          msgs: [
            { from: "app", to: "backend", label: "SELECT … WHERE customer_id = 4242" },
            { from: "backend", to: "backend", label: "plan: Parallel Seq Scan" },
          ],
        },
        {
          title: "Only 282 pages were in the cache",
          caption:
            "A table bigger than a quarter of the cache is scanned through a small ring of buffers that keeps getting reused, so one scan can't push everything else out of the cache. After two full scans, only 564 of the table's 7,470 pages were cached. The run was still faster, 57 ms, because the operating system had kept its own copy of the file in memory.",
          msgs: [
            { from: "backend", to: "buffers", label: "pages 0 … 7469?" },
            { from: "buffers", to: "disk", label: "read 7,188", tone: "warn" },
            { from: "buffers", to: "backend", label: "hit 282", tone: "ok" },
          ],
          badges: { buffers: { text: "hit 282 · read 7,188", tone: "warn" } },
          log: ["Buffers: shared hit=282 read=7188", "Execution Time: 56.930 ms", "# pages of orders in shared buffers afterwards: 564"],
        },
        {
          title: "Load the whole table into the cache",
          caption:
            "`pg_prewarm('orders')` reads every page into shared buffers. Now the scan is all hits. On our laptop it wasn't any faster, because the reads had come from the operating system's memory anyway. On a server where the table isn't in any memory, each read is a trip to the disk, and that's where hits pay off.",
          msgs: [
            { from: "backend", to: "buffers", label: "pages 0 … 7469?" },
            { from: "buffers", to: "backend", label: "hit 7,470", tone: "ok" },
          ],
          badges: { buffers: { text: "hit 7,470 · read 0", tone: "ok" } },
          log: ["SELECT pg_prewarm('orders');   -- 7470", "Buffers: shared hit=7470"],
          result: { ok: true, text: "every page from the cache, still every page read" },
        },
      ],
    },
    {
      id: "limit",
      label: "LIMIT vs ORDER BY",
      intro: "Two queries that both return 10 rows. One reads 3 pages, the other reads all 7,470.",
      steps: [
        {
          title: "LIMIT 10: stop after ten rows",
          caption:
            "The executor pulls rows one at a time from the bottom of the plan. Limit simply stops pulling after the tenth row, so the scan stops too, three pages in.",
          msgs: [
            { from: "app", to: "backend", label: "SELECT * FROM orders LIMIT 10" },
            { from: "backend", to: "buffers", label: "pages 0, 1, 2" },
            { from: "backend", to: "app", label: "10 rows", tone: "ok" },
          ],
          badges: { buffers: { text: "read 3" } },
          log: ["Limit  (actual time=0.810..0.919 rows=10.00 loops=1)", "  Buffers: shared read=3", "  ->  Seq Scan on orders (actual … rows=10.00 loops=1)", "Execution Time: 1.364 ms"],
          result: { ok: true, text: "10 rows · 3 pages · 1.4 ms" },
        },
        {
          title: "ORDER BY amount DESC LIMIT 10: read everything first",
          caption:
            "The ten biggest amounts could be on any page, so Postgres can't return the first row until it has seen every row. It keeps only the best ten while it reads (a top-N heapsort in 25 kB of memory), but it still reads all 7,470 pages.",
          msgs: [
            { from: "app", to: "backend", label: "… ORDER BY amount DESC LIMIT 10" },
            { from: "backend", to: "buffers", label: "pages 0 … 7469", tone: "warn" },
            { from: "backend", to: "app", label: "10 rows" },
          ],
          badges: { backend: { text: "top-N heapsort · 25 kB" }, buffers: { text: "all 7,470 pages", tone: "warn" } },
          log: ["Limit  (actual time=321.866..326.815 rows=10.00 loops=1)", "  ->  Gather Merge", "        ->  Sort", "              Sort Method: top-N heapsort  Memory: 25kB", "              ->  Parallel Seq Scan on orders (… loops=3)", "Execution Time: 327.708 ms"],
          result: { ok: false, text: "10 rows · 7,470 pages · 328 ms" },
        },
      ],
    },
    {
      id: "stats",
      label: "No statistics",
      intro:
        "A copy of the same million orders, loaded a moment ago and not analyzed yet. Same data, but the planner knows nothing about it, so it has to guess.",
      steps: [
        {
          title: "The planner guesses",
          caption:
            "With no statistics, Postgres guesses twice. From the file's size it reckons the table holds about 635,000 rows, and it assumes an equality condition matches half a percent of them. So it expects 3,175 paid orders: few enough that splitting the scan across parallel workers looks cheap.",
          msgs: [
            { from: "app", to: "backend", label: "SELECT * … WHERE status = 'paid'" },
            { from: "backend", to: "backend", label: "plan: expect 3,175 rows" },
          ],
          badges: { backend: { text: "no statistics yet", tone: "warn" } },
          log: ["# pg_class: relpages 0, reltuples -1 (never analyzed)", "Gather  (cost=1000.00..12094.53 rows=3175 width=68)", "  Workers Planned: 2"],
        },
        {
          title: "899,674 rows show up",
          caption:
            "Nine in ten orders are paid. Every one of those 899,674 rows has to travel from the helper processes back through the Gather step to the one process that answers your app. The plan was built for 3,175.",
          msgs: [
            { from: "backend", to: "buffers", label: "pages 0 … 7469" },
            { from: "backend", to: "app", label: "899,674 rows", tone: "warn" },
          ],
          badges: { backend: { text: "estimate 3,175 · actual 899,674", tone: "bad" } },
          log: ["Gather  (… rows=3175 …) (actual … rows=899674.00 loops=1)", "Execution Time: 305.521 ms"],
        },
        {
          title: "ANALYZE, and the plan changes",
          caption:
            "`ANALYZE` samples the table and stores real statistics. Now the planner expects 898,267 rows and skips the parallel workers, since shipping that many rows between processes costs more than it saves.",
          msgs: [
            { from: "backend", to: "backend", label: "ANALYZE orders_import" },
            { from: "backend", to: "backend", label: "plan: expect 898,267 rows" },
            { from: "backend", to: "app", label: "899,674 rows", tone: "ok" },
          ],
          badges: { backend: { text: "Seq Scan, no workers", tone: "ok" } },
          log: ["Seq Scan on orders_import  (cost=0.00..19970.00 rows=898267 width=31)", "  (actual time=0.021..168.488 rows=899674.00 loops=1)", "Execution Time: 220.064 ms"],
          result: { ok: true, text: "a good guess, a better plan: 306 → 220 ms" },
        },
      ],
    },
  ],
};

/* ------------------------------------------------------------------ two requests, one row */

const A_SEL = "A: SELECT balance FROM accounts WHERE id = 1  → 1000.00";
const B_SEL = "B: SELECT balance FROM accounts WHERE id = 1  → 1000.00";

export const SAME_ROW: FlowData = {
  title: "Two withdrawals from one account",
  sub: "PostgreSQL 18.7 · accounts: id 1, balance 1000.00 · node-postgres 8.23, two connections",
  logTitle: "What each connection got back",
  actors: [
    { id: "a", label: "Request A", sub: "withdraw 100", icon: "server" },
    { id: "db", label: "Postgres", sub: "accounts, row id 1", icon: "database" },
    { id: "b", label: "Request B", sub: "withdraw 200", icon: "server" },
  ],
  scenarios: [
    {
      id: "rmw",
      label: "Read, then write",
      intro:
        "A takes 100 and B takes 200 from an account holding 1,000. Each reads the balance, works out the new one in app code, and writes it back. Both run inside BEGIN … COMMIT, at Postgres's default isolation level. The right answer is 700.",
      steps: [
        {
          title: "A reads the balance",
          caption: "A plain SELECT. It takes no lock and waits for nothing.",
          msgs: [
            { from: "a", to: "db", label: "SELECT balance" },
            { from: "db", to: "a", label: "1000.00" },
          ],
          badges: { a: { text: "has 1000 in memory" }, db: { text: "balance 1000" } },
          log: ["A: BEGIN", A_SEL],
        },
        {
          title: "B reads it too",
          caption: "Same row, same answer. Both requests now hold the same number, and neither knows the other exists.",
          msgs: [
            { from: "b", to: "db", label: "SELECT balance" },
            { from: "db", to: "b", label: "1000.00" },
          ],
          badges: { a: { text: "has 1000 in memory" }, db: { text: "balance 1000" }, b: { text: "has 1000 in memory" } },
          log: ["B: BEGIN", B_SEL],
        },
        {
          title: "A writes 900, and commits",
          caption: "1,000 − 100 = 900, worked out in A's code and sent as a plain value.",
          msgs: [{ from: "a", to: "db", label: "SET balance = 900 · COMMIT" }],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "balance 900" }, b: { text: "has 1000 in memory", tone: "warn" } },
          log: ["A: UPDATE accounts SET balance = $1 WHERE id = 1   -- $1 = 900   [UPDATE 1]", "A: COMMIT"],
        },
        {
          title: "B writes 800, and commits",
          caption:
            "B's 800 came from the 1,000 it read before A's write. To Postgres it's just a number: there's nothing to check it against. A's withdrawal is gone, and both requests told their users it worked.",
          msgs: [{ from: "b", to: "db", label: "SET balance = 800 · COMMIT", tone: "bad" }],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "balance 800", tone: "bad" }, b: { text: "done", tone: "ok" } },
          log: ["B: UPDATE accounts SET balance = $1 WHERE id = 1   -- $1 = 800   [UPDATE 1]", "B: COMMIT", "after: SELECT balance FROM accounts WHERE id = 1  → 800.00"],
          result: { ok: false, text: "800, not 700 · no error anywhere" },
        },
      ],
    },
    {
      id: "atomic",
      label: "balance = balance − x",
      intro:
        "The same two withdrawals, with the subtraction inside the UPDATE itself. This time A hasn't committed yet when B's UPDATE arrives.",
      steps: [
        {
          title: "A updates the row, and holds it",
          caption:
            "A's UPDATE writes a new version of the row, 900, that only A can see until it commits. Until then, A's transaction holds the row: nobody else may change it.",
          msgs: [{ from: "a", to: "db", label: "SET balance = balance − 100" }],
          badges: { a: { text: "idle in transaction" }, db: { text: "900, not committed · held by A", tone: "warn" } },
          log: ["A: BEGIN", "A: UPDATE accounts SET balance = balance - 100 WHERE id = 1   [UPDATE 1] 4.6 ms"],
        },
        {
          title: "B's UPDATE has to wait",
          caption:
            "Two writers can't change one row at once. B waits for A's transaction to finish. `pg_stat_activity` shows it: B is waiting on a lock, and `pg_blocking_pids` names A's process.",
          msgs: [{ from: "b", to: "db", label: "SET balance = balance − 200", tone: "warn" }],
          badges: { a: { text: "idle in transaction" }, db: { text: "held by A", tone: "warn" }, b: { text: "waiting", tone: "warn" } },
          log: [
            "watch: pid 280  A  idle in transaction  Client: ClientRead",
            "watch: pid 281  B  active  Lock: transactionid  blocked_by {280}",
          ],
        },
        {
          title: "A commits, and B carries on from 900",
          caption:
            "The moment A commits, B's UPDATE goes ahead, on the row's newest version: 900 − 200 = 700. B waited two seconds and got the right answer, because the arithmetic happened after the wait, inside Postgres.",
          msgs: [
            { from: "a", to: "db", label: "COMMIT" },
            { from: "db", to: "b", label: "row is now 900" },
          ],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "balance 700", tone: "ok" }, b: { text: "done", tone: "ok" } },
          log: ["A: COMMIT", "B: UPDATE accounts SET balance = balance - 200 WHERE id = 1   [UPDATE 1] 2053.9 ms", "after: SELECT balance FROM accounts WHERE id = 1  → 700.00"],
          result: { ok: true, text: "700 · B waited 2.05 s" },
        },
      ],
    },
    {
      id: "for-update",
      label: "SELECT … FOR UPDATE",
      intro:
        "Sometimes code really must read the balance and decide something before it writes. Then lock the row as you read it.",
      steps: [
        {
          title: "A reads, and locks the row",
          caption: "`FOR UPDATE` makes the SELECT take the same row lock an UPDATE would. A now owns the row until it commits or rolls back.",
          msgs: [
            { from: "a", to: "db", label: "SELECT balance … FOR UPDATE" },
            { from: "db", to: "a", label: "1000.00" },
          ],
          badges: { a: { text: "has 1000" }, db: { text: "locked by A", tone: "warn" } },
          log: ["A: BEGIN", "A: SELECT balance FROM accounts WHERE id = 1 FOR UPDATE  → 1000.00"],
        },
        {
          title: "B's read has to wait",
          caption: "B asks for the same lock, so even its SELECT waits. It can't read a number that's about to change.",
          msgs: [{ from: "b", to: "db", label: "SELECT balance … FOR UPDATE", tone: "warn" }],
          badges: { a: { text: "has 1000" }, db: { text: "locked by A", tone: "warn" }, b: { text: "waiting", tone: "warn" } },
          log: ["B: BEGIN", "B: SELECT balance FROM accounts WHERE id = 1 FOR UPDATE   … waiting"],
        },
        {
          title: "A writes 900 and commits; B gets 900",
          caption: "When A commits, B's SELECT returns, with the balance as it is now.",
          msgs: [
            { from: "a", to: "db", label: "SET balance = 900 · COMMIT" },
            { from: "db", to: "b", label: "900.00" },
          ],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "balance 900 · locked by B" }, b: { text: "has 900" } },
          log: ["A: UPDATE accounts SET balance = $1 WHERE id = 1   -- $1 = 900", "A: COMMIT", "B: SELECT balance FROM accounts WHERE id = 1 FOR UPDATE  → 900.00   1522.5 ms"],
        },
        {
          title: "B writes 700",
          caption: "B's code worked from the real balance, so its answer is right.",
          msgs: [{ from: "b", to: "db", label: "SET balance = 700 · COMMIT" }],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "balance 700", tone: "ok" }, b: { text: "done", tone: "ok" } },
          log: ["B: UPDATE accounts SET balance = $1 WHERE id = 1   -- $1 = 700", "B: COMMIT", "after: SELECT balance FROM accounts WHERE id = 1  → 700.00"],
          result: { ok: true, text: "700 · B waited 1.5 s" },
        },
      ],
    },
    {
      id: "repeatable",
      label: "Repeatable Read",
      intro:
        "Both transactions start with `BEGIN ISOLATION LEVEL REPEATABLE READ`: each sees the database as it was at its first query, for the whole transaction.",
      steps: [
        {
          title: "Both read 1,000",
          caption: "Each transaction takes its snapshot at its first query. From now on, neither sees anything the other commits.",
          msgs: [
            { from: "a", to: "db", label: "SELECT balance" },
            { from: "b", to: "db", label: "SELECT balance" },
          ],
          badges: { a: { text: "snapshot: 1000" }, db: { text: "balance 1000" }, b: { text: "snapshot: 1000" } },
          log: [A_SEL, B_SEL],
        },
        {
          title: "A subtracts 100, and commits",
          caption: "A changes the row and commits. B's snapshot still says 1,000.",
          msgs: [{ from: "a", to: "db", label: "SET balance = balance − 100 · COMMIT" }],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "balance 900" }, b: { text: "snapshot: 1000", tone: "warn" } },
          log: ["A: UPDATE accounts SET balance = balance - 100 WHERE id = 1   [UPDATE 1]", "A: COMMIT"],
        },
        {
          title: "B's UPDATE is refused",
          caption:
            "B tries to change a row that changed after its snapshot. Read Committed would quietly use the newer row; Repeatable Read refuses, because B's view of the data is out of date.",
          msgs: [
            { from: "b", to: "db", label: "SET balance = balance − 200" },
            { from: "db", to: "b", label: "ERROR 40001", tone: "bad" },
          ],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "balance 900" }, b: { text: "error", tone: "bad" } },
          log: ["B: UPDATE accounts SET balance = balance - 200 WHERE id = 1", "B! ERROR:  could not serialize access due to concurrent update   (SQLSTATE 40001)", "B: ROLLBACK"],
        },
        {
          title: "B starts over",
          caption: "The error means: run the whole transaction again. The retry gets a fresh snapshot, sees 900 and writes 700. The retry is your code's job.",
          msgs: [{ from: "b", to: "db", label: "retry: SELECT → 900 · UPDATE · COMMIT" }],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "balance 700", tone: "ok" }, b: { text: "done after 1 retry", tone: "ok" } },
          log: ["B: BEGIN ISOLATION LEVEL REPEATABLE READ", "B: SELECT balance FROM accounts WHERE id = 1  → 900.00", "B: UPDATE accounts SET balance = balance - 200 WHERE id = 1   [UPDATE 1]", "B: COMMIT", "after: SELECT balance FROM accounts WHERE id = 1  → 700.00"],
          result: { ok: true, text: "700 · one error, one retry" },
        },
      ],
    },
    {
      id: "last-seat",
      label: "The last seat",
      intro:
        "A show has 100 seats and 99 bookings. Two requests each count the bookings, see a free seat, and insert one. They insert different rows, so there's no row for a lock to protect.",
      steps: [
        {
          title: "Both count 99",
          caption: "Each request checks the rule in its own transaction: fewer than 100 booked, so book.",
          msgs: [
            { from: "a", to: "db", label: "SELECT count(*) → 99" },
            { from: "b", to: "db", label: "SELECT count(*) → 99" },
          ],
          badges: { a: { text: "99 < 100: book" }, db: { text: "99 booked" }, b: { text: "99 < 100: book" } },
          log: ['A: SELECT count(*) AS booked FROM bookings WHERE show_id = 1  → "99"', 'B: SELECT count(*) AS booked FROM bookings WHERE show_id = 1  → "99"'],
        },
        {
          title: "Read Committed or Repeatable Read: both get the seat",
          caption: "Two INSERTs of two new rows: nothing conflicts, nothing waits. Both commit. The rule each checked is broken by the two together.",
          msgs: [
            { from: "a", to: "db", label: "INSERT · COMMIT" },
            { from: "b", to: "db", label: "INSERT · COMMIT", tone: "bad" },
          ],
          badges: { a: { text: "booked", tone: "ok" }, db: { text: "101 booked", tone: "bad" }, b: { text: "booked", tone: "ok" } },
          log: ["A: INSERT INTO bookings (show_id, user_id) VALUES (1, 1001)   [INSERT 1]", "B: INSERT INTO bookings (show_id, user_id) VALUES (1, 1002)   [INSERT 1]", "A: COMMIT", "B: COMMIT", 'after: SELECT count(*) … → "101"   # the same with REPEATABLE READ'],
          result: { ok: false, text: "101 bookings for 100 seats" },
        },
        {
          title: "Serializable: the second COMMIT is refused",
          caption:
            "Serializable also tracks what each transaction read. A and B each read something the other then changed, so no one-at-a-time order could explain the result. Postgres cancels one of them, at COMMIT.",
          msgs: [
            { from: "a", to: "db", label: "INSERT · COMMIT" },
            { from: "b", to: "db", label: "INSERT · COMMIT" },
            { from: "db", to: "b", label: "ERROR 40001", tone: "bad" },
          ],
          badges: { a: { text: "booked", tone: "ok" }, db: { text: "100 booked", tone: "ok" }, b: { text: "error: retry", tone: "warn" } },
          log: [
            "B: COMMIT",
            "B! ERROR:  could not serialize access due to read/write dependencies among transactions   (SQLSTATE 40001)",
            "B! DETAIL:  Reason code: Canceled on identification as a pivot, during commit attempt.",
            "B! HINT:  The transaction might succeed if retried.",
            'after: SELECT count(*) … → "100"',
          ],
          result: { ok: true, text: "100 bookings · B must retry" },
        },
      ],
    },
  ],
};

/* ------------------------------------------------------------------ waiting for locks */

export const LOCKS: FlowData = {
  title: "Who is waiting for whom",
  sub: "PostgreSQL 18.7 · deadlock_timeout = 1s · node-postgres, one connection per session",
  logTitle: "pg_stat_activity, pg_locks and the errors",
  actors: [
    { id: "a", label: "First session", sub: "got there first", icon: "server" },
    { id: "db", label: "Postgres", sub: "locks and their queues", icon: "lock" },
    { id: "b", label: "Second session", sub: "waits for the first", icon: "server" },
    { id: "c", label: "Everyone else", sub: "waits in line", icon: "server" },
  ],
  scenarios: [
    {
      id: "forgotten",
      label: "A forgotten transaction",
      intro:
        "The first session updates account 1 and then does nothing: its code is waiting on something else, or forgot to commit on an error path. Two more requests want to update the same row.",
      steps: [
        {
          title: "The first session updates a row, then goes quiet",
          caption:
            "Its UPDATE finished in 8 ms, but its transaction is still open, so it still holds the row. `pg_stat_activity` calls this state *idle in transaction*.",
          msgs: [{ from: "a", to: "db", label: "BEGIN · UPDATE … WHERE id = 1" }],
          badges: { a: { text: "idle in transaction", tone: "warn" }, db: { text: "row 1 held by pid 314", tone: "warn" } },
          log: ["A: BEGIN", "A: UPDATE accounts SET balance = balance - 10 WHERE id = 1   [UPDATE 1] 7.9 ms"],
        },
        {
          title: "The second session waits for the first",
          caption:
            "Its UPDATE needs the same row, so it waits for the first session's whole transaction to end: a lock on the transaction ID. `pg_blocking_pids` names the first session.",
          msgs: [{ from: "b", to: "db", label: "UPDATE … WHERE id = 1", tone: "warn" }],
          badges: { a: { text: "idle in transaction", tone: "warn" }, db: { text: "row 1 held by pid 314", tone: "warn" }, b: { text: "Lock: transactionid", tone: "warn" } },
          log: ["who: pid 314  A  idle in transaction  Client: ClientRead   blocked_by {}", "who: pid 315  B  active  Lock: transactionid   blocked_by {314}"],
        },
        {
          title: "Everyone else waits behind the second",
          caption:
            "A third UPDATE of the same row queues behind the second one, so `pg_blocking_pids` names the *second* session, not the one that's really responsible. Follow the chain until you reach a session that isn't waiting for anything.",
          msgs: [{ from: "c", to: "db", label: "UPDATE … WHERE id = 1", tone: "warn" }],
          badges: {
            a: { text: "idle in transaction", tone: "warn" },
            db: { text: "queue: 315, then 316", tone: "warn" },
            b: { text: "Lock: transactionid", tone: "warn" },
            c: { text: "Lock: tuple · blocked by 315", tone: "warn" },
          },
          log: ["who: pid 316  C  active  Lock: tuple   blocked_by {315}", "LOG:  process 315 still waiting for ShareLock on transaction 288354 after 1000.131 ms", "DETAIL:  Process holding the lock: 314. Wait queue: 315."],
        },
        {
          title: "End the root, and the line moves",
          caption:
            "`pg_terminate_backend(314)` closes the first session's connection and rolls its transaction back. The two waiting UPDATEs go through at once. The first session's app finds out on its next query: its connection is gone.",
          msgs: [
            { from: "db", to: "a", label: "FATAL: terminated", tone: "bad" },
            { from: "db", to: "b", label: "UPDATE 1" },
            { from: "db", to: "c", label: "UPDATE 1" },
          ],
          badges: { a: { text: "disconnected", tone: "bad" }, db: { text: "row 1 free" }, b: { text: "done after 2.07 s", tone: "ok" }, c: { text: "done after 1.77 s", tone: "ok" } },
          log: [
            "admin: SELECT pg_terminate_backend(314)  → true",
            "A! FATAL:  terminating connection due to administrator command",
            "B: UPDATE accounts SET balance = balance - 20 WHERE id = 1   [UPDATE 1] 2073.3 ms",
            "C: UPDATE accounts SET balance = balance - 30 WHERE id = 1   [UPDATE 1] 1765.4 ms",
          ],
          result: { ok: true, text: "the root was idle; the waiters were fine" },
        },
      ],
    },
    {
      id: "alter",
      label: "ALTER TABLE in the queue",
      intro:
        "The first session is a report: it counted the orders and left its transaction open. The second is a deploy's migration, adding a column. Everyone else is the app, looking up one order by its primary key.",
      steps: [
        {
          title: "A report holds a light lock on the table",
          caption: "Every query locks the tables it reads, in the lightest mode, AccessShareLock, until its transaction ends. It blocks almost nothing.",
          msgs: [{ from: "a", to: "db", label: "BEGIN · SELECT count(*) FROM orders" }],
          badges: { a: { text: "report · idle in transaction" }, db: { text: "orders: AccessShareLock (report)" } },
          log: ["report: BEGIN", "report: SELECT count(*) FROM orders  → 1000000"],
        },
        {
          title: "The migration needs the whole table",
          caption:
            "`ALTER TABLE … ADD COLUMN` takes AccessExclusiveLock, the one mode that conflicts with everything, even a plain read. So it waits for the report to finish.",
          msgs: [{ from: "b", to: "db", label: "ALTER TABLE orders ADD COLUMN note text", tone: "warn" }],
          badges: { a: { text: "report · idle in transaction" }, db: { text: "AccessExclusiveLock wanted", tone: "warn" }, b: { text: "waiting for the report", tone: "warn" } },
          log: ["who: pid 319  report     idle in transaction   blocked_by {}", "who: pid 320  migration  active  Lock: relation   blocked_by {319}"],
        },
        {
          title: "Every new query lines up behind the migration",
          caption:
            "The app's lookups don't conflict with the report at all, only with the ALTER waiting ahead of them. Postgres doesn't let them jump the queue. Five one-row lookups are now waiting for a report.",
          msgs: [{ from: "c", to: "db", label: "5 × SELECT … WHERE id = 42", tone: "bad" }],
          badges: {
            a: { text: "report · idle in transaction" },
            db: { text: "queue: ALTER, then 5 SELECTs", tone: "bad" },
            b: { text: "waiting for the report", tone: "warn" },
            c: { text: "5 waiting · blocked by 320", tone: "bad" },
          },
          log: [
            "locks: report     AccessShareLock      granted",
            "locks: app1–app5  AccessShareLock      waiting",
            "locks: migration  AccessExclusiveLock  waiting",
            "who: pid 321  app1  active  Lock: relation   blocked_by {320}",
          ],
        },
        {
          title: "The report ends; everything runs at once",
          caption:
            "The ALTER itself takes milliseconds. It spent 3 seconds getting its lock, and each primary-key lookup waited 2.57 seconds for it. At hundreds of requests a second, every one of them would have joined that line.",
          msgs: [
            { from: "a", to: "db", label: "COMMIT" },
            { from: "db", to: "b", label: "ALTER TABLE" },
            { from: "db", to: "c", label: "5 rows" },
          ],
          badges: { a: { text: "done" }, db: { text: "orders: free" }, b: { text: "3,072 ms, nearly all waiting", tone: "warn" }, c: { text: "2.57 s each", tone: "bad" } },
          log: ["report: COMMIT", "migration: ALTER TABLE orders ADD COLUMN note text   [ALTER] 3072.4 ms", "app1: SELECT id, amount FROM orders WHERE id = 42   [SELECT 1] 2570.7 ms"],
          result: { ok: false, text: "one-row lookups: 2.57 s each" },
        },
        {
          title: "The same migration with lock_timeout = '1s'",
          caption:
            "Now the ALTER gives up after one second instead of waiting as long as the report runs, and the lookups behind it go through. The migration fails, and is simply run again later. The app barely notices.",
          msgs: [
            { from: "db", to: "b", label: "ERROR: lock timeout", tone: "bad" },
            { from: "db", to: "c", label: "5 rows" },
          ],
          badges: { a: { text: "report · idle in transaction" }, db: { text: "AccessShareLock (report)" }, b: { text: "failed: retry later", tone: "warn" }, c: { text: "0.7 s each", tone: "ok" } },
          log: ["migration: SET lock_timeout = '1s'", "migration! ERROR:  canceling statement due to lock timeout   (SQLSTATE 55P03) after 1004.3 ms", "app1: SELECT id, amount FROM orders WHERE id = 42   [SELECT 1] 704.2 ms"],
          result: { ok: true, text: "the migration fails fast; the app keeps going" },
        },
      ],
    },
    {
      id: "deadlock",
      label: "Deadlock",
      intro:
        "Two transfers at once: the first moves 100 from account 1 to account 2, the second moves 50 from account 2 to account 1. Each updates its source account first.",
      steps: [
        {
          title: "Each locks its first row",
          caption: "Both UPDATEs succeed: the first session holds account 1, the second holds account 2.",
          msgs: [
            { from: "a", to: "db", label: "UPDATE … WHERE id = 1" },
            { from: "b", to: "db", label: "UPDATE … WHERE id = 2" },
          ],
          badges: { a: { text: "holds account 1" }, db: { text: "1 → first · 2 → second" }, b: { text: "holds account 2" } },
          log: ["A: UPDATE accounts SET balance = balance - 100 WHERE id = 1   [UPDATE 1]", "B: UPDATE accounts SET balance = balance - 50 WHERE id = 2   [UPDATE 1]"],
        },
        {
          title: "Each wants the other's row",
          caption: "The first waits for account 2, held by the second. The second waits for account 1, held by the first. Neither can ever move: a deadlock.",
          msgs: [
            { from: "a", to: "db", label: "UPDATE … WHERE id = 2", tone: "warn" },
            { from: "b", to: "db", label: "UPDATE … WHERE id = 1", tone: "warn" },
          ],
          badges: { a: { text: "waits for second", tone: "warn" }, db: { text: "a cycle", tone: "bad" }, b: { text: "waits for first", tone: "warn" } },
          log: ["A: UPDATE accounts SET balance = balance + 100 WHERE id = 2   … waiting", "B: UPDATE accounts SET balance = balance + 50 WHERE id = 1   … waiting"],
        },
        {
          title: "After one second, Postgres breaks the cycle",
          caption:
            "Checking for cycles is expensive, so a waiting session only looks after `deadlock_timeout`, one second. It finds the cycle and cancels one transaction. The other gets its row and finishes.",
          msgs: [
            { from: "db", to: "a", label: "ERROR: deadlock detected", tone: "bad" },
            { from: "db", to: "b", label: "UPDATE 1" },
          ],
          badges: { a: { text: "rolled back: retry", tone: "bad" }, db: { text: "cycle broken" }, b: { text: "done", tone: "ok" } },
          log: [
            "A! ERROR:  deadlock detected   (SQLSTATE 40P01) after 1003.6 ms",
            "A! DETAIL:  Process 330 waits for ShareLock on transaction 288366; blocked by process 331.",
            "            Process 331 waits for ShareLock on transaction 288365; blocked by process 330.",
            "B: UPDATE accounts SET balance = balance + 50 WHERE id = 1   [UPDATE 1] 799.6 ms",
            "A: COMMIT   [ROLLBACK]",
          ],
          result: { ok: false, text: "one transfer cancelled: the app must retry it" },
        },
        {
          title: "The fix: always lock in the same order",
          caption:
            "Both transfers first lock both accounts with `SELECT … ORDER BY id FOR UPDATE`. Whoever comes second waits at the first row instead of grabbing the other one. No cycle can form.",
          msgs: [
            { from: "a", to: "db", label: "FOR UPDATE: 1, then 2 · transfer · COMMIT" },
            { from: "b", to: "db", label: "FOR UPDATE: 1, then 2 (waits)" },
          ],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "950 · 550", tone: "ok" }, b: { text: "waited 0.5 s, done", tone: "ok" } },
          log: ["A: SELECT id FROM accounts WHERE id IN (1, 2) ORDER BY id FOR UPDATE", "B: SELECT id FROM accounts WHERE id IN (1, 2) ORDER BY id FOR UPDATE   … 515.5 ms", "after: account 1 = 950.00, account 2 = 550.00"],
          result: { ok: true, text: "both transfers applied, no deadlock" },
        },
      ],
    },
  ],
};

/* ------------------------------------------------------------------ a primary and its replica */

const OLD = "'Asha'";
const NEW = "'Asha 1'";

export const REPLICA: FlowData = {
  title: "One save, two databases",
  sub: "PostgreSQL 18.7 primary and streaming replica in Docker · node-postgres · reads sent to the replica",
  logTitle: "What the app and the databases said",
  actors: [
    { id: "app", label: "Your app", sub: "writes to the primary, reads from the replica", icon: "server" },
    { id: "primary", label: "Primary", sub: "takes every write", icon: "database" },
    { id: "replica", label: "Replica", sub: "replays the primary's log", icon: "replica" },
    { id: "you", label: "You", sub: "psql: reports, admin", icon: "terminal" },
  ],
  scenarios: [
    {
      id: "stale",
      label: "Read right after a save",
      intro:
        "The app sends writes to the primary and reads to the replica, which takes load off the primary. A user changes their name, and the page reloads straight away.",
      steps: [
        {
          title: "The save goes to the primary",
          caption:
            "The primary writes the change to its write-ahead log, flushes it at COMMIT and answers `UPDATE 1`. As far as the app knows, the save is done. The primary doesn't wait for the replica: replication is asynchronous by default.",
          msgs: [
            { from: "app", to: "primary", label: `UPDATE profiles SET name = ${NEW}` },
            { from: "primary", to: "app", label: "UPDATE 1 · 5.3 ms" },
          ],
          badges: { primary: { text: `name = ${NEW}` }, replica: { text: `name = ${OLD}`, tone: "muted" } },
          log: ["app → primary: UPDATE profiles SET name = $1 WHERE id = 1   [UPDATE 1]", "# median save (UPDATE + COMMIT): 5.3 ms"],
        },
        {
          title: "The page reads from the replica, too soon",
          caption:
            "The page reloads and reads the profile from the replica. The replica hasn't replayed the change yet, so it answers with the name it has: the old one. Nothing failed, and no log anywhere says so.",
          msgs: [
            { from: "app", to: "replica", label: "SELECT name FROM profiles WHERE id = 1" },
            { from: "replica", to: "app", label: OLD, tone: "bad" },
          ],
          badges: { primary: { text: `name = ${NEW}` }, replica: { text: `name = ${OLD}`, tone: "bad" }, app: { text: "shows the old name", tone: "bad" } },
          log: [`app → replica: SELECT name FROM profiles WHERE id = 1  → ${OLD}`],
        },
        {
          title: "The log arrives, and the replica replays it",
          caption:
            "The primary streams its log to the replica, which writes it to its own disk and replays it, the same way crash recovery does. Only then can a query on the replica see the new name: 3.6 ms after the save, this time.",
          msgs: [
            { from: "primary", to: "replica", label: "WAL: the UPDATE and its COMMIT" },
            { from: "replica", to: "replica", label: "replay" },
            { from: "replica", to: "app", label: NEW, tone: "ok" },
          ],
          badges: { primary: { text: `name = ${NEW}` }, replica: { text: `name = ${NEW}`, tone: "ok" } },
          log: [`example: saved ${NEW}, replica said ${OLD}, new name visible after 3.6 ms (1 more reads)`],
        },
        {
          title: "It happens almost every time",
          caption:
            "We saved 1,000 times and read each save back at once. 958 reads returned the old name, and the replica caught up a median of 4.2 ms later. That's one laptop with idle databases. Across a real network, or under load, the gap is wider.",
          badges: { app: { text: "958 of 1,000 reads: old name", tone: "bad" } },
          log: [
            "reads that returned the OLD name: 958 of 1000",
            "  among those, new name visible after: median 4.2 ms, max 21.3 ms",
            "saves: 1000, rowCount always 1: true",
            "median save (UPDATE + COMMIT): 5.3 ms",
          ],
          result: { ok: false, text: "958 of 1,000 reads showed the old name" },
        },
      ],
    },
    {
      id: "report",
      label: "A long report",
      intro:
        "You run a 40-second report on the replica: that's what replicas are often for. Meanwhile the primary does ordinary work: an UPDATE, and a VACUUM that cleans up the old row version it left behind.",
      steps: [
        {
          title: "A report starts on the replica",
          caption: "The report's query keeps seeing the database as it was when it started, until it ends. So the rows it might read must stay where they are.",
          msgs: [{ from: "you", to: "replica", label: "a 40-second report" }],
          badges: { replica: { text: "report running" }, you: { text: "report running" } },
          log: ["you → replica: SELECT (SELECT count(*) FROM accounts) AS accounts, pg_sleep(40)"],
        },
        {
          title: "VACUUM on the primary removes old row versions",
          caption:
            "The primary doesn't know about the report. Its VACUUM removes old row versions, and the log record for that reaches the replica. Replaying it would delete rows the report might still need, so replay stops and waits for the report.",
          msgs: [{ from: "primary", to: "replica", label: "WAL: remove 5 old row versions", tone: "warn" }],
          badges: { primary: { text: "VACUUM: 5 removed" }, replica: { text: "replay waiting for the report", tone: "warn" }, you: { text: "report running" } },
          log: [
            "replica: LOG:  recovery still waiting after 1030.149 ms: recovery conflict on snapshot",
            "replica: DETAIL:  Conflicting process: 100.",
            "# a second earlier, on the primary:",
            "primary: VACUUM (VERBOSE) accounts → tuples: 5 removed, 2 remain, 0 are dead but not yet removable",
          ],
        },
        {
          title: "Everything behind it waits too",
          caption:
            "Replay is one stream, applied in order: nothing after the cleanup can be applied until it is. A user saves a new name on the primary, and every read from the replica returns the old one. The lag the primary reports grows in jumps, each time the replica checks in.",
          msgs: [
            { from: "app", to: "primary", label: "UPDATE profiles SET name = …" },
            { from: "app", to: "replica", label: "SELECT name … (every 250 ms)" },
            { from: "replica", to: "app", label: "the old name", tone: "bad" },
          ],
          badges: { replica: { text: "replay paused · 46 kB waiting", tone: "bad" }, app: { text: "old name, again and again", tone: "bad" }, you: { text: "report running" } },
          log: [
            " 4.1 s  replica still shows the old name · primary: replay_lag 347.698 ms, 46 kB not yet replayed",
            "14.3 s  replica still shows the old name · primary: replay_lag 10.35 s, 46 kB not yet replayed",
            "29.6 s  replica still shows the old name · primary: replay_lag 22.97 s · replica's last replayed commit 27.1 s ago",
          ],
        },
        {
          title: "After 30 seconds, Postgres cancels the report",
          caption:
            "`max_standby_streaming_delay`, 30 s by default, is how long replay will wait. Then the replica cancels the report, replays everything queued behind the cleanup, and the new name appears: 31.14 s after the save. The report fails with SQLSTATE 40001, the same code as a serialization failure.",
          msgs: [
            { from: "replica", to: "you", label: "ERROR: conflict with recovery", tone: "bad" },
            { from: "replica", to: "app", label: "the new name", tone: "ok" },
          ],
          badges: { replica: { text: "caught up", tone: "ok" }, app: { text: "new name, 31.14 s late", tone: "warn" }, you: { text: "report cancelled at 32.7 s", tone: "bad" } },
          log: [
            "you! ERROR:  canceling statement due to conflict with recovery",
            "     DETAIL:  User query might have needed to see row versions that must be removed.",
            "replica: LOG:  recovery finished waiting after 31147.574 ms: recovery conflict on snapshot",
            "34.2 s  replica: shows the new name (31.14 s after the save)",
          ],
          result: { ok: false, text: "31 s of old data, and a cancelled report" },
        },
        {
          title: "The other choice: hot_standby_feedback",
          caption:
            "With `hot_standby_feedback = on`, the replica tells the primary the oldest row versions its queries still need, and VACUUM leaves them alone. Same test: the new name appeared 0.06 s after the save, and the report finished. The cost moves to the primary: dead rows it can't clean up while long reports run.",
          msgs: [
            { from: "replica", to: "primary", label: "feedback: xmin 290383" },
            { from: "replica", to: "app", label: "the new name · 0.06 s", tone: "ok" },
          ],
          badges: { primary: { text: "VACUUM: 0 removed, 1 dead kept", tone: "warn" }, replica: { text: "kept up", tone: "ok" }, you: { text: "report finished: 40.4 s", tone: "ok" } },
          log: [
            "primary: tuples: 0 removed, 3 remain, 1 are dead but not yet removable",
            "primary: pg_stat_replication.backend_xmin = 290383",
            " 2.1 s  replica: shows the new name (0.06 s after the save)",
            "40.8 s  report: finished normally after 40.4 s",
          ],
          result: { ok: true, text: "no stale reads; dead rows wait on the primary" },
        },
      ],
    },
    {
      id: "sync",
      label: "Synchronous commit",
      intro:
        "Make the primary wait for the replica before it confirms a COMMIT. `synchronous_standby_names = '*'` names the replica as synchronous; `synchronous_commit` says how far to wait.",
      steps: [
        {
          title: "on: wait until the replica has the log on disk",
          caption:
            "Every save now waits for the replica to write and flush the log: a median of 9.5 ms, against 5.3 ms. But on disk isn't replayed, and 2 reads in 1,000 still returned the old name.",
          msgs: [
            { from: "app", to: "primary", label: "UPDATE … · synchronous_commit = on" },
            { from: "replica", to: "primary", label: "flushed" },
            { from: "primary", to: "app", label: "UPDATE 1 · 9.5 ms" },
          ],
          badges: { primary: { text: "waits for the replica's flush" }, replica: { text: "flushed; replay a moment later", tone: "warn" } },
          log: ["reads that returned the OLD name: 2 of 1000", "median save (UPDATE + COMMIT): 9.5 ms", "synchronous_commit=on synchronous_standby_names='*'"],
        },
        {
          title: "remote_apply: wait until the replica has replayed it",
          caption:
            "Now COMMIT returns only once the replica has applied the change, so the read that follows sees it: 0 stale reads in 1,000, for about 4 ms more per save on this laptop. Between data centres, every save also waits for a network round trip.",
          msgs: [
            { from: "replica", to: "primary", label: "applied" },
            { from: "primary", to: "app", label: "UPDATE 1 · 9.3 ms" },
            { from: "replica", to: "app", label: "the new name", tone: "ok" },
          ],
          badges: { primary: { text: "waits for the replica's replay" }, replica: { text: "applied before COMMIT returns", tone: "ok" } },
          log: ["reads that returned the OLD name: 0 of 1000", "median save (UPDATE + COMMIT): 9.3 ms", "synchronous_commit=remote_apply synchronous_standby_names='*'"],
          result: { ok: true, text: "0 of 1,000 stale reads" },
        },
        {
          title: "The replica goes down. Every write stops",
          caption:
            "With one synchronous replica, and that replica gone, the primary can't confirm any COMMIT. The UPDATE waits on `SyncRep` for as long as the replica is away, and other sessions keep seeing the old name: the change isn't visible until the wait ends.",
          msgs: [
            { from: "app", to: "primary", label: "UPDATE profiles SET name = …", tone: "warn" },
            { from: "primary", to: "replica", label: "WAL: nobody there", tone: "bad" },
          ],
          badges: { primary: { text: "waiting for a replica that's gone", tone: "bad" }, replica: { text: "stopped", tone: "bad" }, app: { text: "UPDATE hangs", tone: "bad" } },
          log: [
            "who: pid 931  active  IPC: SyncRep  waiting 9.4 s   UPDATE profiles SET name = 'Asha (replica down)' WHERE id = 1",
            "another session: SELECT name FROM profiles WHERE id = 1  → 'Asha 1000' (the old name)",
          ],
        },
        {
          title: "Cancel it, and it was committed anyway",
          caption:
            "Cancelling only ends the wait. The transaction is already committed on the primary, just not on the replica, so the UPDATE returns with a warning, and the new name appears for everyone.",
          msgs: [
            { from: "you", to: "primary", label: "pg_cancel_backend(931)" },
            { from: "primary", to: "app", label: "WARNING · UPDATE 1", tone: "warn" },
          ],
          badges: { primary: { text: "committed locally only", tone: "warn" }, replica: { text: "stopped", tone: "bad" }, app: { text: "UPDATE 1, with a warning", tone: "warn" } },
          log: [
            "WARNING:  canceling wait for synchronous replication due to user request",
            "DETAIL:  The transaction has already committed locally, but might not have been replicated to the standby.",
            "UPDATE 1",
          ],
          result: { ok: false, text: "one synchronous replica down: no writes" },
        },
      ],
    },
    {
      id: "slot",
      label: "A forgotten slot",
      intro:
        "A replication slot makes the primary keep its log until the replica has received it, so a replica that falls behind can always catch up. Then the replica is switched off, and nobody removes its slot.",
      steps: [
        {
          title: "The replica reads through a slot",
          caption: "While the replica is connected, the slot keeps up with it and holds nothing back. The primary's log folder is under `max_wal_size`, 1 GB.",
          msgs: [{ from: "primary", to: "replica", label: "WAL, through slot replica_1" }],
          badges: { primary: { text: "slot: active · 0 bytes held" }, replica: { text: "streaming", tone: "ok" } },
          log: ["replica_1: active t · wal_status reserved · retained 0 bytes", "pg_wal on disk: 864.0M (54 segment files)"],
        },
        {
          title: "The replica is switched off. The slot stays",
          caption: "Nobody drops the slot, so the primary keeps every byte of log written from now on, in case the replica comes back.",
          msgs: [{ from: "primary", to: "replica", label: "WAL: nobody reading", tone: "bad" }],
          badges: { primary: { text: "slot: inactive", tone: "warn" }, replica: { text: "switched off", tone: "bad" } },
          log: ["replica_1: active f · wal_status reserved · retained 0 bytes"],
        },
        {
          title: "Two batch jobs later",
          caption:
            "A batch job writes 3 million rows, then runs again. The primary can't recycle any of the log, so `pg_wal` grows past `max_wal_size` and keeps growing: 3.6 GB after two runs. By default nothing limits it, until the disk is full.",
          msgs: [{ from: "app", to: "primary", label: "batch job: 3,000,000 rows" }],
          badges: { primary: { text: "pg_wal 3.6 GB and growing", tone: "bad" }, replica: { text: "switched off", tone: "bad" } },
          log: [
            "after job 1: replica_1: active f · wal_status extended · retained 1332 MB · pg_wal on disk: 1.3G (85 segment files)",
            "after job 2: replica_1: active f · wal_status extended · retained 3651 MB · pg_wal on disk: 3.6G (233 segment files)",
          ],
        },
        {
          title: "A limit: max_slot_wal_keep_size",
          caption:
            "With `max_slot_wal_keep_size = 1GB`, the next checkpoint gives up on the slot: it's marked lost, the old log is deleted, and `pg_wal` drops back to 992 MB. The disk is safe. The replica isn't.",
          msgs: [{ from: "you", to: "primary", label: "max_slot_wal_keep_size = 1GB · CHECKPOINT" }],
          badges: { primary: { text: "slot lost · pg_wal 992 MB", tone: "warn" }, replica: { text: "switched off", tone: "bad" } },
          log: [
            "LOG:  invalidating obsolete replication slot \"replica_1\"",
            "DETAIL:  The slot's restart_lsn 0/5E981A38 exceeds the limit by 2892490184 bytes.",
            "replica_1: active f · wal_status lost",
            "pg_wal on disk: 992.0M (62 segment files)",
          ],
        },
        {
          title: "The replica comes back, and can't catch up",
          caption:
            "The log it needs is gone, so it never will: the only way back is a fresh copy. But it starts, and it answers queries, with data from the moment it was switched off, nearly 9 minutes old here. Nothing in the app fails.",
          msgs: [
            { from: "replica", to: "primary", label: "stream from slot replica_1?", tone: "bad" },
            { from: "app", to: "replica", label: "SELECT name …" },
            { from: "replica", to: "app", label: "9 minutes old", tone: "bad" },
          ],
          badges: { primary: { text: "slot lost" }, replica: { text: "answering, 8 min 58 s behind", tone: "bad" } },
          log: [
            "FATAL:  could not start WAL streaming: ERROR:  can no longer access replication slot \"replica_1\"",
            "DETAIL:  This replication slot has been invalidated due to \"wal_removed\".",
            "LOG:  database system is ready to accept read-only connections",
            "replica: now() - pg_last_xact_replay_timestamp() = 00:08:58.274998",
          ],
          result: { ok: false, text: "a replica that answers from 9 minutes ago" },
        },
      ],
    },
    {
      id: "failover",
      label: "Failover",
      intro: "The primary dies and the replica takes over. With asynchronous replication, the question is what the replica hadn't received yet.",
      steps: [
        {
          title: "The network between them breaks",
          caption: "Nothing tells the app. Both databases are up, and both have the same one row.",
          msgs: [{ from: "primary", to: "replica", label: "WAL", tone: "bad" }],
          badges: { primary: { text: "1 row" }, replica: { text: "1 row · cut off", tone: "warn" } },
          log: ["both: SELECT id, name FROM profiles  → 1 | Asha Rao"],
        },
        {
          title: "Two people sign up",
          caption:
            "The primary commits both rows, and the app tells both users they're registered. The primary still lists the replica as streaming, and its sent position is up to date. Only the replayed position shows that nothing arrived.",
          msgs: [
            { from: "app", to: "primary", label: "INSERT (2, 'Ravi'), (3, 'Meera')" },
            { from: "primary", to: "app", label: "INSERT 0 2", tone: "ok" },
          ],
          badges: { primary: { text: "3 rows" }, replica: { text: "1 row · cut off", tone: "warn" }, app: { text: "2 sign-ups confirmed", tone: "ok" } },
          log: ["pg_stat_replication: state streaming · sent_lsn 1/A8000680 · replay_lsn 1/A8000450 · primary at 1/A8000680"],
        },
        {
          title: "The primary dies, and the replica is promoted",
          caption:
            "`pg_promote()` ends recovery. The replica replays what it has, starts a new timeline and accepts writes. It's the primary now, and the app's writes go to it.",
          msgs: [
            { from: "you", to: "replica", label: "SELECT pg_promote()" },
            { from: "replica", to: "you", label: "t", tone: "ok" },
          ],
          badges: { primary: { text: "down", tone: "bad" }, replica: { text: "new primary · timeline 2", tone: "ok" } },
          log: [
            "LOG:  redo done at 1/A8000418",
            "LOG:  last completed transaction was at log time 2026-12-07 04:40:52.792143+00",
            "LOG:  selected new timeline ID: 2",
            "LOG:  database system is ready to accept connections",
          ],
        },
        {
          title: "The two sign-ups are gone",
          caption: "They were committed, and confirmed to the users, on a primary that never got them to the replica. The new primary has never heard of Ravi or Meera.",
          msgs: [
            { from: "app", to: "replica", label: "SELECT id, name FROM profiles" },
            { from: "replica", to: "app", label: "1 row", tone: "bad" },
          ],
          badges: { primary: { text: "down", tone: "bad" }, replica: { text: "1 row", tone: "bad" }, app: { text: "2 sign-ups lost", tone: "bad" } },
          log: ["new primary: SELECT id, name FROM profiles  → 1 | Asha Rao   (1 row)"],
        },
        {
          title: "The old primary comes back as a primary",
          caption:
            "Restarted, it recovers from its own log and accepts writes again, on the old timeline, with Ravi and Meera. Two primaries with different data, and each took its own row 4. This is split brain: the old primary must be stopped from coming back as one.",
          msgs: [
            { from: "app", to: "primary", label: "INSERT (4, …) → INSERT 0 1", tone: "warn" },
            { from: "app", to: "replica", label: "INSERT (4, …) → INSERT 0 1", tone: "warn" },
          ],
          badges: { primary: { text: "timeline 1: rows 1, 2, 3, 4", tone: "bad" }, replica: { text: "timeline 2: rows 1, 4", tone: "bad" } },
          log: [
            "pg-lab: timeline 1  rows: 1=Asha Rao, 2=Ravi, 3=Meera, 4=Kiran (old primary)",
            "pg-replica: timeline 2  rows: 1=Asha Rao, 4=Kiran (new primary)",
          ],
          result: { ok: false, text: "two lost sign-ups, then two primaries" },
        },
      ],
    },
  ],
};
