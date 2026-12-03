# Multi-stage build: compile in the Rust image, ship a small runtime image.
FROM rust:1-slim AS build
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY src ./src
RUN cargo build --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/target/release/backtest-api /usr/local/bin/backtest-api
ENV PORT=8080
EXPOSE 8080
CMD ["backtest-api"]
