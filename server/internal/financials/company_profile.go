package financials

import (
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"
	"time"

	"gopkg.in/yaml.v3"
)

// CompanyProfile describes the analyzed issuer so the pipeline and UI can
// generalize across banks and industries without hardcoded ticker constants.
type CompanyProfile struct {
	Ticker            string   `yaml:"ticker" json:"ticker"`
	Name              string   `yaml:"name,omitempty" json:"name,omitempty"`
	ShortName         string   `yaml:"short_name,omitempty" json:"short_name,omitempty"`
	Industry          string   `yaml:"industry,omitempty" json:"industry,omitempty"`
	Currency          string   `yaml:"currency,omitempty" json:"currency,omitempty"`
	CurrencySymbol    string   `yaml:"currency_symbol,omitempty" json:"currency_symbol,omitempty"`
	ListingYear       string   `yaml:"listing_year,omitempty" json:"listing_year,omitempty"`
	LatestFiscalYear  int      `yaml:"latest_fiscal_year,omitempty" json:"latest_fiscal_year,omitempty"`
	GroupInterimMonth int      `yaml:"group_interim_month,omitempty" json:"group_interim_month,omitempty"`
	BankInterimMonth  int      `yaml:"bank_interim_month,omitempty" json:"bank_interim_month,omitempty"`
	FirstFiscalYear   int      `yaml:"first_fiscal_year,omitempty" json:"-"`
	ShareBasis        string   `yaml:"share_basis,omitempty" json:"-"`
	CPIKey            string   `yaml:"cpi_key,omitempty" json:"cpi_key,omitempty"`
	Peers             []string `yaml:"peers,omitempty" json:"peers,omitempty"`
}

func defaultBBCAProfile() CompanyProfile {
	return CompanyProfile{
		Ticker:          "BBCA",
		Name:            "PT Bank Central Asia Tbk",
		ShortName:       "BCA",
		Industry:        "bank",
		Currency:        "IDR",
		CurrencySymbol:  "Rp",
		ListingYear:     "2000",
		FirstFiscalYear: 1998,
		ShareBasis:      analysisShareBasis,
		CPIKey:          "Indonesia CPI",
		Peers:           []string{"BBCA", "BBRI", "BMRI"},
	}
}

func readCompanyProfile(path string) (CompanyProfile, error) {
	var profile CompanyProfile
	file, err := os.Open(path)
	if err != nil {
		return profile, err
	}
	defer file.Close()

	decoder := yaml.NewDecoder(file)
	decoder.KnownFields(true)
	if err := decoder.Decode(&profile); err != nil {
		return profile, fmt.Errorf("parse company profile: %w", err)
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		return profile, fmt.Errorf("company profile must contain one YAML document")
	}
	profile.Ticker = strings.ToUpper(strings.TrimSpace(profile.Ticker))
	if profile.Ticker == "" {
		return profile, fmt.Errorf("company profile requires a ticker")
	}
	if profile.ShortName == "" {
		profile.ShortName = profile.Ticker
	}
	if profile.Industry == "" {
		profile.Industry = "bank"
	}
	if profile.Currency == "" {
		profile.Currency = "IDR"
	}
	if profile.CurrencySymbol == "" {
		profile.CurrencySymbol = profile.Currency
	}
	if profile.CPIKey == "" {
		profile.CPIKey = "CPI growth"
	}
	if year := profile.LatestFiscalYear; year != 0 && (year < 1901 || year >= 9999) {
		return profile, fmt.Errorf("invalid latest fiscal year %d", year)
	}
	for _, month := range []int{profile.GroupInterimMonth, profile.BankInterimMonth} {
		if month < 0 || month > 12 {
			return profile, fmt.Errorf("invalid interim month %d", month)
		}
	}
	return profile, nil
}

func (r *AnalysisReport) profile() CompanyProfile {
	if r != nil && r.Company != nil && strings.TrimSpace(r.Company.Ticker) != "" {
		return *r.Company
	}
	return defaultBBCAProfile()
}

func (r *AnalysisReport) companyTicker() string {
	return r.profile().Ticker
}

func (r *AnalysisReport) companyShortName() string {
	p := r.profile()
	if p.ShortName != "" {
		return p.ShortName
	}
	return p.Ticker
}

func (r *AnalysisReport) listingYear() string {
	p := r.profile()
	if p.ListingYear != "" {
		return p.ListingYear
	}
	return bbcaListingYear
}

func (r *AnalysisReport) cpiKey() string {
	p := r.profile()
	if p.CPIKey != "" {
		return p.CPIKey
	}
	return "Indonesia CPI"
}

func (r *AnalysisReport) shareBasis() string {
	if basis := r.profile().ShareBasis; basis != "" {
		return basis
	}
	return analysisShareBasis
}

func (r *AnalysisReport) latestFiscalYear() int {
	if year := r.profile().LatestFiscalYear; year != 0 {
		return year
	}
	if len(r.Annual) > 0 {
		if year, err := strconv.Atoi(r.Annual[len(r.Annual)-1].Period); err == nil {
			return year
		}
	}
	return 2025
}

func reportPeriod(year, month int) string {
	return fmt.Sprintf("%04d-%02d", year, month)
}

func periodLabel(period, format string) string {
	date, err := time.Parse("2006-01", period)
	if err != nil {
		return period
	}
	return date.Format(format)
}

func (r *AnalysisReport) groupInterimMonth() int {
	if month := r.profile().GroupInterimMonth; month != 0 {
		return month
	}
	return 9
}

func (r *AnalysisReport) bankInterimMonth() int {
	if month := r.profile().BankInterimMonth; month != 0 {
		return month
	}
	return 10
}
