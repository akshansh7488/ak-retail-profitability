# Retail Sales & Profitability Dashboard

[Open the dashboard on Render](https://ak-retail-profitability.onrender.com)

Track net sales, profit, weighted margin, and order count on 10,000 reproducible synthetic orders or your own CSV. Filter by year, region, category, product, or discount band. Select a quarter to view its months and limit the dashboard and CSV export to that quarter. Toggle the chart between net sales, profit, and margin.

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
