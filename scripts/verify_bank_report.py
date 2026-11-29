#!/usr/bin/env python3
"""Verify that data/<company>/analysis/analysis.json meets the Alcazar bank parity standard.

Logs detailed gap/extraction diagnostics to /tmp/alcazar_verify_<company>.json
whenever any required or recommended fields are missing or '—'.
"""
import json
import os
import re
import sys

RATIO_BOUNDS = {
    "Low-cost deposit mix (CASA) (group)": (0.0, 100.0),
    "Capital adequacy ratio (group)": (0.0, 100.0),
    "Capital adequacy ratio (bank only)": (0.0, 100.0),
    "Gross non-performing loans (bank only)": (0.0, 100.0),
    "Net interest margin (bank only)": (0.0, 30.0),
}


def _parse_num(raw: str) -> float | None:
    s = raw.strip().replace(",", "")
    if not s or s == "—":
        return None
    s = re.sub(r"[%×T]$", "", s).strip()
    try:
        return float(s)
    except ValueError:
        return None

REQUIRED_SECTIONS = [
    "yearly-cover",
    "yearly-charts-growth",
    "yearly-charts-outcomes",
    "year-2026",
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


def verify(company: str) -> tuple[list[str], dict]:
    path = os.path.join("data", company, "analysis", "analysis.json")
    if not os.path.exists(path):
        return [f"Missing file: {path}"], {"company": company, "error": f"Missing {path}"}

    with open(path, encoding="utf-8") as f:
        rep = json.load(f)

    errors: list[str] = []
    warnings: list[str] = []

    comp = rep.get("company", {})
    if comp.get("industry") != "bank":
        errors.append(f"company.industry is {comp.get('industry')!r}, expected 'bank'")
    if not comp.get("ticker"):
        errors.append("company.ticker is missing")

    sections = {s.get("id"): s for s in rep.get("yearly_sections", [])}
    for sid in REQUIRED_SECTIONS:
        if sid not in sections:
            errors.append(f"Missing required section: {sid}")

    annuals = [s for s in rep.get("yearly_sections", []) if s.get("kind") == "annual"]
    annual_gaps: dict[str, list[str]] = {}
    if len(annuals) < 15:
        errors.append(f"Expected >= 15 annual sections, found {len(annuals)}")
    else:
        latest = annuals[0]
        latest_rows = {
            r[0]["text"]: r[2]["text"]
            for t in latest.get("tables", [])
            for r in t.get("rows", [])
            if len(r) > 2
        }
        for k in REQUIRED_LATEST_ANNUAL_METRICS:
            if latest_rows.get(k, "—") == "—":
                errors.append(f"Latest annual ({latest.get('period_label')}) missing or '—': {k}")

        listing_yr = int(comp.get("listing_year") or 2000)
        prev_by_metric: dict[str, tuple[int, float]] = {}
        for sec in sorted(annuals, key=lambda s: int(s.get("period_label") or 0)):
            yr = int(sec.get("period_label") or 0)
            rows = {
                r[0]["text"]: r[2]["text"]
                for t in sec.get("tables", [])
                for r in t.get("rows", [])
                if len(r) > 2
            }
            missing = [k for k in REQUIRED_LATEST_ANNUAL_METRICS if yr > listing_yr and rows.get(k, "—") == "—"]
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

    br = sections.get("yearly-bank-risk", {})
    br_rows: dict[str, tuple[list[dict], int]] = {}
    for t in br.get("tables", []):
        col = t.get("current_column") or (len(t.get("headers", [])) - 1)
        for r in t.get("rows", []):
            if len(r) > 1:
                br_rows[r[0]["text"]] = (r, col)

    for k in REQUIRED_BANK_RISK_METRICS:
        if k not in br_rows:
            errors.append(f"yearly-bank-risk missing row: {k}")
        else:
            row, col = br_rows[k]
            if len(row) <= col or row[col].get("text", "—") == "—":
                warnings.append(f"yearly-bank-risk '{k}' is '—' at current_column ({col})")

    if "BBCA" not in br_rows or "BMRI" not in br_rows:
        errors.append("yearly-bank-risk missing Issuer-reported CASA peer comparison table")

    bs = rep.get("bank_scenarios", {})
    in_keys = {i.get("key") for i in bs.get("inputs", []) if isinstance(i, dict)}
    for k in REQUIRED_SCENARIO_INPUTS:
        if k not in in_keys:
            errors.append(f"bank_scenarios.inputs missing: {k}")
    if len(bs.get("results", [])) < 3:
        errors.append(f"bank_scenarios.results expected >= 3 cases, found {len(bs.get('results', []))}")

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
