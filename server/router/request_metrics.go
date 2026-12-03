package router

import (
	"crypto/subtle"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

const recoveredPanic = "alcazar.recovered_panic"

type requestLabels struct {
	route  string
	status int
}

type requestTotals struct {
	count    uint64
	panics   uint64
	duration time.Duration
}

// Request metrics are unsampled. Labels come from registered route patterns.
type requestMetrics struct {
	mu     sync.Mutex
	totals map[requestLabels]requestTotals
}

func (m *requestMetrics) record(c *gin.Context) {
	start := time.Now()
	c.Next()
	if c.FullPath() == "/metrics" {
		return
	}
	key := requestLabels{c.FullPath(), c.Writer.Status()}
	if key.route == "" {
		key.route = "<unmatched>"
	}
	m.mu.Lock()
	total := m.totals[key]
	total.count++
	if c.GetBool(recoveredPanic) {
		total.panics++
	}
	total.duration += time.Since(start)
	m.totals[key] = total
	m.mu.Unlock()
}

func (m *requestMetrics) serve(token string) gin.HandlerFunc {
	expected := []byte(token)
	return func(c *gin.Context) {
		provided, ok := strings.CutPrefix(c.GetHeader("Authorization"), "Bearer ")
		if !ok || subtle.ConstantTimeCompare([]byte(provided), expected) != 1 {
			c.AbortWithStatus(http.StatusUnauthorized)
			return
		}
		c.Header("Cache-Control", "no-store")
		var body strings.Builder
		body.WriteString("# TYPE alcazar_http_requests_total counter\n")
		body.WriteString("# TYPE alcazar_http_request_duration_seconds_total counter\n")
		body.WriteString("# TYPE alcazar_http_recovered_panics_total counter\n")
		m.mu.Lock()
		for labels, total := range m.totals {
			suffix := fmt.Sprintf("{route=%q,status=%q}", labels.route, fmt.Sprint(labels.status))
			fmt.Fprintf(&body, "alcazar_http_requests_total%s %d\n", suffix, total.count)
			fmt.Fprintf(&body, "alcazar_http_request_duration_seconds_total%s %g\n", suffix, total.duration.Seconds())
			fmt.Fprintf(&body, "alcazar_http_recovered_panics_total%s %d\n", suffix, total.panics)
		}
		m.mu.Unlock()
		c.Data(http.StatusOK, "text/plain; version=0.0.4; charset=utf-8", []byte(body.String()))
	}
}
