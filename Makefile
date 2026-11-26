# F001 setup/start and F002 quality gates. F003 establishes E2E/full verify.
.DEFAULT_GOAL := help
PYTHON ?= python

.PHONY: help setup up lint test build

help:
	@"$(PYTHON)" backend/dev.py help

setup:
	"$(PYTHON)" backend/dev.py setup

up:
	"$(PYTHON)" backend/dev.py up

lint:
	"$(PYTHON)" backend/dev.py lint

test:
	"$(PYTHON)" backend/dev.py test

build:
	"$(PYTHON)" backend/dev.py build
