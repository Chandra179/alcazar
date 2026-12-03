package router

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"go.uber.org/zap"
)

func TestRecoveredPanicHasSingleUnsampledObservation(t *testing.T) {
	r := NewDependencies(&DependenciesConfig{
		Logger: zap.NewNop(), MetricsToken: "test-token",
		FinancialFacts: func(c *gin.Context) { panic("fixture") },
	}).New()
	recorder := httptest.NewRecorder()
	r.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/companies/BBCA/facts", nil))
	if recorder.Code != http.StatusInternalServerError {
		t.Fatalf("panic status = %d", recorder.Code)
	}
	request := httptest.NewRequest(http.MethodGet, "/metrics", nil)
	recorder = httptest.NewRecorder()
	r.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusUnauthorized {
		t.Fatalf("unauthorized metrics status = %d", recorder.Code)
	}
	request.Header.Set("Authorization", "Bearer test-token")
	recorder = httptest.NewRecorder()
	r.ServeHTTP(recorder, request)
	for _, name := range []string{"alcazar_http_requests_total", "alcazar_http_recovered_panics_total"} {
		if want := name + `{route="/api/v1/companies/BBCA/facts",status="500"} 1`; !strings.Contains(recorder.Body.String(), want) {
			t.Fatalf("missing %q in %s", want, recorder.Body)
		}
	}
}
