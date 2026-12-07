import type { StackData } from "./stack-data";

/**
 * Stack scenarios for the database week: pages read through a B-tree, what a write puts where,
 * and a connection pool filling up. Every number and output line is real: PostgreSQL 18.7
 * (postgres:18-alpine) in Docker Desktop 4.94 on a Windows laptop, December 2026, with
 * 1,000,000 orders in 7,470 pages.
 */

/* ------------------------------------------------------------------ a write, a crash, a replay */

const PAGE = "table page in memory";
const WALBUF = "WAL buffers in memory";
const WALFILE = "WAL file on disk";
const TABLE = "table file on disk";

export const WAL: StackData = {
  title: "Where your row is, step by step",
  sub: "INSERT INTO payments … · PostgreSQL 18.7 in Docker · the files checked with grep",
  rowsTitle: "The places a row can be",
  termTitle: "psql, pg_waldump and the server log",
  sizeMax: 16020,
  scenarios: [
    {
      id: "commit",
      label: "INSERT, then COMMIT",
      intro:
        "Two small payments inserted into a fresh table, each in its own transaction. Watch which copies are in memory and which are on disk at each step. We checked the files themselves with grep.",
      start: [
        { label: PAGE, tone: "muted" },
        { label: WALBUF, tone: "muted" },
        { label: WALFILE, tone: "muted" },
        { label: TABLE, tone: "muted" },
      ],
      steps: [
        {
          title: "INSERT: change the page in memory, and log it",
          caption:
            "Postgres puts the row into the table's page in shared buffers, and marks the page dirty: changed in memory, not yet on disk. It also writes a record describing the change into the WAL buffers. Nothing has touched the disk yet.",
          rows: [
            { label: PAGE, detail: "page 0, slot 2: id 2, 120.00", badge: { text: "dirty", tone: "warn" }, tone: "warn" },
            { label: WALBUF, detail: "Heap INSERT off: 2 · Btree INSERT_LEAF off: 2", badge: { text: "logged in memory", tone: "warn" }, tone: "warn" },
            { label: WALFILE, badge: { text: "not yet" }, tone: "muted" },
            { label: TABLE, badge: { text: "not yet" }, tone: "muted" },
          ],
          term: ["INSERT 0 1", "rmgr: Heap   len (rec/tot): 94/94, tx: 286725, … desc: INSERT off: 2", "rmgr: Btree  len (rec/tot): 64/64, tx: 286725, … desc: INSERT_LEAF off: 2"],
        },
        {
          title: "COMMIT: force the log to disk, then say yes",
          caption:
            "COMMIT adds a 34-byte commit record and asks the operating system to push the log all the way to the disk (fsync). Only when that returns does your app get `COMMIT`. The row is now safe, and it's on disk in exactly one place: the log.",
          rows: [
            { label: PAGE, detail: "page 0, slot 2: id 2, 120.00", badge: { text: "still dirty", tone: "warn" }, tone: "warn" },
            { label: WALBUF, badge: { text: "flushed" }, tone: "muted" },
            { label: WALFILE, detail: "INSERT + INSERT_LEAF + COMMIT", badge: { text: "on disk", tone: "ok" }, tone: "ok" },
            { label: TABLE, detail: "8,192 bytes, without the new row", badge: { text: "not yet", tone: "bad" }, tone: "muted" },
          ],
          term: [
            "rmgr: Transaction len (rec/tot): 34/34, tx: 286725, … desc: COMMIT 2026-12-07 02:39:58.013053 UTC",
            "$ grep -a -c MARKER-second base/16384/24629",
            "0",
            "$ grep -a -c MARKER-second pg_wal/000000010000000000000027",
            "1",
          ],
          result: { ok: true, text: "committed: in the log, not in the table file" },
        },
        {
          title: "Later: a checkpoint writes the page",
          caption:
            "Every 5 minutes, or sooner if a lot of log piles up, a checkpoint writes every dirty page into the data files. We forced one with `CHECKPOINT`: it wrote 11 pages, and only now does the table file have the row. Until then the file was behind, and that was fine: the log had everything needed to catch it up.",
          rows: [
            { label: PAGE, badge: { text: "clean" }, tone: "muted" },
            { label: WALBUF, badge: { text: "empty" }, tone: "muted" },
            { label: WALFILE, badge: { text: "on disk" }, tone: "muted" },
            { label: TABLE, detail: "the page with both payments", badge: { text: "on disk", tone: "ok" }, tone: "ok" },
          ],
          term: ["$ psql -c \"CHECKPOINT\"", "LOG:  checkpoint starting: immediate force wait", "LOG:  checkpoint complete: wrote 11 buffers (0.1%) …", "$ grep -a -c MARKER-second base/16384/24629", "1"],
        },
      ],
    },
    {
      id: "crash",
      label: "Crash after COMMIT",
      intro:
        "Both payments are committed. A third transaction has inserted a row and hasn't committed. Then we kill every Postgres process at once with `docker kill`, the closest thing to pulling the plug.",
      steps: [
        {
          title: "Before the kill",
          caption:
            "Two committed rows live in a dirty page in memory and in the log on disk. A third row, never committed, is in the same memory page, its log record still in memory.",
          rows: [
            { label: PAGE, detail: "payments 1 and 2, plus an uncommitted row", badge: { text: "dirty", tone: "warn" }, tone: "warn" },
            { label: WALBUF, detail: "the uncommitted INSERT", tone: "warn" },
            { label: WALFILE, detail: "payments 1 and 2, committed", badge: { text: "on disk", tone: "ok" }, tone: "ok" },
            { label: TABLE, badge: { text: "behind" }, tone: "muted" },
          ],
          term: ["$ psql -c \"BEGIN; INSERT … 'MARKER-never-committed'; SELECT pg_sleep(120); COMMIT;\" &", "332 | active | BEGIN; INSERT INTO payments …"],
        },
        {
          title: "docker kill: memory is gone",
          caption:
            "Shared buffers and the WAL buffers vanish with the processes. On disk, the table file has neither payment. The log has both committed payments, and nothing of the uncommitted row.",
          rows: [
            { label: PAGE, badge: { text: "gone" }, tone: "bad", gone: true },
            { label: WALBUF, badge: { text: "gone" }, tone: "bad", gone: true },
            { label: WALFILE, detail: "second payment: 1 match · never-committed: 0", badge: { text: "survived", tone: "ok" }, tone: "ok" },
            { label: TABLE, detail: "second payment: 0 matches", badge: { text: "behind", tone: "warn" }, tone: "warn" },
          ],
          term: ["$ docker kill pg-lab", "# the files, read while Postgres was down:", "table file: second=0 never-committed=0", "wal: second=1 never-committed=0"],
          result: { ok: false, text: "the data files don't have your committed row" },
        },
        {
          title: "Start: replay the log",
          caption:
            "On start, Postgres sees it wasn't shut down cleanly. It reads the log from the last checkpoint and applies every change to the pages again, so committed work comes back. The uncommitted row's record never reached the disk, so there's nothing to bring back. Had it got there, recovery would find no COMMIT for it and treat it as rolled back. Then a checkpoint writes the repaired pages.",
          rows: [
            { label: PAGE, detail: "rebuilt from the log", badge: { text: "replayed", tone: "teal" }, tone: "teal" },
            { label: WALBUF, tone: "muted" },
            { label: WALFILE, badge: { text: "read from the last checkpoint" }, tone: "muted" },
            { label: TABLE, detail: "second payment: 1 match", badge: { text: "caught up", tone: "ok" }, tone: "ok" },
          ],
          term: [
            "LOG:  database system was not properly shut down; automatic recovery in progress",
            "LOG:  redo starts at 0/21D42DA8",
            "LOG:  redo done at 0/21D4AC78 system usage: … elapsed: 0.01 s",
            "LOG:  checkpoint starting: end-of-recovery immediate wait",
            "LOG:  database system is ready to accept connections",
          ],
          result: { ok: true, text: "both committed payments back · the uncommitted row gone" },
        },
      ],
    },
    {
      id: "async",
      label: "synchronous_commit = off",
      intro:
        "The same crash, under load. pgbench inserts payments as fast as it can from 4 connections for 7 seconds, then we kill Postgres. First with commits that don't wait for the disk, then with the default.",
      steps: [
        {
          title: "Commit without waiting for the disk",
          caption:
            "With `synchronous_commit = off`, COMMIT returns as soon as the commit record is in memory, and a background process writes it to disk a moment later (within 600 ms by default). No waiting for the disk: 16,020 inserts per second, against 452 with the default.",
          rows: [
            { label: "synchronous_commit = off", size: 16020, sizeLabel: "16,020 commits/s", badge: { text: "0.25 ms each", tone: "teal" }, tone: "teal" },
            { label: "synchronous_commit = on", size: 452, sizeLabel: "452 commits/s", badge: { text: "8.8 ms each" }, tone: "muted" },
          ],
          term: ["tps = 16019.813251   # off", "tps = 452.399371     # on (the default)"],
        },
        {
          title: "Kill it: confirmed commits lost",
          caption:
            "pgbench had been told 141,100 inserts were committed. After recovery, 139,389 rows were there. About a tenth of a second of commits was still in Postgres's memory when the processes died: 1,711 payments the app believed were saved.",
          rows: [
            { label: "told COMMIT", detail: "number of transactions actually processed", badge: { text: "141,100", tone: "teal" }, tone: "teal" },
            { label: "rows after recovery", badge: { text: "139,389", tone: "bad" }, tone: "bad" },
          ],
          term: ["number of transactions actually processed: 141100", "rows after recovery: 139389"],
          result: { ok: false, text: "1,711 confirmed commits lost" },
        },
        {
          title: "The default: nothing confirmed is lost",
          caption:
            "With `synchronous_commit = on`, every COMMIT waited for the log to reach the disk. pgbench was told 4,279; we found 4,282. The 3 extra were committed, but Postgres died before the reply reached pgbench: from the app's side they looked like failures.",
          rows: [
            { label: "told COMMIT", badge: { text: "4,279", tone: "teal" }, tone: "teal" },
            { label: "rows after recovery", badge: { text: "4,282", tone: "ok" }, tone: "ok" },
            { label: "committed, reply lost", badge: { text: "3", tone: "warn" }, tone: "warn" },
          ],
          term: ["number of transactions actually processed: 4279", "rows after recovery: 4282"],
          result: { ok: true, text: "0 lost · 3 committed without the app knowing" },
        },
      ],
    },
  ],
};

/* ------------------------------------------------------------------ indexes */

export const INDEX: StackData = {
  title: "Pages read: with an index and without",
  sub: "orders: 1,000,000 rows in 7,470 pages · orders_pkey: a B-tree of 3 levels, 2,745 pages",
  rowsTitle: "Pages Postgres reads, in order",
  termTitle: "psql",
  sizeMax: 1000,
  scenarios: [
    {
      id: "one",
      label: "One row by id",
      intro:
        "`SELECT * FROM orders WHERE id = 777777`. The primary key's B-tree has three levels. Each page you'll see is real, read with the pageinspect extension.",
      steps: [
        {
          title: "Read the root page",
          caption:
            "The root holds 10 entries, each the first id of a range and the page that covers it. 777,777 falls in the range that starts at 730,171, so the next page to read is 2128.",
          rows: [{ label: "root · page 412", detail: "10 entries: … 625,861 → 1842 · 730,171 → 2128 · 834,481 → 2414 …", badge: { text: "go to page 2128", tone: "teal" }, tone: "teal" }],
          meter: { label: "pages read", value: 1, max: 7470, unit: "pages" },
          term: ["$ SELECT * FROM bt_page_items('orders_pkey', 412);", "  8 | (2128,1) | from 730171", "  9 | (2414,1) | from 834481"],
        },
        {
          title: "Read one internal page",
          caption:
            "Internal page 2128 splits that range again, 286 ways. The entry for ids from 777,751 points to leaf page 2135.",
          rows: [
            { label: "root · page 412", badge: { text: "→ 2128" }, tone: "muted" },
            { label: "internal · page 2128", detail: "286 entries: … 777,385 → 2134 · 777,751 → 2135 …", badge: { text: "go to leaf 2135", tone: "teal" }, tone: "teal" },
          ],
          meter: { label: "pages read", value: 2, max: 7470, unit: "pages" },
          term: ["$ SELECT * FROM bt_page_items('orders_pkey', 2128);", "131 | (2134,1) | from 777385", "132 | (2135,1) | from 777751"],
        },
        {
          title: "Read the leaf page",
          caption:
            "Leaf pages hold the actual keys, 367 to a page, in order: this one has ids 777,751 to 778,116. Entry 28 is 777,777, and next to it is the row's address in the table: page 5809, slot 88.",
          rows: [
            { label: "root · page 412", badge: { text: "→ 2128" }, tone: "muted" },
            { label: "internal · page 2128", badge: { text: "→ 2135" }, tone: "muted" },
            { label: "leaf · page 2135", detail: "367 ids, 777,751 … 778,116, each with a row address", badge: { text: "777777 → (5809,88)", tone: "teal" }, tone: "teal" },
          ],
          meter: { label: "pages read", value: 3, max: 7470, unit: "pages" },
          term: ["$ SELECT * FROM bt_page_items('orders_pkey', 2135) WHERE id = 777777;", " 28 | (5809,88) | 777777"],
        },
        {
          title: "Read the row from the table",
          caption:
            "One more page, from the table itself, and the row is there. Four pages out of 7,470: the root, one internal page, one leaf and one table page. A billion rows would add only one or two levels.",
          rows: [
            { label: "root · page 412", badge: { text: "→ 2128" }, tone: "muted" },
            { label: "internal · page 2128", badge: { text: "→ 2135" }, tone: "muted" },
            { label: "leaf · page 2135", badge: { text: "→ (5809,88)" }, tone: "muted" },
            { label: "table · page 5809, slot 88", detail: "id 777777 · customer 32796 · paid · 2638.01", badge: { text: "the row", tone: "ok" }, tone: "ok" },
          ],
          meter: { label: "pages read", value: 4, max: 7470, unit: "pages" },
          term: ["Index Scan using orders_pkey on orders (actual time=0.041..0.043 rows=1.00 loops=1)", "  Index Cond: (id = 777777)", "  Buffers: shared hit=4", "Execution Time: 0.075 ms"],
          result: { ok: true, text: "1 row · 4 pages · 0.075 ms" },
        },
      ],
    },
    {
      id: "customer",
      label: "One customer's orders",
      intro:
        "The query from yesterday's post, after `CREATE INDEX orders_customer_id_idx ON orders (customer_id)`: 1.2 seconds to build, 7.8 MB, three levels.",
      steps: [
        {
          title: "Walk down to customer 4242",
          caption:
            "The same walk as before: root, internal page, leaf. In the leaf, all 17 entries for customer 4242 sit next to each other, because the index is sorted by `customer_id`.",
          rows: [
            { label: "index root", badge: { text: "→ internal" }, tone: "muted" },
            { label: "index internal page", badge: { text: "→ leaf" }, tone: "muted" },
            { label: "index leaf", detail: "17 entries with customer_id 4242, side by side", badge: { text: "17 row addresses", tone: "teal" }, tone: "teal" },
          ],
          meter: { label: "pages read", value: 3, max: 7470, unit: "pages" },
          term: ["->  Bitmap Index Scan on orders_customer_id_idx (actual … rows=17.00 loops=1)", "      Index Cond: (customer_id = 4242)", "      Buffers: shared hit=3"],
        },
        {
          title: "Sort the addresses by page",
          caption:
            "The 17 rows are spread over 17 different table pages. Rather than jump back and forth between them, Postgres builds a bitmap: it sorts the addresses by page, so each table page is read once, in file order.",
          rows: [
            { label: "index: 3 pages", tone: "muted" },
            { label: "pages 802, 838, 878, 1103, 1532, 2679 …", detail: "… 4984, 5006, 5810, 5940, 6138, 6160, 6508: one row on each", badge: { text: "17 pages to read", tone: "teal" }, tone: "teal" },
          ],
          meter: { label: "pages read", value: 3, max: 7470, unit: "pages" },
          term: ["$ SELECT ctid FROM orders WHERE customer_id = 4242 ORDER BY ctid;", "(802,18) (838,55) (878,63) (1103,111) (1532,39) …", "… (6138,75) (6160,49) (6508,97)"],
        },
        {
          title: "Read those 17 pages, and stop",
          caption:
            "17 table pages plus 3 index pages: 20 pages instead of 7,470, and no rows thrown away. The same query took 90 ms yesterday.",
          rows: [
            { label: "index: 3 pages", tone: "muted" },
            { label: "table: 17 pages", badge: { text: "17 rows", tone: "ok" }, tone: "ok" },
            { label: "the other 7,453 table pages", badge: { text: "never touched", tone: "ok" }, tone: "muted" },
          ],
          meter: { label: "pages read", value: 20, max: 7470, unit: "pages" },
          term: ["Bitmap Heap Scan on orders (actual time=0.049..0.079 rows=17.00 loops=1)", "  Heap Blocks: exact=17", "  Buffers: shared hit=20", "Execution Time: 0.147 ms"],
          result: { ok: true, text: "17 rows · 20 pages · 0.15 ms (was 7,470 pages, 90 ms)" },
        },
      ],
    },
    {
      id: "skipped",
      label: "Index skipped",
      intro: "Four queries with an index that could have helped. Postgres read the whole table every time. Each step shows why, and the fix.",
      steps: [
        {
          title: "A function on the column",
          caption:
            "The index on `email` is sorted by `email`, not by `lower(email)`, so it can't find `lower(email)` values. Postgres read all 50,000 customers. An index on the expression itself fixes it.",
          rows: [
            { label: "WHERE lower(email) = 'user4242@example.com'", detail: "index on (email): no use", badge: { text: "Seq Scan · 33 ms", tone: "bad" }, tone: "bad" },
            { label: "CREATE INDEX ON customers (lower(email))", badge: { text: "fixed", tone: "ok" }, tone: "ok" },
          ],
          term: ["Seq Scan on customers (actual time=5.205..33.096 rows=1.00 loops=1)", "  Filter: (lower(email) = 'user4242@example.com'::text)", "  Rows Removed by Filter: 49999", "# after the expression index:", "Bitmap Index Scan on customers_lower_email_idx"],
        },
        {
          title: "LIKE with your collation",
          caption:
            "Our database sorts text by English rules (`en_US.utf8`), and a plain index sorted that way can't answer `LIKE 'user4242%'`. An index built with `text_pattern_ops` can. A `%` at the start (`LIKE '%4242'`) defeats every B-tree.",
          rows: [
            { label: "WHERE email LIKE 'user4242%'", detail: "plain index on (email), en_US.utf8: no use", badge: { text: "Seq Scan", tone: "bad" }, tone: "bad" },
            { label: "CREATE INDEX … (email text_pattern_ops)", badge: { text: "Index Scan · 1.7 ms", tone: "ok" }, tone: "ok" },
            { label: "WHERE email LIKE '%4242@example.com'", badge: { text: "no B-tree can help", tone: "warn" }, tone: "warn" },
          ],
          term: ["Index Scan using customers_email_pattern_idx on customers", "  Index Cond: ((email ~>=~ 'user4242'::text) AND (email ~<~ 'user4243'::text))"],
        },
        {
          title: "A value of the wrong type",
          caption:
            "`4242.0` is a numeric, so Postgres converts every `customer_id` to numeric to compare them, and the integer index no longer applies. The same lookup with `4242` or `'4242'` uses the index. Drivers and ORMs that send numbers as decimals cause exactly this.",
          rows: [
            { label: "WHERE customer_id = 4242.0", detail: "Filter: ((customer_id)::numeric = 4242.0)", badge: { text: "Parallel Seq Scan · 326 ms", tone: "bad" }, tone: "bad" },
            { label: "WHERE customer_id = '4242'", badge: { text: "Bitmap Index Scan · 0.26 ms", tone: "ok" }, tone: "ok" },
          ],
          term: ["Parallel Seq Scan on orders", "  Filter: ((customer_id)::numeric = 4242.0)", "  Rows Removed by Filter: 333328", "Execution Time: 326.489 ms"],
        },
        {
          title: "A value most rows have",
          caption:
            "Nine in ten orders are paid. Going through the index means jumping to a table page for almost every row, which costs more than reading the table front to back. We forced the index to check: 666 ms against 288. The planner was right to skip it.",
          rows: [
            { label: "WHERE status = 'failed'", detail: "0.5% of rows", badge: { text: "Index Scan", tone: "ok" }, tone: "ok" },
            { label: "WHERE status = 'paid'", detail: "90% of rows", badge: { text: "Seq Scan · 288 ms", tone: "teal" }, tone: "teal" },
            { label: "the same, index forced", badge: { text: "666 ms", tone: "bad" }, tone: "bad" },
          ],
          term: ["Seq Scan on orders (actual … rows=899674.00 loops=1)", "Execution Time: 287.725 ms", "# SET enable_seqscan = off; SET enable_bitmapscan = off;", "Index Scan using orders_status_idx on orders", "Execution Time: 666.160 ms"],
          result: { ok: true, text: "skipping an index can be the right call" },
        },
      ],
    },
    {
      id: "pages",
      label: "Page 45,001 of a list",
      intro:
        "A list of orders, newest first, 20 to a page: `ORDER BY id DESC LIMIT 20 OFFSET …`. The bars show how many index entries Postgres walked to return 20 rows.",
      steps: [
        {
          title: "Page 1: OFFSET 0",
          caption: "Walk the primary key from its newest end and stop after 20 entries.",
          rows: [{ label: "OFFSET 0", size: 0.02, sizeLabel: "20 rows walked", badge: { text: "1.8 ms", tone: "ok" }, tone: "ok" }],
          term: ["Limit (actual … rows=20.00 loops=1)", "  ->  Index Scan Backward using orders_pkey (actual … rows=20.00 loops=1)", "Execution Time: 1.792 ms"],
        },
        {
          title: "Page 5,001: OFFSET 100,000",
          caption:
            "OFFSET doesn't jump. Postgres walks 100,020 entries, fetches their rows, throws away the first 100,000 and returns 20.",
          rows: [
            { label: "OFFSET 0", size: 0.02, sizeLabel: "20 rows walked", badge: { text: "1.8 ms" }, tone: "muted" },
            { label: "OFFSET 100,000", size: 100.02, sizeLabel: "100,020 rows walked", badge: { text: "216 ms", tone: "warn" }, tone: "warn" },
          ],
          term: ["Limit (actual time=215.918..216.021 rows=20.00 loops=1)", "  ->  Index Scan Backward using orders_pkey (actual … rows=100020.00 loops=1)", "Execution Time: 216.086 ms"],
        },
        {
          title: "Page 45,001: OFFSET 900,000",
          caption: "The deeper the page, the longer the walk. 900,020 entries for 20 rows: a page that grows slower every time the table grows.",
          rows: [
            { label: "OFFSET 0", size: 0.02, sizeLabel: "20 rows walked", badge: { text: "1.8 ms" }, tone: "muted" },
            { label: "OFFSET 100,000", size: 100.02, sizeLabel: "100,020 rows walked", badge: { text: "216 ms" }, tone: "muted" },
            { label: "OFFSET 900,000", size: 900.02, sizeLabel: "900,020 rows walked", badge: { text: "1,591 ms", tone: "bad" }, tone: "bad" },
          ],
          term: ["Limit (actual time=1590.706..1590.775 rows=20.00 loops=1)", "  ->  Index Scan Backward using orders_pkey (actual … rows=900020.00 loops=1)", "Execution Time: 1590.832 ms"],
          result: { ok: false, text: "20 rows · 900,020 walked · 1.6 s" },
        },
        {
          title: "The same page by keyset: WHERE id < 100001",
          caption:
            "Remember where the last page ended and start from there. The index jumps straight to 100,000, like any lookup, and walks 20 entries. Same 20 rows as OFFSET 900,000.",
          rows: [
            { label: "OFFSET 900,000", size: 900.02, sizeLabel: "900,020 rows walked", badge: { text: "1,591 ms" }, tone: "muted" },
            { label: "WHERE id < 100001", size: 0.02, sizeLabel: "20 rows walked", badge: { text: "0.43 ms", tone: "ok" }, tone: "ok" },
          ],
          term: ["Limit (actual time=0.385..0.392 rows=20.00 loops=1)", "  ->  Index Scan Backward using orders_pkey", "        Index Cond: (id < 100001)", "Execution Time: 0.429 ms"],
          result: { ok: true, text: "same 20 rows · 0.43 ms" },
        },
      ],
    },
    {
      id: "writes",
      label: "What indexes cost",
      intro: "The same 300,000 orders inserted into three tables: no index, a primary key only, and a primary key plus four more indexes. Bars show the time.",
      steps: [
        {
          title: "No index",
          caption: "Rows are appended to table pages, and the change is written to the write-ahead log. That's all.",
          rows: [{ label: "table only", size: 190, sizeLabel: "1.9 s", detail: "table 18 MB · WAL 26 MB", badge: { text: "baseline", tone: "teal" }, tone: "teal" }],
          term: ["INSERT 0 300000", "Time: 1898.024 ms (00:01.898)"],
        },
        {
          title: "A primary key",
          caption: "Every row now also goes into a B-tree, at its sorted place, and that change is logged too.",
          rows: [
            { label: "table only", size: 190, sizeLabel: "1.9 s", detail: "WAL 26 MB", tone: "muted" },
            { label: "+ primary key", size: 267, sizeLabel: "2.7 s", detail: "indexes 6.6 MB · WAL 44 MB", badge: { text: "+41%", tone: "warn" }, tone: "warn" },
          ],
          term: ["INSERT 0 300000", "Time: 2669.262 ms (00:02.669)"],
        },
        {
          title: "Five indexes",
          caption:
            "Four more indexes: customer_id, status, created_at, and (customer_id, created_at). Each row is now written into six structures. The indexes end up bigger than the table, and the log five times bigger than with none.",
          rows: [
            { label: "table only", size: 190, sizeLabel: "1.9 s", detail: "WAL 26 MB", tone: "muted" },
            { label: "+ primary key", size: 267, sizeLabel: "2.7 s", detail: "WAL 44 MB", tone: "muted" },
            { label: "+ 4 more indexes", size: 722, sizeLabel: "7.2 s", detail: "table 18 MB · indexes 30 MB · WAL 129 MB", badge: { text: "3.8× slower", tone: "bad" }, tone: "bad" },
          ],
          term: ["INSERT 0 300000", "Time: 7217.787 ms (00:07.218)", " wal_no_index | wal_1_index | wal_5_indexes", " 26 MB        | 44 MB       | 129 MB"],
          result: { ok: false, text: "every index is paid for on every write" },
        },
      ],
    },
  ],
};

/* ------------------------------------------------------------------ connections and the pool */

const POOL10 = "pool: 10 connections";
const WAITING = "requests waiting for a connection";
const PG_SESSIONS = "Postgres: this app's sessions";
const FAST = "the fast lookup itself";

export const POOL: StackData = {
  title: "The pool between your app and Postgres",
  sub: "node-postgres 8.23 Pool · PostgreSQL 18.7 · max_connections = 100",
  rowsTitle: "Where the requests are",
  termTitle: "The app's log and pg_stat_activity",
  sizeMax: 12024,
  scenarios: [
    {
      id: "slow",
      label: "Slow queries",
      intro:
        "A pool of 10 connections with `connectionTimeoutMillis: 2000`. Ten slow requests arrive (a report, here `SELECT pg_sleep(4)`), then twenty fast ones: lookups by primary key.",
      start: [
        { label: POOL10, badge: { text: "10 idle", tone: "ok" }, tone: "ok" },
        { label: WAITING, badge: { text: "0" }, tone: "muted" },
        { label: PG_SESSIONS, badge: { text: "idle" }, tone: "muted" },
      ],
      steps: [
        {
          title: "Ten slow requests take every connection",
          caption: "Each request borrows a connection for as long as its query runs. Ten four-second queries hold all ten for four seconds.",
          rows: [
            { label: POOL10, detail: "each one running SELECT pg_sleep(4)", badge: { text: "10 busy", tone: "warn" }, tone: "warn" },
            { label: WAITING, badge: { text: "0" }, tone: "muted" },
            { label: PG_SESSIONS, detail: "waiting on Timeout: PgSleep", badge: { text: "10 active, asleep" }, tone: "muted" },
          ],
          meter: { label: "requests waiting", value: 0, max: 20, unit: "" },
          term: ["# 10 × pool.query(\"SELECT pg_sleep(4)\")"],
        },
        {
          title: "Twenty fast requests queue at the pool",
          caption:
            "There's no connection to lend, so the requests wait inside the app. They never reach Postgres, which has ten sleeping sessions and nothing else to do.",
          rows: [
            { label: POOL10, badge: { text: "10 busy", tone: "warn" }, tone: "warn" },
            { label: WAITING, detail: "inside the app, in the pool's queue", badge: { text: "20", tone: "bad" }, tone: "bad" },
            { label: PG_SESSIONS, badge: { text: "10 active, asleep" }, tone: "muted" },
            { label: FAST, detail: "SELECT id, amount FROM orders WHERE id = $1", badge: { text: "not sent yet", tone: "warn" }, tone: "warn" },
          ],
          meter: { label: "requests waiting", value: 20, max: 20, unit: "" },
          term: ["at 1 s: pool total=10 idle=0 waiting=20", "at 1 s, pg_stat_activity for 'api':", '  [{"state":"active","n":10,"waiting_on":"Timeout: PgSleep"}]'],
        },
        {
          title: "After two seconds, every one gives up",
          caption: "`connectionTimeoutMillis` ran out. Twenty lookups that would each take a millisecond failed, and the database never saw them.",
          rows: [
            { label: POOL10, badge: { text: "10 busy", tone: "warn" }, tone: "warn" },
            { label: WAITING, badge: { text: "0: all failed", tone: "bad" }, tone: "bad" },
            { label: PG_SESSIONS, badge: { text: "10 active, asleep" }, tone: "muted" },
            { label: FAST, badge: { text: "never sent", tone: "bad" }, tone: "bad" },
          ],
          meter: { label: "requests waiting", value: 0, max: 20, unit: "" },
          term: ["! Error: timeout exceeded when trying to connect   (after 2014.7 ms)", "fast requests: 20 × timeout exceeded when trying to connect"],
          result: { ok: false, text: "20 timeouts · Postgres idle" },
        },
        {
          title: "Without a timeout, they wait their turn",
          caption:
            "With no `connectionTimeoutMillis` (node-postgres waits forever by default), all twenty succeeded, each after about 3.9 seconds: the time it took the slow requests to give their connections back.",
          rows: [
            { label: POOL10, badge: { text: "freed at 4 s", tone: "ok" }, tone: "ok" },
            { label: WAITING, badge: { text: "0" }, tone: "muted" },
            { label: FAST, badge: { text: "3.9 s each", tone: "warn" }, tone: "warn" },
          ],
          term: ["same, no connectionTimeoutMillis: all 20 succeeded; fastest 3865 ms, slowest 3872 ms"],
          result: { ok: false, text: "a 1 ms lookup took 3.9 s" },
        },
      ],
    },
    {
      id: "leak",
      label: "A leaked connection",
      intro:
        "A pool of 5. The handler borrows a connection, starts a transaction, and throws an error halfway: the payment provider said no. The error path never calls `release()`.",
      start: [
        { label: "pool: 5 connections", badge: { text: "5 free", tone: "ok" }, tone: "ok" },
        { label: PG_SESSIONS, badge: { text: "none" }, tone: "muted" },
      ],
      steps: [
        {
          title: "Request 1 fails, and keeps its connection",
          caption: "The error is logged and the user gets a 500. The connection is still checked out, with an open transaction, and nothing will ever give it back.",
          rows: [
            { label: "pool: 5 connections", detail: "1 leaked, 4 free", badge: { text: "1 leaked", tone: "warn" }, tone: "warn" },
            { label: PG_SESSIONS, badge: { text: "1 idle in transaction", tone: "warn" }, tone: "warn" },
          ],
          meter: { label: "connections leaked", value: 1, max: 5, unit: "" },
          term: ["request 1: payment provider said no (25.4 ms) · pool total=1 idle=0 waiting=0"],
        },
        {
          title: "Four more failures, four more leaks",
          caption: "Each failed request takes a connection with it. After five, the pool has none left.",
          rows: [
            { label: "pool: 5 connections", badge: { text: "5 leaked", tone: "bad" }, tone: "bad" },
            { label: PG_SESSIONS, detail: "each holding its transaction open", badge: { text: "5 idle in transaction", tone: "bad" }, tone: "bad" },
          ],
          meter: { label: "connections leaked", value: 5, max: 5, unit: "" },
          term: ["request 5: payment provider said no (26.0 ms) · pool total=5 idle=0 waiting=0", "pg_stat_activity for 'leaky':", '  [{"state":"idle in transaction","n":5,"waiting_on":"Client: ClientRead"}]'],
        },
        {
          title: "Now every request fails, healthy ones too",
          caption: "Request 6 waits for a connection that will never come back, and times out. So does a plain `SELECT 1`. The pool stays dead until the process restarts.",
          rows: [
            { label: "pool: 5 connections", badge: { text: "5 leaked", tone: "bad" }, tone: "bad" },
            { label: PG_SESSIONS, badge: { text: "5 idle in transaction", tone: "bad" }, tone: "bad" },
            { label: "SELECT 1", badge: { text: "timeout", tone: "bad" }, tone: "bad" },
          ],
          meter: { label: "connections leaked", value: 5, max: 5, unit: "" },
          term: ["request 6: timeout exceeded when trying to connect (2006.5 ms)", "a healthy request after that: ERROR timeout exceeded when trying to connect (2000.6 ms)"],
          result: { ok: false, text: "5 errors killed the pool for good" },
        },
        {
          title: "The fix: release in finally",
          caption: "Roll back on error and release in `finally`, whatever happens. Fifty failures later, the pool was fine: one idle connection, ready.",
          rows: [
            { label: "pool: 5 connections", badge: { text: "1 open, idle", tone: "ok" }, tone: "ok" },
            { label: PG_SESSIONS, badge: { text: "1 idle", tone: "ok" }, tone: "ok" },
            { label: "SELECT 1", badge: { text: "53 ms", tone: "ok" }, tone: "ok" },
          ],
          meter: { label: "connections leaked", value: 0, max: 5, unit: "" },
          term: ["with try/finally: 50 failed requests, then SELECT 1 in 53.4 ms · pool total=1 idle=1"],
          result: { ok: true, text: "errors no longer cost a connection" },
        },
      ],
    },
    {
      id: "n-plus-one",
      label: "N+1 queries",
      intro: "A page shows the 50 latest orders with each customer's name. Three ways to fetch it, through the same pool of 10.",
      steps: [
        {
          title: "N+1: one query, then one per order",
          caption: "Fetch 50 orders, then loop over them and fetch each customer. Every query is a round trip to Postgres, and the page holds a connection for all of them.",
          rows: [
            { label: "SELECT 50 orders", badge: { text: "1 query" }, tone: "muted" },
            { label: "SELECT name FROM customers WHERE id = $1", detail: "once per order, in a loop", badge: { text: "50 queries", tone: "bad" }, tone: "bad" },
          ],
          term: ["N+1: 51 queries per page, median 198.6 ms (min 127.9, max 606.6)"],
        },
        {
          title: "A JOIN, or two queries",
          caption: "One JOIN does it in one round trip; two queries (the orders, then all their customers with `= ANY($1)`) in two.",
          rows: [
            { label: "SELECT … FROM orders JOIN customers …", badge: { text: "1 query · 10.9 ms", tone: "ok" }, tone: "ok" },
            { label: "orders, then customers WHERE id = ANY($1)", badge: { text: "2 queries · 9.7 ms", tone: "ok" }, tone: "ok" },
          ],
          term: ["JOIN: 1 queries per page, median 10.9 ms", "two queries (IN list): 2 queries per page, median 9.7 ms"],
        },
        {
          title: "100 pages at once",
          caption: "With many users, the cost isn't only latency: N+1 holds a pool connection 18 times longer per page, so everyone else waits for connections.",
          rows: [
            { label: "N+1", size: 12024, sizeLabel: "12,024 ms", tone: "bad" },
            { label: "JOIN", size: 520, sizeLabel: "520 ms", tone: "teal" },
          ],
          term: ["N+1: 100 pages at once through a pool of 10: 12024.1 ms", "JOIN: 100 pages at once through a pool of 10: 520.4 ms"],
          result: { ok: false, text: "23 times longer for the same 100 pages" },
        },
      ],
    },
    {
      id: "max",
      label: "max_connections",
      intro: "Behind every pool is the database's own limit. Postgres allows 100 connections by default, and keeps 3 of them for superusers.",
      steps: [
        {
          title: "The app's role hits the wall at 96",
          caption: "One admin session was already open. The app's role got 96 more; the next one was refused, because the last 3 slots are reserved for superusers.",
          rows: [
            { label: "max_connections", badge: { text: "100" }, tone: "muted" },
            { label: "superuser_reserved_connections", badge: { text: "3" }, tone: "muted" },
            { label: "app role", badge: { text: "96 open", tone: "warn" }, tone: "warn" },
          ],
          meter: { label: "connections", value: 97, max: 100, unit: "" },
          term: ["client connections before: 1; opened as 'app': 96", "! app connection 97: ERROR remaining connection slots are reserved for roles with the SUPERUSER attribute (SQLSTATE 53300)"],
        },
        {
          title: "Superusers get the last 3, then nobody",
          caption: "The reserved slots exist so an administrator can still log in and fix things when the app has used up the rest.",
          rows: [
            { label: "max_connections", badge: { text: "100" }, tone: "muted" },
            { label: "superuser_reserved_connections", badge: { text: "3 used", tone: "warn" }, tone: "warn" },
            { label: "app role", badge: { text: "96 open", tone: "warn" }, tone: "warn" },
          ],
          meter: { label: "connections", value: 100, max: 100, unit: "" },
          term: ["then as superuser: 3 more", "! superuser connection 4: ERROR sorry, too many clients already (SQLSTATE 53300)"],
          result: { ok: false, text: "100 of 100" },
        },
      ],
    },
  ],
};
