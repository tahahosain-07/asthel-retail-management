# CSE302 database project

The [entity relationship diagram](ER_DIAGRAM.md) shows the shop's catalog, stock, people, sales, and returns. The [table DDL](../database/01_create_tables.sql) implements this relational model.

| Relation | Primary key | Foreign keys | Main attributes and constraints |
| --- | --- | --- | --- |
| Categories | id | | Unique name, allowed department |
| Products | id | category_id → Categories | Unique SKU, name, positive price, active flag |
| Employees | id | | Name, unique email, role, active flag |
| Customers | id | | Name, unique email, optional phone |
| Stock | product_id | product_id → Products | Nonnegative quantity and reorder level |
| Discounts | id | product_id → Products | Percentage above 0 and at most 100, ordered start and end dates, active flag |
| Sales | id | customer_id → Customers, employee_id → Employees | Sale date, open or completed status |
| Sale items | sale_id, product_id | sale_id → Sales, product_id → Products | Positive quantity and price, captured discount percentage |
| Returns | id | (sale_id, product_id) → Sale items | Positive quantity, reason, resellable flag, return timestamp |
| Return log | return_id | return_id → Returns, (sale_id, product_id) → Sale items | Audited quantity, reason, and timestamp |

The seed script is designed to insert 20 categories, products, employees, customers, stock rows, and discounts each, plus 40 sales, 80 sale items, and 24 returns. The return trigger generates the expected 24 audit records. The [verification script](../database/10_verify_data.sql) checks the 20-row minimum in each table and lists views and triggers.

The [required query script](../database/07_required_queries.sql) and the Reports screen cover current discounts, employee sales totals, the top three products by units sold, and customers spending more than $200 per visit. The two required views are `VW_DISCOUNTED_PRODUCTS` and `VW_EMPLOYEE_SALES`. `VW_SALE_TOTALS` and `VW_RETURN_DETAILS` support receipts, returns, and dashboard totals. [View definitions](../database/06_create_views.sql)

`TRG_SALE_STOCK` deducts inventory on line insertion and rejects insufficient stock. `TRG_RETURN_LOG` checks return eligibility, writes the audit record, and restocks resellable units. `TRG_SALE_LIFECYCLE` enforces completion of a sale with at least one line. [Trigger definitions](../database/04_create_triggers.sql)

## Verification on December 3, 2026

The production build passed. FastAPI answered on port 8000 through Vite on port 5173. HTTP checks covered all registered application operations, validation on write endpoints, all seven report paths, and CORS preflights from both loopback hostnames on ports 5173 and 5174.

Headless Chrome opened all ten pages and confirmed each page rendered with the stylesheet loaded. After JDBC was enabled, Chrome verified the live dashboard rendered net revenue of $7,918.45, department and sales charts, and recent transactions. The POS and reports screenshots below are from the earlier browser verification with Oracle unavailable.

| Screenshot | Recorded state |
| --- | --- |
| [Dashboard](screenshots/dashboard.png) | Live Oracle dashboard with metrics and charts |
| [Point of sale](screenshots/point-of-sale.png) | Product and cart panels before database connection |
| [Mobile point of sale](screenshots/mobile-pos.png) | Checkout layout at 390 px |
| [Reports](screenshots/reports.png) | Report SQL and the failed Oracle request |

The bundled JDBC Thin driver authenticated as the application schema owner against Oracle XE 10.2.0.1.0 using the existing TCP listener on port 1521. Live queries verified 288 rows across ten tables, seven valid sequences, four valid views, three enabled and valid triggers, and zero invalid objects. All seven report queries returned data, including 9 discounted products, 20 employee summaries, 3 top-selling products, and 20 high-value sales. HTTP reads also returned live catalog, inventory, sales, and return records.

The configured OCI path had no compatible DLL. The SQL*Plus probes run from the backend session returned `ORA-12638` with the Oracle home's default Windows NTS setting and `ORA-01017` with a temporary password-only client configuration. The JDBC connection used the same backend environment credentials successfully. The verification queried the existing schema without modifying it. Management writes, checkout, and trigger behavior under new transactions were outside this connectivity verification.
