## Alcazar

Alcazar publishes reviewed financial reports for BBCA, BBRI, BMRI, BNGA, and NISP. The React frontend serves report snapshots as static assets. The Go API is a separate service.

### Frontend

```sh
make web-install
make web-dev
```

Open `http://localhost:5173`. The frontend loads a report manifest and bank snapshots from `/__alcazar`. Snapshot files live at `data/<ticker>/analysis/analysis.json`. See the bank's README for the report generation command and its published data gaps.

```sh
make web-lint web-typecheck web-build
npm test --prefix web
make verify-reports
```

Run `make cf-deploy` to validate the reports, build and deploy the static site. An incomplete required disclosure blocks deployment. Keep the previous Cloudflare deployment available to roll back the manifest and its content-addressed assets together.

### API

```sh
make run
```

The development API listens on `http://localhost:8080`. It supports an empty local database and enables the sample write route. Production readiness requires a BBCA database with the financial catalog and approved facts. The production API serves approved BBCA financial data and exposes `/health` and `/ready`.

During provisioning, use `make bbca-import` to bind a fresh database to BBCA and import source documents. Apply a current reviewed fact export before serving the API. To adopt an existing database, confirm the issuer using its source inventory and explicitly bind it:

```sh
go run ./server/cmd/bbca bind-issuer --db /path/to/verified-bbca.db --issuer BBCA
```

Mount the database at the path configured by `SQLITE_DSN`. Use a single maintenance writer and make an SQLite-aware backup before migrations or deployment. The current issuer migration is additive. Restore a compatible database backup if a rollback needs the previous SQLite contents.

### Report periods and source review

Company profiles can specify `latest_fiscal_year`, `group_interim_month`, and `bank_interim_month`. When advancing a report, review the associated period data and stories, regenerate the snapshot, and run the report verifier before publication.

Re-export pending review CSV files after changing source metadata or upgrading the reviewer. The approval revision includes source provenance. Source display columns may be prefixed to keep text literal in spreadsheet applications. Approval uses the separate canonical columns.
