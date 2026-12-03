"""Reproduce the dashboard discount regression from the cleaned SQLite data."""
import argparse
import json
import sqlite3
from contextlib import closing
from pathlib import Path

import pandas as pd


def discount_regression(orders):
    orders = orders.assign(margin=orders["profit"] / orders["sales"])
    keys = ["category", "region"]
    variation = orders.groupby(keys)["discount"].transform("nunique")
    orders = orders.loc[variation > 1]
    strata = orders.groupby(keys).ngroups
    if len(orders) <= strata + 1:
        return None

    values = ["discount", "margin"]
    centered = orders[values] - orders.groupby(keys)[values].transform("mean")
    x, y = centered["discount"], centered["margin"]
    xx, xy, yy = float(x.dot(x)), float(x.dot(y)), float(y.dot(y))
    if xx == 0 or yy == 0:
        return None

    return {
        "effect_pp_per_10pp_discount": 10 * xy / xx,
        "within_group_r2": min(1, (xy / xx) * (xy / yy)),
        "observations": len(orders),
        "strata": strata,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    args = parser.parse_args()
    with closing(sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True)) as connection:
        orders = pd.read_sql_query(
            "SELECT category, region, discount, sales, profit FROM orders WHERE sales > 0",
            connection,
        )
    print(json.dumps(discount_regression(orders), indent=2))


if __name__ == "__main__":
    main()
