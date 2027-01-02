.DEFAULT_GOAL := help
.PHONY: help setup install db-up db-down db-init db-reset dev build lint typecheck test check

help: ## Show this help
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F ':.*## ' '{printf "  %-10s %s\n", $$1, $$2}'

setup: install db-init ## Set up everything for local development (safe to re-run)

install: ## Install dependencies
	pnpm install

db-up: ## Start the local PostgreSQL (Docker)
	docker compose up -d --wait
	@docker compose exec -T db psql -U postgres -tAc "select 1 from pg_database where datname = 'miraremeal_test'" | grep -q 1 \
		|| docker compose exec -T db createdb -U postgres miraremeal_test

db-down: ## Stop the local PostgreSQL (keeps the data)
	docker compose down

.env.local:
	@sed "s/^AUTH_SECRET=.*/AUTH_SECRET=$$(openssl rand -hex 32)/" .env.example > $@
	@echo "Created $@"

# Loads the data only when there are no tables, so existing data is kept
db-init: db-up .env.local
	pnpm db:reset --if-empty

db-reset: ## Wipe the local database, then load tables and sample data
	pnpm db:reset

dev: ## Start the app at http://localhost:3000
	pnpm dev

build: ## Build for production
	pnpm build

lint: ## Run ESLint
	pnpm lint

typecheck: ## Run the TypeScript checks
	pnpm typecheck

test: ## Run the tests (wipes the test database)
	pnpm test

check: lint typecheck test ## Run lint, typecheck and tests
