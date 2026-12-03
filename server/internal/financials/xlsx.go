package financials

import (
	"context"
	"fmt"
	"math"
	"strconv"
	"strings"

	"github.com/xuri/excelize/v2"
)

type xlsxCandidate struct {
	Sheet           string
	Cell            string
	Label           string
	Value           string
	Evidence        string
	Number          float64
	IsNumber        bool
	AmbiguousNumber bool
	Currency        string
	Unit            string
}

type xlsxCellValue struct {
	cell      string
	text      string
	number    float64
	numeric   bool
	ambiguous bool
}

func extractXLSX(ctx context.Context, filename string) ([]xlsxCandidate, error) {
	workbook, err := excelize.OpenFile(filename, excelize.Options{UnzipSizeLimit: 512 << 20, UnzipXMLSizeLimit: 8 << 20})
	if err != nil {
		return nil, fmt.Errorf("open workbook: %w", err)
	}
	defer func() { _ = workbook.Close() }()

	var candidates []xlsxCandidate
	for _, sheet := range workbook.GetSheetList() {
		rows, err := workbook.Rows(sheet)
		if err != nil {
			return nil, fmt.Errorf("read sheet %q: %w", sheet, err)
		}
		if err := func() error {
			defer rows.Close()
			rowIndex := -1
			for rows.Next() {
				rowIndex++
				if err := ctx.Err(); err != nil {
					return err
				}
				row, err := rows.Columns()
				if err != nil {
					return err
				}
				if len(candidates) >= 100_000 || rowIndex >= 100_000 {
					return fmt.Errorf("workbook extraction exceeds the supported row or candidate limit")
				}
				values := make([]xlsxCellValue, 0, len(row))
				for columnIndex, displayValue := range row {
					cellRef, err := excelize.CoordinatesToCellName(columnIndex+1, rowIndex+1)
					if err != nil {
						return fmt.Errorf("build cell address for %s row %d: %w", sheet, rowIndex+1, err)
					}
					displayValue = strings.TrimSpace(displayValue)
					if displayValue == "" {
						continue
					}
					number, numeric := ParseNumber(displayValue)
					ambiguous := numeric && ambiguousThreeDigitSeparator(strings.TrimSuffix(displayValue, "%"))
					cellType, err := workbook.GetCellType(sheet, cellRef)
					if err != nil {
						return err
					}
					if cellType == excelize.CellTypeNumber || cellType == excelize.CellTypeUnset || cellType == excelize.CellTypeFormula {
						raw, err := workbook.GetCellValue(sheet, cellRef, excelize.Options{RawCellValue: true})
						if err != nil {
							return err
						}
						if value, err := strconv.ParseFloat(raw, 64); err == nil && !math.IsInf(value, 0) && !math.IsNaN(value) {
							if strings.HasSuffix(displayValue, "%") {
								value *= 100
							}
							number, numeric, ambiguous = value, true, false
						}
					}
					values = append(values, xlsxCellValue{
						cell: cellRef, text: displayValue, number: number, numeric: numeric, ambiguous: ambiguous,
					})
				}
				label := ""
				for _, value := range values {
					if value.numeric {
						continue
					}
					if detectCanonicalKey(value.text) != "" {
						label = value.text
						break
					}
				}
				if label == "" {
					continue
				}
				var rowParts []string
				for _, value := range values {
					rowParts = append(rowParts, value.cell+"="+value.text)
				}
				evidence := strings.Join(rowParts, " | ")
				for _, value := range values {
					if !value.numeric {
						continue
					}
					currency, unit := displayedCellMetadata(value.text)
					candidates = append(candidates, xlsxCandidate{
						Sheet: sheet, Cell: value.cell, Label: label, Value: value.text,
						Evidence: evidence, Number: value.number, IsNumber: true, AmbiguousNumber: value.ambiguous,
						Currency: currency, Unit: unit,
					})
				}
			}
			return rows.Error()
		}(); err != nil {
			return nil, fmt.Errorf("read sheet %q: %w", sheet, err)
		}
	}
	return candidates, nil
}

func displayedCellMetadata(value string) (string, string) {
	lower := strings.ToLower(value)
	currency := ""
	if strings.Contains(lower, "rupiah") || strings.Contains(lower, "rp ") || strings.Contains(lower, "rp.") {
		currency = "IDR"
	}
	unit := ""
	if strings.Contains(value, "%") {
		unit = "percent"
	}
	return currency, unit
}
