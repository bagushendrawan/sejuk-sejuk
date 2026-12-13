# Dashboard contracts

Examples are synthetic, not live data. Each endpoint returns `{data, meta}`; meta identifies widget type, filters, timezone and generation time. Render using any frontend chart library. Numeric values are numbers (not formatted strings); use null for unavailable averages, zero for empty count buckets. MYR chart numbers are derived from exact database decimals. Dates use MY local buckets and UTC timestamps. `from` inclusive, `to` exclusive. Limit date span and point counts.

| Task | Widget | Format | Example |
|---|---|---|---|
| 7.1 | Operational overview | kpi_cards | [JSON](widgets/7.1-overview.json) |
| 7.2 | Orders by current status | pie | [JSON](widgets/7.2-order-status.json) |
| 7.3 | Order trends | line | [JSON](widgets/7.3-order-trends.json) |
| 7.4 | Technician workload | grouped_bar | [JSON](widgets/7.4-technician-workload.json) |
| 7.5 | Technician performance | bar | [JSON](widgets/7.5-technician-performance.json) |
| 7.6 | Branch performance | grouped_bar | [JSON](widgets/7.6-branch-performance.json) |
| 7.7 | Cash received | line | [JSON](widgets/7.7-revenue.json) |
| 7.8 | Outstanding payment balances | stacked_bar | [JSON](widgets/7.8-outstanding.json) |
| 7.9 | Latest report review status | doughnut | [JSON](widgets/7.9-review-status.json) |
| 7.10 | Customer rating distribution | histogram | [JSON](widgets/7.10-customer-satisfaction.json) |
| 7.11 | Service type volumes | bar | [JSON](widgets/7.11-service-types.json) |
| 7.12 | Branch and service locations | map | [JSON](widgets/7.12-geography.json) |
| 7.13 | Recent activities | timeline | [JSON](widgets/7.13-activities.json) |
| 7.14 | My technician dashboard | kpi_cards_and_table | [JSON](widgets/7.14-technician.json) |

For mixed-unit metrics (7.5, 7.11) display one selected measure at a time or separate panels; do not plot count and MYR on one axis. Histogram bins are discrete rating counts, not continuous density. Map data is GeoJSON with [longitude, latitude] and no customer names or addresses. Avoid exposing service coordinates to unprivileged users. For 7.8 as-of history is not supported without a separate history calculation.
