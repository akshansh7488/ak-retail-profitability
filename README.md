# Retail Profitability Studio

Upload real retail orders, filter by product and geography, compare weighted margins, and export the active dataset. The optional sample contains 10,000 generated orders. Files are processed locally in the browser.

Run `python3 -m http.server 8000 --directory dist` from the repository root and open localhost port 8000. Render can deploy this repository as a static Blueprint using `render.yaml`.

The browser expects ISO dates and values in USD cents with `sales,profit`. Use `sales_usd,profit_usd` for dollar input. The other required columns are `id,date,region,category,product,discount,quantity`. The included SQLite ingestion script accepts the export when IDs are integers.

```sh
python3 retail/build.py retail-orders.csv retail.db
```

## Offline on macOS

Open Terminal in this folder and run `bash Run-on-Mac.command`. Visit
`http://127.0.0.1:8041` in your browser. Press Ctrl+C in Terminal to stop.
Python 3 is the only requirement for the browser app. Install it before
going offline if it is unavailable on your Mac.
