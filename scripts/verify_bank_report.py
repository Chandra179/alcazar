#!/usr/bin/env python3
"""Verify that data/<company>/analysis/analysis.json meets the Alcazar bank parity standard.

Logs detailed gap/extraction diagnostics to /tmp/alcazar_verify_<company>.json
whenever any required or recommended fields are missing or '—'.
"""
import argparse
import calendar
import csv
import hashlib
import json
import math
import re
from pathlib import Path
from urllib.parse import urlsplit

RATIO_BOUNDS = {
    "Low-cost deposit mix (CASA) (group)": (0.0, 100.0),
    "Capital adequacy ratio (group)": (0.0, 100.0),
    "Capital adequacy ratio (bank only)": (0.0, 100.0),
    "Gross non-performing loans (bank only)": (0.0, 100.0),
    "Net interest margin (bank only)": (0.0, 30.0),
}


def _parse_num(raw: str) -> float | None:
    s = raw.strip().replace(",", "").removeprefix("Rp").strip()
    if not s or s == "—":
        return None
    s = re.sub(r"(?:[%×T]| Rp)$", "", s).strip()
    try:
        return _number(float(s))
    except ValueError:
        return None


def _number(value: object) -> float | None:
    if type(value) in (int, float) and math.isfinite(value):
        return value
    return None

REQUIRED_SECTIONS = [
    "yearly-cover",
    "yearly-charts-growth",
    "yearly-charts-outcomes",
    "yearly-bank-risk",
    "yearly-bank-scenarios",
    "yearly-glossary",
]

REQUIRED_LATEST_ANNUAL_METRICS = [
    "Loans (group)",
    "Customer deposits (group)",
    "Low-cost deposit mix (CASA) (group)",
    "Group profit",
    "Earnings per share",
    "Return on assets",
    "Return on equity",
    "Net interest margin (bank only)",
    "Gross non-performing loans (bank only)",
    "Capital adequacy ratio (group)",
    "Share-price change",
    "Return including cash dividends",
    "Price / earnings",
    "Price / book value",
    "Dividend yield",
    "Dividend payout",
    "Return after inflation",
]

REQUIRED_BANK_RISK_METRICS = [
    "Gross Stage 2 loan share",
    "Gross Stage 3 loan share",
    "Common Equity Tier 1 (CET1)",
    "Risk-weighted assets",
    "CET1 ratio",
    "CET1 available after minimum capital",
    "Bank-specific CET1 buffer requirements",
    "Cost-to-income ratio",
    "Loan-to-deposit ratio",
    "Credit cost ratio (YTD)",
    "NPL coverage proxy",
    "Deposit cost ratio (YTD)",
    "Basel III leverage ratio",
    "Liquidity coverage ratio (LCR)",
    "Net stable funding ratio (NSFR)",
]

REQUIRED_SCENARIO_INPUTS = [
    "Common Equity Tier 1 capital",
    "Risk-weighted assets",
    "Common equity attributable to parent",
    "Closing common shares ex treasury",
    "Gross loans including group financing",
    "Customer deposits",
]

REQUIRED_INTERIM_MEASURES = [
    "Loans · group (IDR T)",
    "Capital adequacy · group",
    "Return on equity",
    "Net interest margin",
    "Gross NPL",
]

REQUIRED_METADATA = {"ticker", "name", "short_name", "industry", "currency", "currency_symbol", "listing_year", "peers"}
ARCHIVE_FOLDERS = {"annual_reports", "audited_statements", "financial_data_archives", "presentations"}
SOURCE_COLUMNS = {"period", "document_type", "local_file", "format", "direct_source_url", "issuer", "sha256"}
ASSUMPTIONS = {
    "normalized_roe", "earnings_growth", "rwa_growth", "terminal_growth", "cost_of_equity", "payout", "cet1_target",
}
STRESS_ASSUMPTIONS = {
    "affected_loan_share", "incremental_loss_severity", "policy_rate_increase", "deposit_beta",
    "deposit_repricing_share", "deposit_runoff_share", "replacement_funding_spread", "rwa_increase",
    "cet1_adjustment_idr_million", "tax_rate",
}
STRESS_RESULTS = {
    "incremental_credit_loss_idr_million", "incremental_funding_cost_idr_million",
    "stressed_common_earnings_idr_million", "stressed_cet1_idr_million", "stressed_rwa_idr_million",
    "stressed_distribution_idr_million", "cet1_headroom_idr_million",
}


def file_hash(file: Path) -> str:
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def verify_archive(root: Path, interim_year: str, errors: list[str]) -> None:
    folders = ARCHIVE_FOLDERS | {f"{interim_year}_interim"}
    for folder in folders:
        if not (root / folder).is_dir():
            errors.append(f"Missing archive folder: {folder}")
    if not (root / "README.md").is_file():
        errors.append("Missing archive README.md")
    manifest = root / "manifest.csv"
    if not manifest.is_file():
        errors.append("Missing source manifest.csv")
        return
    seen = set()
    with manifest.open(newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if set(reader.fieldnames or []) != SOURCE_COLUMNS:
            errors.append("Source manifest columns do not match the archive schema")
            return
        for row in reader:
            local = row.get("local_file") or ""
            path = Path(local)
            source = urlsplit(row.get("direct_source_url") or "")
            if not all(row.get(k) for k in SOURCE_COLUMNS) or source.scheme != "https" or not source.netloc:
                errors.append(f"Invalid source metadata for {local or 'empty path'}")
            document = root / path
            if not local or path.is_absolute() or ".." in path.parts or local in seen or document.is_symlink() or not document.is_file():
                errors.append(f"Invalid, duplicate, or missing archive path: {local}")
            elif row.get("issuer") != root.name.upper() or row.get("sha256") != file_hash(document):
                errors.append(f"Archive issuer or SHA-256 verification failed: {local}")
            seen.add(local)
    for folder in folders:
        if not any(path.startswith(f"{folder}/") for path in seen):
            errors.append(f"Archive folder has no manifest entries: {folder}")
    for path in root.rglob("*"):
        if path.is_file() and path.suffix.lower() in {".pdf", ".xlsx", ".xlsm"}:
            relative = str(path.relative_to(root))
            if relative not in seen:
                errors.append(f"Archive document missing from manifest: {relative}")


def current_cells(section: dict) -> dict[str, dict]:
    values = {}
    for table in section.get("tables", []):
        headers = table.get("headers", [])
        index = table.get("current_column")
        if type(index) is not int or not (0 < index < len(headers)):
            continue
        if headers[index].strip().lower() in {"scope", "reported scope", "change"}:
            continue
        group_rows = set(table.get("layout", {}).get("group_rows", []))
        for row_index, row in enumerate(table.get("rows", [])):
            if row_index not in group_rows and len(row) > index:
                values[row[0].get("text", "")] = row[index]
    return values


def current_rows(section: dict) -> dict[str, str]:
    return {label: cell.get("text", "") for label, cell in current_cells(section).items()}


def check_value(label: str, cell: dict, context: str, errors: list[str]) -> None:
    text = cell.get("text", "")
    match = re.fullmatch(r"(?:Rp\s*)?([+-]?\d[\d,]*(?:\.(\d+))?)\s*(?:[%×T]|Rp)?", text.strip())
    typed = _number(cell.get("value"))
    if not match or typed is None:
        errors.append(f"{context} missing a finite typed value for {label}")
        return
    precision = len(match[2] or "")
    rounded = float(match[1].replace(",", ""))
    if abs(typed - rounded) > 0.5 * 10**-precision + 1e-9:
        errors.append(f"{context} {label} display does not reconcile to its typed value")


def require_indicators(section: dict, required: list[str], context: str, errors: list[str]) -> None:
    cells = current_cells(section)
    for key in required:
        if _parse_num(cells.get(key, {}).get("text", "")) is None:
            errors.append(f"{context} missing a numeric value: {key}")
        else:
            check_value(key, cells[key], context, errors)


def verify_catalogs(report: dict, root: Path, errors: list[str]) -> None:
    shared = file_hash(Path("fundamental-analysis.yaml"))
    bank = file_hash(Path("bank-analysis.yaml"))
    if report.get("catalog_hash") != shared or report.get("reviewed_catalog_hash") != shared:
        errors.append("Snapshot fundamental catalog hash differs from the tracked YAML")
    if report.get("bank_catalog_hash") != bank:
        errors.append("Snapshot bank catalog hash differs from the tracked YAML")
    for name, catalog in (("evidence.yaml", shared), ("bank-analysis.yaml", bank)):
        proof = (root / "analysis" / name).read_text(encoding="utf-8")
        hashes = dict(re.findall(r"^(catalog_hash|facts_hash): ([a-f0-9]{64})\s*$", proof, re.M))
        if hashes != {"catalog_hash": catalog, "facts_hash": report.get("facts_hash")}:
            errors.append(f"Snapshot hashes do not match reviewed {name}")


def verify_scenarios(block: dict, company: str, sources: dict, errors: list[str]) -> None:
    period = block.get("period", "")
    if not re.fullmatch(r"20\d{2}-(?:0[1-9]|1[0-2])", period):
        errors.append("bank_scenarios.period requires an interim YYYY-MM date")
        return
    year, month = map(int, period.split("-"))
    end = f"{period}-{calendar.monthrange(year, month)[1]:02d}"
    inputs = {}
    for item in block.get("inputs", []):
        key = item.get("key")
        value = _number(item.get("value"))
        unit = "shares" if key == "Closing common shares ex treasury" else "IDR million"
        if key not in REQUIRED_SCENARIO_INPUTS or key in inputs or not value or value <= 0 or (
            item.get("period") != period or item.get("period_end") != end or
            item.get("period_type") != "balance" or item.get("basis") != "consolidated" or item.get("unit") != unit
            or item.get("source") not in sources or item.get("subject") != company.upper()
        ):
            errors.append(f"Invalid or unmatched bank scenario input: {key}")
        else:
            inputs[key] = value
    for key in REQUIRED_SCENARIO_INPUTS:
        if key not in inputs:
            errors.append(f"Missing bank scenario input: {key}")
    owner_inputs = {}
    for key, label in {
        "owned_fixed_asset_depreciation": "Owned fixed-asset depreciation",
        "fixed_asset_cash_purchases": "Fixed-asset cash purchases",
    }.items():
        item = block.get("owner_earnings_inputs", {}).get(key, {})
        value = _number(item.get("value"))
        if (value is None or value < 0 or item.get("key") != label or
            item.get("period") != str(year - 1) or item.get("period_start") != f"{year - 1}-01-01" or
            item.get("period_end") != f"{year - 1}-12-31" or item.get("period_type") != "annual" or
            item.get("basis") != "consolidated" or item.get("unit") != "IDR million" or
            item.get("source") not in sources or item.get("subject") != company.upper()):
            errors.append(f"Invalid or unmatched bank owner earnings input: {key}")
        else:
            owner_inputs[key] = value
    seen = set()
    for result in block.get("results", []):
        assumptions = result.get("assumptions", {})
        name = assumptions.get("name")
        if name in seen or name not in {"Downside", "Base", "Favorable"}:
            errors.append(f"Invalid or duplicate bank scenario name: {name}")
        seen.add(name)
        stress = assumptions.get("one_year_stress", {})
        if any(_number(assumptions.get(k)) is None for k in ASSUMPTIONS) or any(
            _number(stress.get(k)) is None for k in STRESS_ASSUMPTIONS
        ):
            errors.append(f"Bank scenario {name} has incomplete assumptions")
            continue
        if any(_number(result.get(k)) is None for k in STRESS_RESULTS | {
            "normalized_common_earnings_idr_million", "dividend_value_per_share",
            "year_one_required_cet1_retention_idr_million", "year_one_distributable_earnings_idr_million",
            "dividend_value_at_cost_plus_1pp", "residual_income_value_per_share",
        }):
            errors.append(f"Bank scenario {name} has incomplete results")
            continue
        discount = assumptions["cost_of_equity"]
        growth = assumptions["terminal_growth"]
        if not 0 <= growth < discount <= 1 or assumptions["normalized_roe"] <= 0 or assumptions["cet1_target"] <= 0 or any(
            not 0 <= assumptions[key] <= 1 for key in ASSUMPTIONS
        ) or any(not 0 <= stress[key] <= 1 for key in STRESS_ASSUMPTIONS - {"cet1_adjustment_idr_million"}):
            errors.append(f"Bank scenario {name} has rates outside supported valuation bounds")
            continue
        forecast = result.get("forecast", [])
        if [row.get("year") for row in forecast] != list(range(1, 6)):
            errors.append(f"Bank scenario {name} must have years 1 through 5")
            continue
        if len(inputs) != len(REQUIRED_SCENARIO_INPUTS):
            continue
        rwa = inputs["Risk-weighted assets"]
        earnings = inputs["Common equity attributable to parent"] * assumptions["normalized_roe"]
        capital = inputs["Common Equity Tier 1 capital"]
        shares = inputs["Closing common shares ex treasury"]
        if not math.isclose(result["normalized_common_earnings_idr_million"], earnings):
            errors.append(f"Bank scenario {name} normalized earnings do not reconcile to opening equity")
        year_one_earnings = earnings * (1 + assumptions["earnings_growth"])
        required_retention = max(0, rwa * (1 + assumptions["rwa_growth"]) * assumptions["cet1_target"] - capital)
        for key, expected in {
            "year_one_required_cet1_retention_idr_million": required_retention,
            "year_one_distributable_earnings_idr_million": max(0, year_one_earnings - required_retention),
        }.items():
            if not math.isclose(result[key], expected, abs_tol=1e-6):
                errors.append(f"Bank scenario {name} {key} does not reconcile to the Year 1 forecast")
        if len(owner_inputs) == 2:
            estimate = result.get("year_one_owner_earnings_sensitivity_idr_million", {})
            after_retention = year_one_earnings - required_retention
            for key, expected in {
                "at_depreciation": after_retention,
                "at_cash_purchases": after_retention + owner_inputs["owned_fixed_asset_depreciation"] - owner_inputs["fixed_asset_cash_purchases"],
            }.items():
                actual = _number(estimate.get(key))
                if actual is None or not math.isclose(actual, expected, abs_tol=1e-6):
                    errors.append(f"Bank scenario {name} owner earnings sensitivity {key} does not reconcile")
        credit_hit = inputs["Gross loans including group financing"] * stress["affected_loan_share"] * stress["incremental_loss_severity"]
        funding_hit = inputs["Customer deposits"] * (
            (1 - stress["deposit_runoff_share"]) * stress["deposit_repricing_share"]
            * stress["policy_rate_increase"] * stress["deposit_beta"]
            + stress["deposit_runoff_share"] * stress["replacement_funding_spread"]
        )
        stressed_earnings = year_one_earnings - (credit_hit + funding_hit) * (1 - stress["tax_rate"])
        stressed_rwa = rwa * (1 + assumptions["rwa_growth"]) * (1 + stress["rwa_increase"])
        stressed_target = stressed_rwa * assumptions["cet1_target"]
        stressed_available = capital + stressed_earnings + stress["cet1_adjustment_idr_million"]
        stressed_distribution = min(max(0, stressed_earnings * assumptions["payout"]), max(0, stressed_available - stressed_target))
        stressed_capital = stressed_available - stressed_distribution
        stress_expected = {
            "incremental_credit_loss_idr_million": credit_hit, "incremental_funding_cost_idr_million": funding_hit,
            "stressed_common_earnings_idr_million": stressed_earnings, "stressed_rwa_idr_million": stressed_rwa,
            "stressed_cet1_idr_million": stressed_capital, "stressed_distribution_idr_million": stressed_distribution,
            "cet1_headroom_idr_million": stressed_capital - stressed_target,
        }
        for key, expected in stress_expected.items():
            if not math.isclose(result[key], expected, abs_tol=1e-6):
                errors.append(f"Bank scenario {name} {key} does not reconcile to the stress assumptions")
        book = inputs["Common equity attributable to parent"]
        residual = book
        expected_dps = []
        for year, row in enumerate(forecast, 1):
            rwa *= 1 + assumptions["rwa_growth"]
            earnings *= 1 + assumptions["earnings_growth"]
            required = rwa * assumptions["cet1_target"]
            dividends = min(earnings * assumptions["payout"], max(0, capital + earnings - required))
            capital += earnings - dividends
            expected_dps.append(dividends * 1e6 / shares)
            residual += (earnings - discount * book) / (1 + discount)**year
            book += earnings - dividends
            check = {"rwa_idr_million": rwa, "common_earnings_idr_million": earnings, "required_cet1_idr_million": required,
                     "closing_cet1_idr_million": capital, "dividend_idr_per_share": dividends * 1e6 / shares}
            for key, expected in check.items():
                actual = _number(row.get(key))
                if actual is None or not math.isclose(actual, expected, abs_tol=1e-6):
                    errors.append(f"Bank scenario {name} year {year} {key} does not reconcile to the inputs")
        terminal_earnings = earnings * (1 + growth)
        retained = rwa * assumptions["cet1_target"] * growth
        terminal_dps = min(terminal_earnings * assumptions["payout"], max(0, terminal_earnings - retained)) * 1e6 / shares
        shortfall = max(0, rwa * assumptions["cet1_target"] - capital) * 1e6 / shares
        for key, rate in (("dividend_value_per_share", discount), ("dividend_value_at_cost_plus_1pp", discount + .01)):
            expected = sum(dps / (1 + rate)**year for year, dps in enumerate(expected_dps, 1))
            expected += max(0, terminal_dps / (rate - growth) - shortfall) / (1 + rate)**5
            if not math.isclose(result[key], expected, abs_tol=1e-6):
                errors.append(f"Bank scenario {name} {key} does not reconcile to the assumptions")
        residual += (terminal_earnings - discount * book) / (discount - growth) / (1 + discount)**5
        if not math.isclose(result["residual_income_value_per_share"], residual * 1e6 / shares, abs_tol=1e-6):
            errors.append(f"Bank scenario {name} residual income valuation does not reconcile to the assumptions")
    if seen != {"Downside", "Base", "Favorable"}:
        errors.append("Bank scenarios must contain exactly Downside, Base, and Favorable")

def verify(company: str, snapshots_only: bool = False) -> tuple[list[str], dict]:
    root = Path("data") / company
    path = root / "analysis" / "analysis.json"
    if not path.is_file():
        return [f"Missing file: {path}"], {"company": company, "error": f"Missing {path}"}

    with open(path, encoding="utf-8") as f:
        rep = json.load(f)

    errors: list[str] = []
    warnings: list[str] = []
    verify_catalogs(rep, root, errors)

    comp = rep.get("company", {})
    if comp.get("industry") != "bank":
        errors.append(f"company.industry is {comp.get('industry')!r}, expected 'bank'")
    for field in sorted(REQUIRED_METADATA):
        if not comp.get(field):
            errors.append(f"company.{field} is missing")
    if comp.get("ticker") != company.upper() or comp.get("currency") != "IDR" or comp.get("currency_symbol") != "Rp":
        errors.append("Report issuer or currency does not match the archive")

    section_rows = rep.get("yearly_sections", [])
    sections = {s.get("id"): s for s in section_rows}
    if len(sections) != len(section_rows) or not all(sections):
        errors.append("Yearly report section IDs must be present and unique")
    for section in section_rows:
        for label, cell in current_cells(section).items():
            if "value" in cell and _parse_num(cell.get("text", "")) is not None:
                check_value(label, cell, section.get("id", "yearly report"), errors)
    for sid in REQUIRED_SECTIONS:
        if sid not in sections:
            errors.append(f"Missing required section: {sid}")

    annuals = [s for s in rep.get("yearly_sections", []) if s.get("kind") == "annual"]
    annual_gaps: dict[str, list[str]] = {}
    latest_year = None
    if any(not re.fullmatch(r"[0-9]{4}", s.get("period_label", "")) or
           s.get("id") != "year-" + s.get("period_label", "") for s in annuals):
        errors.append("Annual sections must have a four-digit year matching the section ID")
    elif len(annuals) < 15:
        errors.append(f"Expected >= 15 annual sections, found {len(annuals)}")
    else:
        latest = max(annuals, key=lambda s: int(s.get("period_label", 0)))
        latest_year = int(latest["period_label"])
        require_indicators(latest, REQUIRED_LATEST_ANNUAL_METRICS,
                           f"Latest annual ({latest.get('period_label')})", errors)
        require_indicators(latest, ["Operating cash flow", "Fixed-asset capex"],
                           f"Latest annual ({latest.get('period_label')})", errors)

        listing_yr = int(comp.get("listing_year") or 2000)
        prev_by_metric: dict[str, tuple[int, float]] = {}
        for sec in sorted(annuals, key=lambda s: int(s.get("period_label") or 0)):
            yr = int(sec.get("period_label") or 0)
            rows = current_rows(sec)
            missing = [k for k in REQUIRED_LATEST_ANNUAL_METRICS if yr > listing_yr and _parse_num(rows.get(k, "")) is None]
            if missing:
                annual_gaps[str(yr)] = missing
            for metric, (lo, hi) in RATIO_BOUNDS.items():
                val = _parse_num(rows.get(metric, ""))
                if val is not None and not (lo <= val <= hi):
                    errors.append(f"Annual {yr} '{metric}' out of bounds [{lo}, {hi}]: {rows.get(metric)}")
            for bal_key in ("Customer deposits (group)", "Loans (group)"):
                val = _parse_num(rows.get(bal_key, ""))
                if val is not None:
                    prev = prev_by_metric.get(bal_key)
                    if prev and prev[1] > 0 and (val / prev[1]) < 0.25:
                        errors.append(
                            f"Annual {yr} '{bal_key}' dropped >75% vs {prev[0]} ({prev[1]:.2f}T -> {val:.2f}T)"
                        )
                    prev_by_metric[bal_key] = (yr, val)

    interim_section = next((s for s in sections.values() if s.get("kind") == "interim"), {})
    interim_id = interim_section.get("id", "interim")
    interim = current_rows(interim_section)
    scenario_period = rep.get("bank_scenarios", {}).get("period", "")
    interim_year = str(latest_year + 1) if latest_year is not None else scenario_period[:4]
    if not snapshots_only:
        verify_archive(root, interim_year, errors)
    if interim_id != f"year-{interim_year}" or scenario_period[:4] != interim_year:
        errors.append("Interim and scenario years must follow the latest fiscal year")
    require_indicators(interim_section, REQUIRED_INTERIM_MEASURES, interim_id, errors)
    period_match = re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])", scenario_period)
    if period_match:
        month = calendar.month_name[int(period_match[1])]
        require_indicators(interim_section, [f"Group · January–{month} {measure}" for measure in (
            "profit", "profit · per share", "operating cash flow", "fixed-asset capex")],
                           interim_id, errors)
    if all(_parse_num(interim.get(f"Return on assets ({basis} tax)", "")) is None for basis in ("before", "after")):
        errors.append(f"{interim_id} missing a numeric and scope-labeled return on assets")
    risk = sections.get("yearly-bank-risk", {})
    require_indicators(risk, REQUIRED_BANK_RISK_METRICS, "yearly-bank-risk", errors)
    group_only_ratios = {"Basel III leverage ratio", "Liquidity coverage ratio (LCR)", "Net stable funding ratio (NSFR)"}
    for table in risk.get("tables", []):
        column = table.get("current_column")
        if not column:
            continue
        periods = table.get("periods", [])
        dated = [period for period in periods if period]
        if len(set(dated)) != len(dated) or column >= len(periods) or periods[column] != scenario_period:
            errors.append("Pillar 3 dates must be unique and align with the scenario period")
        for row in table.get("rows", []):
            if row[0].get("text") in group_only_ratios and row[-1].get("text") != "Group":
                errors.append(f"{row[0]['text']} must use consolidated Pillar 3 evidence")
    peer_rows = {}
    for table in risk.get("tables", []):
        if table.get("title", "").startswith("Issuer-reported CASA"):
            peer_rows.update({row[0]["text"]: row for row in table.get("rows", []) if len(row) == 3})
    if any(peer not in peer_rows or _parse_num(peer_rows[peer][1].get("text", "")) is None or
           not peer_rows[peer][2].get("text") for peer in ("BBCA", "BMRI")):
        errors.append("yearly-bank-risk missing Issuer-reported CASA peer comparison table")

    verify_scenarios(rep.get("bank_scenarios", {}), company, rep.get("sources", {}), errors)
    scenario_tables = {t.get("title") for t in sections.get("yearly-bank-scenarios", {}).get("tables", []) if t.get("rows")}
    if not {"Valuation assumptions", "One-year stress", "Valuation in rupiah per share"} <= scenario_tables:
        errors.append("yearly-bank-scenarios missing valuation or stress tables")

    if not rep.get("sources"):
        errors.append("sources is empty")
    if not rep.get("rules"):
        errors.append("rules is empty")

    audit = {
        "company": company,
        "annual_count": len(annuals),
        "errors": errors,
        "warnings": warnings,
        "post_listing_annual_gaps": annual_gaps,
    }
    return errors, audit


def verify_assets(directory: Path, companies: list[str]) -> list[str]:
    root = directory / "__alcazar"
    manifest = json.loads((root / "reports.json").read_bytes())
    expected_companies = {"bbca", "bbri", "bmri", "bnga", "nisp"}
    if set(manifest["companies"]) != expected_companies or set(manifest["reports"]) != expected_companies:
        return ["Built report manifest does not identify all five verified banks"]
    fields = {
        "company", "catalog_hash", "facts_hash", "reviewed_catalog_hash", "bank_catalog_hash",
        "yearly_template", "yearly_sections", "bank_scenarios", "rules", "sections", "sources", "peer_comparisons",
    }
    errors = []
    for company in companies:
        asset = manifest["reports"][company]
        prefix = f"/__alcazar/versions/{company}."
        if not re.fullmatch(re.escape(prefix) + r"[a-f0-9]{64}\.json", asset):
            errors.append(f"Invalid versioned report path for {company}")
            continue
        payload = (directory / asset.lstrip("/")).read_bytes()
        if hashlib.sha256(payload).hexdigest() != asset.removeprefix(prefix).removesuffix(".json"):
            errors.append(f"Version hash mismatch for {company}")
        if (root / "reports" / f"{company}.json").read_bytes() != payload:
            errors.append(f"Compatibility report differs from the versioned report for {company}")
        source = json.loads((Path("data") / company / "analysis" / "analysis.json").read_bytes())
        projected = {key: value for key, value in source.items() if key in fields}
        projected["rules"] = [{key: value for key, value in rule.items() if key != "metric"} for rule in source["rules"]]
        if json.loads(payload) != projected:
            errors.append(f"Built report differs from the verified public projection for {company}")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--snapshots-only", action="store_true", help="skip source file hashing on sparse CI checkouts")
    parser.add_argument("--assets", type=Path, help="verify the exact public reports from a completed web build")
    parser.add_argument("companies", nargs="+", choices=("bbca", "bbri", "bmri", "bnga", "nisp"))
    options = parser.parse_args()
    failed = False
    for company in options.companies:
        errs, audit = verify(company, options.snapshots_only)
        log_path = f"/tmp/alcazar_verify_{company}.json"
        if errs or audit.get("warnings") or audit.get("post_listing_annual_gaps"):
            with open(log_path, "w", encoding="utf-8") as f:
                json.dump(audit, f, indent=2)
        if errs:
            failed = True
            print(f"[FAIL] {company} (log: {log_path}):")
            for e in errs:
                print(f"  - {e}")
        else:
            extra = f" (warnings/gaps logged to {log_path})" if (audit.get("warnings") or audit.get("post_listing_annual_gaps")) else ""
            print(f"[PASS] {company}: all bank parity checks passed{extra}")
    if options.assets:
        for error in verify_assets(options.assets, options.companies):
            failed = True
            print(f"[FAIL] {error}")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
