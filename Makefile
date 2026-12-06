.PHONY: setup lint typecheck test

UV_RUN = uv run --locked --no-sync

setup:
	uv sync --locked
	npm ci --cache .npm-cache --no-audit --no-fund

lint:
	$(UV_RUN) ruff check contract pipeline
	$(UV_RUN) ruff format --check contract pipeline
	./node_modules/.bin/eslint contract web eslint.config.js

typecheck:
	$(UV_RUN) ty check contract pipeline
	./node_modules/.bin/tsc --project tsconfig.contract.json

test:
	$(UV_RUN) python -m unittest discover -s contract -v
