FROM docker.io/library/golang:1.26.5 AS build

WORKDIR /src

COPY go.mod go.sum ./
RUN go mod download

COPY fundamental-analysis.yaml ./
COPY server ./server
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/alcazar-server ./server/cmd/example

FROM docker.io/library/alpine:3.22

RUN addgroup -S alcazar \
    && adduser -S -G alcazar alcazar \
    && mkdir -p /data \
    && chown alcazar:alcazar /data

WORKDIR /app
COPY --from=build --chown=alcazar:alcazar /out/alcazar-server /app/alcazar-server
COPY --from=build --chown=alcazar:alcazar /src/server/config /app/server/config
COPY --from=build --chown=alcazar:alcazar /src/fundamental-analysis.yaml /app/fundamental-analysis.yaml

ENV APP_ENVIRONMENT=prd \
    SQLITE_DSN=/data/alcazar.db

EXPOSE 8080
VOLUME ["/data"]
USER alcazar
ENTRYPOINT ["/app/alcazar-server"]
