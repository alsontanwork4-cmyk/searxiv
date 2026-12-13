.PHONY: setup lint typecheck test deploy smoke prototype-review

UV_RUN = uv run --locked --no-sync
export PLAYWRIGHT_BROWSERS_PATH ?= $(CURDIR)/.playwright

setup:
	uv sync --locked
	npm ci --cache .npm-cache --no-audit --no-fund
	./node_modules/.bin/playwright install --only-shell chromium
	$(UV_RUN) python -m playwright install --only-shell chromium

lint:
	$(UV_RUN) ruff check contract pipeline
	$(UV_RUN) ruff format --check contract pipeline
	$(UV_RUN) sqlfluff lint --dialect sqlite web/migrations
	./node_modules/.bin/eslint contract web eslint.config.js

typecheck:
	$(UV_RUN) ty check contract pipeline
	./node_modules/.bin/tsc --project tsconfig.json
	./node_modules/.bin/tsc --project tsconfig.service-worker.json

test:
	$(UV_RUN) python -m unittest discover -s contract -v
	$(UV_RUN) python -m unittest discover -s pipeline -p 'test_*.py' -v
	$(UV_RUN) python -m unittest discover -s pipeline/tests -v
	node --test web/test/*.test.js

prototype-review:
	$(UV_RUN) python -m pipeline.owner_review

deploy:
	node web/deploy.js

smoke:
	node web/smoke.js
