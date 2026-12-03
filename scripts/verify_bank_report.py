#!/usr/bin/env python3
"""Verify that data/<company>/analysis/analysis.json meets the Alcazar bank parity standard.

Logs detailed gap/extraction diagnostics to /tmp/alcazar_verify_<company>.json
whenever any required or recommended fields are missing or '—'.
"""
import calendar
import csv
import json
import math
import re
import sys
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
ARCHIVE_FOLDERS = {"annual_reports", "audited_statements", "2026_interim", "financial_data_archives", "presentations"}
SOURCE_COLUMNS = {"period", "document_type", "local_file", "format", "direct_source_url"}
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


def verify_archive(root: Path, errors: list[str]) -> None:
    for folder in ARCHIVE_FOLDERS:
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
            if not local or path.is_absolute() or ".." in path.parts or local in seen or not (root / path).is_file():
                errors.append(f"Invalid, duplicate, or missing archive path: {local}")
            seen.add(local)
    for folder in ARCHIVE_FOLDERS:
        if not any(path.startswith(f"{folder}/") for path in seen):
            errors.append(f"Archive folder has no manifest entries: {folder}")
    for path in root.rglob("*"):
        if path.is_file() and path.suffix.lower() in {".pdf", ".xlsx", ".xlsm"}:
            relative = str(path.relative_to(root))
            if relative not in seen:
                errors.append(f"Archive document missing from manifest: {relative}")


def current_rows(section: dict) -> dict[str, str]:
    values = {}
    for table in section.get("tables", []):
        headers = table.get("headers", [])
        index = table.get("current_column")
        if type(index) is not int or not (0 < index < len(headers)):
            continue
        if headers[index].strip().lower() in {"scope", "reported scope", "change"}:
            continue
        for row in table.get("rows", []):
            if len(row) > index:
                values[row[0].get("text", "")] = row[index].get("text", "")
    return values


def require_indicators(rows: dict, required: list[str], context: str, errors: list[str]) -> None:
    for key in required:
        if _parse_num(rows.get(key, "")) is None:
            errors.append(f"{context} missing a numeric value: {key}")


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
            "dividend_value_at_cost_plus_1pp", "residual_income_value_per_share",
        }):
            errors.append(f"Bank scenario {name} has incomplete results")
            continue
        if result["dividend_value_per_share"] > 0 and not (
            0 < result["dividend_value_at_cost_plus_1pp"] < result["dividend_value_per_share"]
        ):
            errors.append(f"Bank scenario {name} has an invalid discount-rate sensitivity")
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
        credit_hit = inputs["Gross loans including group financing"] * stress["affected_loan_share"] * stress["incremental_loss_severity"]
        funding_hit = inputs["Customer deposits"] * (
            (1 - stress["deposit_runoff_share"]) * stress["deposit_repricing_share"]
            * stress["policy_rate_increase"] * stress["deposit_beta"]
            + stress["deposit_runoff_share"] * stress["replacement_funding_spread"]
        )
        stressed_earnings = earnings * (1 + assumptions["earnings_growth"]) - (credit_hit + funding_hit) * (1 - stress["tax_rate"])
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
        for year, row in enumerate(forecast, 1):
            rwa *= 1 + assumptions["rwa_growth"]
            earnings *= 1 + assumptions["earnings_growth"]
            required = rwa * assumptions["cet1_target"]
            dividends = min(earnings * assumptions["payout"], max(0, capital + earnings - required))
            capital += earnings - dividends
            check = {"rwa_idr_million": rwa, "common_earnings_idr_million": earnings, "required_cet1_idr_million": required,
                     "closing_cet1_idr_million": capital, "dividend_idr_per_share": dividends * 1e6 / shares}
            for key, expected in check.items():
                actual = _number(row.get(key))
                if actual is None or not math.isclose(actual, expected, abs_tol=1e-6):
                    errors.append(f"Bank scenario {name} year {year} {key} does not reconcile to the inputs")
    if seen != {"Downside", "Base", "Favorable"}:
        errors.append("Bank scenarios must contain exactly Downside, Base, and Favorable")

def verify(company: str) -> tuple[list[str], dict]:
    root = Path("data") / company
    path = root / "analysis" / "analysis.json"
    if not path.is_file():
        return [f"Missing file: {path}"], {"company": company, "error": f"Missing {path}"}

    with open(path, encoding="utf-8") as f:
        rep = json.load(f)

    errors: list[str] = []
    warnings: list[str] = []
    verify_archive(root, errors)

    comp = rep.get("company", {})
    if comp.get("industry") != "bank":
        errors.append(f"company.industry is {comp.get('industry')!r}, expected 'bank'")
    for field in sorted(REQUIRED_METADATA):
        if not comp.get(field):
            errors.append(f"company.{field} is missing")
    if comp.get("ticker") != company.upper() or comp.get("currency") != "IDR" or comp.get("currency_symbol") != "Rp":
        errors.append("Report issuer or currency does not match the archive")

    sections = {s.get("id"): s for s in rep.get("yearly_sections", [])}
    for sid in REQUIRED_SECTIONS:
        if sid not in sections:
            errors.append(f"Missing required section: {sid}")

    annuals = [s for s in rep.get("yearly_sections", []) if s.get("kind") == "annual"]
    annual_gaps: dict[str, list[str]] = {}
    if len(annuals) < 15:
        errors.append(f"Expected >= 15 annual sections, found {len(annuals)}")
    else:
        latest = max(annuals, key=lambda s: int(s.get("period_label", 0)))
        require_indicators(current_rows(latest), REQUIRED_LATEST_ANNUAL_METRICS,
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
    require_indicators(interim, REQUIRED_INTERIM_MEASURES, interim_id, errors)
    for suffix in (" profit", " profit · per share"):
        if not any(label.startswith("Group · January–") and label.endswith(suffix) and _parse_num(value) is not None
                   for label, value in interim.items()):
            errors.append(f"{interim_id} missing matched group{suffix}")
    if all(_parse_num(interim.get(f"Return on assets ({basis} tax)", "")) is None for basis in ("before", "after")):
        errors.append(f"{interim_id} missing a numeric and scope-labeled return on assets")
    risk = sections.get("yearly-bank-risk", {})
    require_indicators(current_rows(risk), REQUIRED_BANK_RISK_METRICS, "yearly-bank-risk", errors)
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


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: verify_bank_report.py <company> [<company> ...]", file=sys.stderr)
        return 2
    failed = False
    for company in sys.argv[1:]:
        errs, audit = verify(company)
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
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
