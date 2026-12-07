import type { StackData } from "./stack-data";

/**
 * Stack scenarios for the database week: pages read through a B-tree, what a write puts where,
 * and a connection pool filling up. Every number and output line is real: PostgreSQL 18.7
 * (postgres:18-alpine) in Docker Desktop 4.94 on a Windows laptop, December 2026, with
 * 1,000,000 orders in 7,470 pages.
 */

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
