SHELL := /bin/sh

.PHONY: setup check web api preview build smoke smoke-pages docs gitflow deploy verify

setup:
	npm --prefix web ci --ignore-scripts --no-audit --no-fund
	uv sync --locked --directory api

web:
	npm --prefix web run dev

api:
	uv run --locked --directory api uvicorn main:app --host 127.0.0.1 --port 8000 --reload

build:
	npm --prefix web run build

preview: build
	npm --prefix web run preview -- --host 127.0.0.1 --port 4173 --strictPort

docs:
	python3 scripts/check_docs.py

check: docs
	uv run --locked --directory api ruff check . ../scripts
	uv run --locked --directory api ruff format --check . ../scripts
	uv run --locked --directory api pytest -q
	npm --prefix web test
	$(MAKE) build

smoke: build
	uv run --script scripts/check_offline.py

smoke-pages:
	npm --prefix web run build:pages
	uv run --script scripts/check_offline.py --pages

deploy: check
	scripts/deploy.sh

verify:
	uv run --script scripts/check_offline.py --production
	python3 scripts/check_gateway.py

gitflow:
	sh scripts/setup-gitflow.sh
