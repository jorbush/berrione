.DEFAULT_GOAL := help

.PHONY: help setup run dev build build-ui fmt lint test test-rust test-ui test-e2e ci clean

help: ## Show available commands
	@grep -E '^[a-zA-Z0-9_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

setup: ## Install frontend dependencies and Playwright Chromium browser
	pnpm --dir ui install
	pnpm --dir ui exec playwright install chromium

build-ui: ## Build the React/TypeScript frontend bundle into ui/dist
	pnpm --dir ui build

run: build-ui ## Build UI and launch the Berrione desktop app
	cargo run -p berrione-desktop

dev: ## Run Vite dev server + Tauri desktop app with hot reload
	@echo "Starting Vite dev server and Tauri desktop app (Ctrl+C to stop both)..."
	@bash -c 'trap "kill 0" EXIT; pnpm --dir ui dev & until curl -sf http://127.0.0.1:5173 >/dev/null 2>&1; do sleep 0.3; done; cargo run -p berrione-desktop --no-default-features'

build: build-ui ## Compile release desktop binary
	cargo build --release -p berrione-desktop

fmt: ## Format all Rust code
	cargo fmt --all

lint: ## Run Rust fmt/clippy and frontend typecheck/eslint
	cargo fmt --all -- --check
	cargo clippy --workspace --all-targets --all-features -- -D warnings
	pnpm --dir ui typecheck
	pnpm --dir ui lint

test-rust: ## Run Rust unit and wiremock integration tests
	cargo test --workspace --all-features

test-ui: ## Run frontend Vitest unit/component tests
	pnpm --dir ui test

test: test-rust test-ui ## Run all Rust and frontend unit/integration tests

test-e2e: ## Run full-stack Playwright E2E tests against live Rust backend
	pnpm --dir ui test:e2e

ci: lint test build-ui test-e2e ## Run full CI verification locally

clean: ## Remove build artifacts (target/, ui/dist/)
	cargo clean
	rm -rf ui/dist ui/playwright-report ui/test-results
