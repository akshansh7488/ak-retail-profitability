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

This comparison used vendor documentation and direct inspection of the retail dashboard. It did not include user interviews or controlled usability testing. The implementation prioritizes a no-login investigation that works with a public sample or a local CSV. Shared private datasets, server refresh schedules, and collaborative workspaces would require an account and data-access design beyond the existing static deployment.
