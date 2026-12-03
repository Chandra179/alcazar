GO ?= go
GOLANGCI_LINT ?= $(GO) run github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.12.0
NPM ?= npm
PODMAN ?= podman
WRANGLER ?= npx --yes wrangler@4.170.0
WRANGLER_CONFIG ?= wrangler.jsonc

BINARY ?= bin/alcazar-server
APP_ENVIRONMENT ?= dev
SQLITE_DSN ?= alcazar.db

.PHONY: all build run test lint fmt tidy verify migrate-up podman-build \
	web-install web-dev web-build web-lint web-typecheck cf-local cf-deploy

all: verify lint test build

build:
	@mkdir -p "$(dir $(BINARY))"
	CGO_ENABLED=0 $(GO) build -trimpath -o "$(BINARY)" ./server/cmd/example

run:
	APP_ENVIRONMENT="$(APP_ENVIRONMENT)" SQLITE_DSN="$(SQLITE_DSN)" $(GO) run ./server/cmd/example

test:
	$(GO) test -short -race -count=1 ./server/...

lint:
	$(GOLANGCI_LINT) run ./server/...

fmt:
	gofmt -w $$(find server -type f -name '*.go' -print)

tidy:
	$(GO) mod tidy

verify:
	$(GO) mod verify

migrate-up:
	$(GO) run -tags no_azuresql,no_clickhouse,no_libsql,no_mssql,no_mysql,no_postgres,no_vertica,no_ydb github.com/pressly/goose/v3/cmd/goose@v3.29.0 -dir server/store/migrations/sqlite sqlite3 "$(SQLITE_DSN)" up

podman-build:
	$(PODMAN) build -t alcazar-server .

web-install:
	$(NPM) --prefix web ci

web-dev:
	$(NPM) --prefix web run dev

web-build:
	$(NPM) --prefix web run build

web-lint:
	$(NPM) --prefix web run lint

web-typecheck:
	$(NPM) --prefix web run typecheck

cf-local: web-build
	$(WRANGLER) dev -c $(WRANGLER_CONFIG) --local

BANKS := bbca bbri bmri bnga nisp

verify-reports:
	python3 scripts/verify_bank_report.py $(BANKS)

.PHONY: verify-reports
cf-deploy: web-build
	python3 scripts/verify_bank_report.py --assets web/dist $(BANKS)
	$(WRANGLER) deploy -c $(WRANGLER_CONFIG)

include scripts/bbca.mk
