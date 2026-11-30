package financials

import (
	"regexp"
	"strings"
)

var bbcaStatementHeading = regexp.MustCompile(`(?i)\bpt\s+bank\s+ce\s*ntral\s+asia\b`)

type bbcaStatementLayout struct{}

func (bbcaStatementLayout) columns(lines []string, period, kind, audit string) ([]statementColumn, int) {
	return statementColumns(lines, period, kind, audit, bbcaColumnHeader)
}

func bbcaColumnHeader(lines []string, index int, _ string) statementColumnHeader {
	line := lines[index]
	cells := cellGap.Split(strings.TrimSpace(line), -1)
	if len(cells) == 1 {
		cells = strings.Fields(line)
	}
	for i, cell := range cells {
		cells[i] = strings.Trim(strings.TrimSpace(cell), "*)†")
	}
	return statementColumnHeader{cells: cells}
}

func (bbcaStatementLayout) rowCells(line string, columns int, ocr bool) (string, []string) {
	return statementCells(line, columns, ocr)
}

func (bbcaStatementLayout) noteHeading(rows *statementRowContext, label string) {
	rows.noteHeading(label)
}

func (bbcaStatementLayout) rowKey(rows *statementRowContext, kind, label string) string {
	labels := rows.rowLabels(label)
	key := statementAliasKey(statementKeys, labels, "")
	key = rows.legacyProfitKey(kind, labels, key)
	return rows.finishRowKey(kind, label, key)
}

// Older BCA statements give group profit before deducting minority interests,
// then label the remaining profit "laba bersih".
func (rows *statementRowContext) legacyProfitKey(kind string, labels [3]string, key string) string {
	if kind != "income" {
		return key
	}
	if strings.HasPrefix(labels[1], "laba sebelum bagian laba hak minoritas") {
		rows.legacyMinorityProfit = true
		return "net_earnings"
	}
	if rows.legacyMinorityProfit && labels[0] == "laba bersih" {
		return "net_income_available_to_common_shareholders"
	}
	return key
}
