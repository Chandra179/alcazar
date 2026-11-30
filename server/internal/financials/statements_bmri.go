package financials

import (
	"regexp"
	"strconv"
	"strings"
)

var (
	bmriStatementHeading = regexp.MustCompile(`(?i)\bpt\.?\s+bank\s+mandiri\b`)
	bmriYearPair         = regexp.MustCompile(`^(?:catatan/?\s*|notes\s+)?((?:19|20)\d{2})[*)/ ]*\s+((?:19|20)\d{2})[*)/ ]*$`)
	bmriDatePair         = regexp.MustCompile(`^(?:catatan/?\s*|notes\s+)?\d{1,2}\s+[a-z]+\s+((?:19|20)\d{2})[*)/ ]*\s+\d{1,2}\s+[a-z]+\s+((?:19|20)\d{2})[*)/ ]*$`)
	bmriSpacedParen      = regexp.MustCompile(`(\(?[\d.,]+) +\)`)
)

var bmriStatementKeys = map[string]string{
	"total liabilitas":                                    "total_liabilities",
	"total ekuitas":                                       "shareholders_equity",
	"laba tahun berjalan":                                 "net_earnings",
	"laba periode berjalan":                               "net_earnings",
	"rugi tahun berjalan":                                 "net_earnings",
	"laba sebelum beban pajak":                            "income_before_tax",
	"total beban pajak - neto":                            "income_tax_expense",
	"net income for the period":                           "net_earnings",
	"dasar dan dilusian (dalam rupiah penuh)":             "reported_earnings_per_share",
	"kas bersih diperoleh dari aktivitas operasi":         "net_cash_from_operating_activities",
	"kas bersih yang diperoleh dari aktivitas operasi":    "net_cash_from_operating_activities",
	"kas bersih digunakan untuk aktivitas investasi":      "net_cash_from_investing_activities",
	"kas bersih yang digunakan untuk aktivitas investasi": "net_cash_from_investing_activities",
	"kas bersih digunakan untuk aktivitas pendanaan":      "net_cash_from_financing_activities",
	"kas bersih yang digunakan untuk aktivitas pendanaan": "net_cash_from_financing_activities",
}

type bmriStatementLayout struct{}

func bmriStatementTitle(lowerHeader string) string {
	if isEPSNote(lowerHeader) || (!strings.Contains(lowerHeader, "consolidated statement") && !strings.Contains(lowerHeader, "konsolidasian")) {
		return ""
	}
	switch {
	case strings.Contains(lowerHeader, "laporan posisi keuangan"):
		return "balance"
	case strings.Contains(lowerHeader, "laporan arus kas"):
		return "cash"
	default:
		return ""
	}
}

func (bmriStatementLayout) columns(lines []string, period, kind, audit string) ([]statementColumn, int) {
	columns, header := statementColumns(lines, period, kind, audit, bmriColumnHeader)
	if len(columns) > 0 {
		return columns, header
	}
	return bmriFallbackColumns(lines, period, kind, audit)
}

func bmriColumnHeader(lines []string, index int, kind string) statementColumnHeader {
	line := strings.TrimSpace(lines[index])
	cells := cellGap.Split(line, -1)
	if len(cells) == 1 {
		// The title can name two years above a three-column table.
		if !bmriYearPair.MatchString(strings.ToLower(line)) {
			return statementColumnHeader{}
		}
		cells = strings.Fields(line)
	}
	for i, cell := range cells {
		cells[i] = strings.TrimSpace(strings.Trim(strings.TrimSpace(cell), "*)†"))
	}
	header := statementColumnHeader{cells: cells}
	if kind != "balance" || index == 0 {
		return header
	}
	dateCells := cellGap.Split(strings.TrimSpace(lines[index-1]), -1)
	if len(dateCells) != len(cells)-1 {
		return header
	}
	for _, cell := range dateCells {
		header.dates = append(header.dates, bmriColumnDate(cell))
	}
	return header
}

func bmriColumnDate(cell string) statementColumnDate {
	month := statementMonth(cell)
	if month == 0 {
		return statementColumnDate{}
	}
	var day int
	fields := strings.Fields(strings.ReplaceAll(cell, ",", ""))
	if len(fields) == 2 {
		// The day can appear before or after the month name.
		var err error
		day, err = strconv.Atoi(fields[0])
		if err != nil {
			day, _ = strconv.Atoi(fields[1])
		}
	}
	return statementColumnDate{month: month, day: day}
}

func bmriFallbackColumns(lines []string, period, kind, audit string) ([]statementColumn, int) {
	if (len(period) != 4 && len(period) != 7) || (kind != "balance" && kind != "income" && kind != "cash") {
		return nil, 0
	}
	for i, line := range lines[:min(len(lines), 23)] {
		line = strings.ToLower(strings.TrimSpace(line))
		match := bmriYearPair.FindStringSubmatch(line)
		if match == nil && kind == "balance" {
			match = bmriDatePair.FindStringSubmatch(line)
		}
		if match == nil || match[1] != period[:4] || match[2] != previousBalancePeriod(period[:4]) {
			continue
		}
		previous := match[2] + period[4:]
		if len(period) == 7 {
			audit = "unaudited"
		}
		if kind == "balance" {
			previous = match[2]
		}
		return []statementColumn{
			consolidatedStatementColumn(period, kind, audit),
			consolidatedStatementColumn(previous, kind, audit),
		}, i
	}
	return nil, 0
}

func (bmriStatementLayout) rowCells(line string, columns int, ocr bool) (string, []string) {
	return statementCells(bmriSpacedParen.ReplaceAllString(line, "${1})"), columns, ocr)
}

func (bmriStatementLayout) noteHeading(rows *statementRowContext, label string) {
	rows.noteHeading(label)
	switch {
	case label == "laba tahun berjalan yang", label == "laba periode berjalan yang":
		rows.parentIncome = true
	case strings.HasPrefix(label, "total penghasilan komprehensif"):
		rows.wrapped = rows.wrapped[:0]
	}
}

func (bmriStatementLayout) rowKey(rows *statementRowContext, kind, label string) string {
	labels := rows.rowLabels(label)
	key := statementAliasKey(statementKeys, labels, "")
	key = statementAliasKey(bmriStatementKeys, labels, key)
	// Retain the legacy minority-interest labels accepted by the shared parser.
	key = rows.legacyProfitKey(kind, labels, key)
	if strings.Contains(strings.Join(rows.wrapped, " "), "penghasilan komprehensif") {
		rows.parentIncome = false
	}
	return rows.finishRowKey(kind, label, key)
}
