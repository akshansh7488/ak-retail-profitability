# Retail Sales & Profitability Dashboard

[Open the dashboard on Render](https://ak-retail-profitability.onrender.com)

Download a practice dataset: [Excel (500 synthetic orders)](https://ak-retail-profitability.onrender.com/downloads/retail-practice-500.xlsx) or [CSV (500 synthetic orders)](https://ak-retail-profitability.onrender.com/downloads/retail-practice-500.csv). The Data tab also links to both files.

Track net sales, profit, weighted margin, and order count on 10,000 reproducible synthetic orders or your own CSV or Excel (.xls or .xlsx). The dashboard uses separate Overview, Customers, Analyst, Explore, and Data tabs. A compact filter drawer is available from every tab. Filter by year, region, category, product, city, customer type, unit selling price, or discount band. Select a quarter to view its months and limit the dashboard and CSV export to that quarter.

## File analyst

The Analyst tab has guided checks and an Ask your data box. It calculates totals, rankings, trends, buyer counts, losses, and anomaly checks over the current dashboard filters. Answers identify their row basis and let you inspect source orders. Unsupported questions receive an explicit limit instead of a fabricated answer. The rules flag duplicate imports, missing customer fields, zero sales, profit exceeding sales, losses without discounts or with high discounts, category unit-price outliers, and unusual monthly sales. These are deterministic checks and cannot prove an error or its cause. No paid model call or external file transfer is needed for public browser imports. This is a local question engine, not an LLM chatbot; it does not understand every arbitrary question.

Text-based PDFs can be loaded in the Data tab and searched from the Analyst tab. Responses quote short matching passages with page numbers. PDF tables are not turned into sales orders, and scanned images need OCR first. PDFs stay in the browser and are not saved to the account workspace.

## Customer behavior studio

- See distinct monthly buyers, repeat buyers, monthly regulars, average spend, and city demand. Click a city to filter the dashboard.
- Click first-time, repeat, loyal, or at-risk customer groups to narrow all dashboard measures. Group rules and time windows are explained on the page.
- Select a product to see customers with other purchases who have not yet bought it. The relevance score uses observed category purchases, recent active months, and total orders. It is a descriptive ranking, **not a probability or prediction**.
- Search customer IDs, browse a paginated customer list, and filter by city, customer type, and unit price. The sample customer IDs and histories are synthetic; imported data needs a `customer_id` column for customer measures.
- Save up to three temporary checkpoints while changing filters to compare buyers, order count, net sales, and margin side by side. Checkpoints clear when a different dataset is loaded.

## Exploratory analysis

- Compare any two numerical measures in the order-level scatter plot. Pearson correlation uses all paired rows, and the plot displays a bounded sample for large selections. Download the chart as a PNG.
- Explore distributions, medians, the middle 50%, and potential outliers using the 1.5× interquartile-range rule.
- Compare regions and categories by weighted margin, profit, sales, or order count in a clickable heatmap.
- Inspect order losses, zero-sales orders, the number of categories in the selection, and duplicates removed during import.

Exploration uses the same filters and quarter selection as the dashboard. Order margins are undefined for zero-sales orders.

## Profitability model

The dashboard uses ordinary least squares to estimate the change in order margin associated with a 10 percentage-point increase in discount. The regression removes category-by-region means and uses positive-sales orders from groups with varying discounts. Within-group R² describes the share of remaining variation explained by discount. The estimate describes an association and cannot establish causation.

The headline and table margins use total profit divided by total net sales. The regression uses individual order margins and weights each modeled order equally.

## Run locally

```sh
python3 -m http.server 8000 --directory dist
```

Open http://localhost:8000. On macOS, `bash Run-on-Mac.command` is also available and serves the dashboard on port 8041. The website runs entirely in the browser and the Render service publishes `dist` from `main`.

## Import and reproduce the analysis

The browser validates and deduplicates CSV files locally. Use one row per unique order ID and the columns below. Dates use YYYY-MM-DD, discount is a decimal from 0 to 1, and sales and profit are in USD cents. Use the alternate pair `sales_usd,profit_usd` for dollar input. The browser supports up to 50,000 rows and 8 MB.

```csv
id,date,region,category,product,discount,quantity,sales,profit,customer_id,city,customer_type
1,2025-04-10,West,Technology,Monitors,0.15,2,40000,4500,C-001,Seattle,Consumer
```

The last three columns are optional. City is treated as the order's city and can change for a customer; the customer list displays the city and type from their most recent order. Avoid putting names, email addresses, or phone numbers into customer IDs. CSV imports are processed in your browser unless you choose to upload a dataset to a signed-in workspace.

Excel `.xls` and `.xlsx` imports can select a worksheet and whether sales and profit values are dollars or cents. Common headings such as Order ID, Order Date, Product Name, Customer ID, City, and Segment are mapped automatically. If a workbook uses different headings or a title row, open **Check Excel columns** in the Data tab, set the header row, match date, product, sales, and profit, then choose **Analyze this worksheet**. Missing order ID, region, category, discount, or quantity use documented defaults. Excel date cells and repeated order IDs on separate product lines are supported; order counts then represent line items. Formulas should have saved values in the workbook. Signed-in workspaces also accept both Excel formats and convert the first valid order sheet to private CSV storage. For a manually mapped workbook, export the normalized CSV from the dashboard before saving it to a workspace.

The banner above the filters always names the active sales source. A successful browser import switches to Overview and updates sales and profit. If an import fails, the Data tab shows the reason and the banner says the previous dataset is still active. Browser imports clear on reload; use a signed-in workspace for saved datasets.

For offline analysis, export the desired selection from the dashboard. The SQL loader accepts exports with positive integer order IDs. It validates the data and creates SQLite KPI views by category and discount. Install pandas in your Python environment to run the regression script on the resulting database.

```sh
python3 retail/build.py retail-orders.csv retail.db
python3 -m pip install pandas
python3 retail/regression.py retail.db
```

## Private accounts and saved datasets

The Django edition adds registration, sign-in, password changes, private CSV storage, dataset notes, and a configurable loss-rate threshold per dataset. The workspace shows whether each uploaded snapshot exceeds its threshold. Opening a snapshot loads the same interactive dashboard. The public sample still works without an account. Each account can keep five sales datasets of up to 8 MB each; Excel is converted to CSV before saving.

For local development install Node 22 and Python 3.13, then run:

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
npm ci
export SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')"
python manage.py migrate
python manage.py runserver
```

Open http://127.0.0.1:8000/workspace/. Local data lives in SQLite. The production Docker service requires a stable secret key and persistent PostgreSQL. The optional Render Blueprint in `render-accounts.yaml` uses free web compute and an externally supplied PostgreSQL connection. Use a free database project and enter its connection string in Render’s secret environment settings. Accounts use usernames and passwords. An authenticated user can change their password. Email-based recovery is not configured.
