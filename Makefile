# Local setup, development and fail-fast verification.
.DEFAULT_GOAL := help
PYTHON ?= python

.PHONY: help setup setup-browsers up lint test build e2e verify

help:
	@"$(PYTHON)" -m scripts.verify help

setup:
	"$(PYTHON)" backend/dev.py setup
	"$(PYTHON)" -m scripts.verify setup-browsers

setup-browsers:
	"$(PYTHON)" -m scripts.verify setup-browsers

up:
	"$(PYTHON)" backend/dev.py up

lint:
	"$(PYTHON)" backend/dev.py lint

test:
	"$(PYTHON)" -m scripts.verify test

build:
	"$(PYTHON)" backend/dev.py build

e2e:
	"$(PYTHON)" -m scripts.verify e2e

verify:
	"$(PYTHON)" -m scripts.verify verify
