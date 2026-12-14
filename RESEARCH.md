# Public dashboard research and gap analysis

The starting dashboard already supported CSV imports, filtered aggregates, exploratory charts, and regression. This review compared a first-time visitor’s path from a headline metric to supporting evidence across four reporting products.

| Reference workflow | Gap in the retail dashboard | Change delivered |
| --- | --- | --- |
| Power BI bookmarks capture filter and visual state. [Microsoft documentation](https://learn.microsoft.com/en-us/power-bi/explore-reports/end-user-bookmarks) | Reloading a URL discarded the selection. | The share action creates a bookmarkable sample URL containing the dashboard filters, drilled quarter, and performance metric. |
| Google’s report links can retain the current view and drill state. [Google documentation](https://docs.cloud.google.com/data-studio/get-a-link-to-your-report) | Sending someone the homepage required them to reproduce the analysis manually. | Opening the generated URL restores validated selections in dependency order, including product within category. Imported orders stay in the visitor’s browser. |
| Tableau Data Guide provides context as a reader selects a visualization or mark. [Tableau documentation](https://help.tableau.com/current/online/en-gb/data_guide.htm) | Aggregate profit could hide individual loss-making orders, and an unfamiliar visitor had to interpret several charts first. | A question beside the KPIs shows gross losses and the product responsible for the largest share of those losses under the active filters. |
| Metabase lets readers drill from summaries to underlying records. [Metabase documentation](https://www.metabase.com/docs/latest/questions/visualizations/drill-through) | Auditing an aggregate required downloading a CSV. | An expandable, searchable, paginated order table keeps the visitor in context and starts with the largest individual losses. |

Gross losses sum only negative order profits. Product contribution ranks losses on those orders before profitable orders offset them. This arithmetic describes the selection and does not establish a cause. The link restores the overview configuration for the deterministic public sample. Chart axis choices and local file contents are outside its scope.

## Public access and accessibility

Microsoft distinguishes a public report from an authenticated embed and documents that public viewers can access detail-level data. For this deployment, the published dataset is synthetic and links encode only its filter settings. Local CSV analysis has no upload endpoint. [Power BI public publishing](https://learn.microsoft.com/en-us/power-bi/collaborate-share/service-publish-to-web)

Microsoft’s accessible reporting workflow combines keyboard navigation, visible focus, and access to data in HTML tables. This release adds a first-focus skip link and a native order table with search and keyboard-operable pagination. The scatter plot still provides a text summary and pointer-based point inspection. A dedicated keyboard-accessible paired-values view remains a gap. [Report accessibility design](https://learn.microsoft.com/en-us/power-bi/create-reports/desktop-accessibility-creating-reports) · [Accessible report consumption](https://learn.microsoft.com/en-us/power-bi/explore-reports/desktop-accessibility-consuming-tools)

## Scope and trade-offs

This comparison used vendor documentation and direct inspection of the retail dashboard. It did not include user interviews or controlled usability testing. The dashboard now has a public sample and private saved datasets through a separate account service.

## December 2026: file analyst and next priorities

| Product evidence | Applied here | Most useful next step |
| --- | --- | --- |
| [Power Query data profiling](https://learn.microsoft.com/power-query/data-profiling-tools) surfaces column quality, distribution, and profile. | CSV/Excel import validation and an analyst panel now flag missing buyer fields, repeated IDs, zero sales, and unusual values with row evidence. | Add a full column-profile view showing null rates, distinct counts, type mismatches, and a downloadable cleaning report. |
| [Tableau Pulse](https://help.tableau.com/current/online/en-us/pulse_insights_platform_insight_types.htm) detects drivers, trends, contributors, and outliers, with guided questions. | The analyst offers question buttons and explains flagged discounts, monthly sales, and unit-price outliers. | Add period-over-period profit change decomposition by city, product, quantity, price, and discount, with evidence linked to the source rows. |
| [Power BI Copilot](https://learn.microsoft.com/en-us/power-bi/create-reports/copilot-pane-summarize-content) answers report questions and links to supporting visuals. | Guided questions use deterministic calculations from the active filters and expose affected rows. | Add free-form questions only with a governed metric layer and verifiable calculations; keep the answer linked to filters and records. |
| [dbt data tests](https://docs.getdbt.com/docs/build/data-tests) provide not-null, uniqueness, accepted-value, and relationship checks. | Required fields and duplicate rows are checked at import. | Let workspace owners save dataset-specific quality rules and thresholds, then compare each new upload against those rules. |
| [Power BI customer-retention history](https://learn.microsoft.com/en-us/dynamics365/business-central/sales-powerbi-customer-retention-history) distinguishes new, returning, lost, and recovered buyers. | The current studio shows observed monthly buyers and simple customer groups. | Add acquisition cohorts, repeat-purchase curves, lost/recovered buyers, and retention by city and product category. |
| [Power BI what-if parameters](https://learn.microsoft.com/power-bi/transform-model/desktop-what-if) let users adjust numeric inputs and see recalculated measures. | Current checkpoints compare observed filtered views. | Add a clearly labeled price-and-discount scenario simulator that holds demand fixed, then later estimate demand response only if enough experimental data exists. |

Prioritize quality profiling and period-over-period explanation before a generative chat model. They help users trust the numbers and can run on the current free hosting. A conversational model would need explicit data-access, privacy, cost, and answer-verification controls. Detection rules can identify unusual values but cannot establish an error or its cause.
