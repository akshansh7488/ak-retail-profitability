# Retail Sales & Profitability Dashboard

[Open the dashboard on Render](https://ak-retail-profitability.onrender.com)

Track net sales, profit, weighted margin, and order count on 10,000 reproducible synthetic orders or your own CSV. Filter by year, region, category, product, or discount band. Select a quarter to view its months and limit the dashboard and CSV export to that quarter. Toggle the chart between net sales, profit, and margin.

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
id,date,region,category,product,discount,quantity,sales,profit
1,2025-04-10,West,Technology,Monitors,0.15,2,40000,4500
```

For offline analysis, export the desired selection from the dashboard. The SQL loader accepts exports with positive integer order IDs. It validates the data and creates SQLite KPI views by category and discount. Install pandas in your Python environment to run the regression script on the resulting database.

```sh
python3 retail/build.py retail-orders.csv retail.db
python3 -m pip install pandas
python3 retail/regression.py retail.db
```

## Private accounts and saved datasets

The Django edition adds registration, sign-in, password changes, private CSV storage, dataset notes, and a configurable loss-rate threshold per dataset. The workspace shows whether each uploaded snapshot exceeds its threshold. Opening a snapshot loads the same interactive dashboard. The public sample still works without an account. Each account can keep five CSVs of up to 8 MB each.

For local development install Node 22 and Python 3.13, then run:

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
export SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')"
python manage.py migrate
python manage.py runserver
```

Open http://127.0.0.1:8000/workspace/. Local data lives in SQLite. The production Docker service requires a stable secret key and persistent PostgreSQL. The optional Render Blueprint in `render-accounts.yaml` uses free web compute and an externally supplied PostgreSQL connection. Use a free database project and enter its connection string in Render’s secret environment settings. Accounts use usernames and passwords. An authenticated user can change their password. Email-based recovery is not configured.
