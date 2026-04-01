"""Tests for format_for_ui.py procurement mode additions."""
import json
import sys
from pathlib import Path

import pytest

# Add pipeline dir to path
sys.path.insert(0, str(Path(__file__).parent.parent))
from format_for_ui import build_manifest


def make_schema(columns):
    return {"name": "Test", "description": "test", "columns": columns}


def make_result(doc_name, fields):
    return {"_document": doc_name, **fields}


# ── Column passthrough ─────────────────────────────────────────────────────

def test_numeric_flag_passes_through():
    schema = make_schema([{
        "id": "base_price", "label": "Base Price", "prompt": "...",
        "type": "number", "numeric": True, "lowerIsBetter": True,
    }])
    results = [make_result("vendor_a.txt", {"base_price": {"value": "1200000", "source_quote": None, "confidence": "high", "notes": None}})]
    manifest = build_manifest(schema, results)
    col = manifest["columns"][0]
    assert col["numeric"] is True
    assert col["lowerIsBetter"] is True


def test_numeric_flag_defaults_false():
    schema = make_schema([{
        "id": "counterparty", "label": "Counterparty", "prompt": "...", "type": "string",
    }])
    results = [make_result("vendor_a.txt", {"counterparty": {"value": "Siemens", "source_quote": None, "confidence": "high", "notes": None}})]
    manifest = build_manifest(schema, results)
    col = manifest["columns"][0]
    assert col["numeric"] is False
    assert col["lowerIsBetter"] is True  # default


def test_lower_is_better_false():
    schema = make_schema([{
        "id": "warranty_months", "label": "Warranty", "prompt": "...",
        "type": "number", "numeric": True, "lowerIsBetter": False,
    }])
    results = [make_result("vendor_a.txt", {"warranty_months": {"value": "24", "source_quote": None, "confidence": "high", "notes": None}})]
    manifest = build_manifest(schema, results)
    col = manifest["columns"][0]
    assert col["lowerIsBetter"] is False


# ── Procurement mode ───────────────────────────────────────────────────────

def test_procurement_mode_sets_mode_field():
    schema = make_schema([{
        "id": "base_price", "label": "Base Price", "prompt": "...", "type": "number", "numeric": True, "lowerIsBetter": True,
    }])
    results = [make_result("siemens-quote.pdf", {"base_price": {"value": "1200000", "source_quote": None, "confidence": "high", "notes": None}})]
    manifest = build_manifest(schema, results, mode="procurement")
    assert manifest["mode"] == "procurement"


def test_procurement_mode_populates_vendors():
    schema = make_schema([{
        "id": "base_price", "label": "Base Price", "prompt": "...", "type": "number", "numeric": True, "lowerIsBetter": True,
    }])
    results = [
        make_result("siemens-quote.pdf", {"base_price": {"value": "1200000", "source_quote": None, "confidence": "high", "notes": None}}),
        make_result("ge-vernova-bid.pdf", {"base_price": {"value": "1400000", "source_quote": None, "confidence": "high", "notes": None}}),
    ]
    manifest = build_manifest(schema, results, mode="procurement")
    vendors = manifest["vendors"]
    assert len(vendors) == 2
    assert vendors[0]["document"] == "siemens-quote.pdf"
    assert vendors[0]["name"] == "siemens-quote"
    assert vendors[0]["id"] == vendors[0]["id"]  # non-empty


def test_contract_review_mode_no_vendors():
    schema = make_schema([{"id": "counterparty", "label": "Counterparty", "prompt": "...", "type": "string"}])
    results = [make_result("contract.pdf", {"counterparty": {"value": "IBM", "source_quote": None, "confidence": "high", "notes": None}})]
    manifest = build_manifest(schema, results, mode="contract_review")
    assert manifest.get("mode") == "contract_review"
    assert "vendors" not in manifest


def test_default_mode_no_vendors():
    schema = make_schema([{"id": "counterparty", "label": "Counterparty", "prompt": "...", "type": "string"}])
    results = [make_result("contract.pdf", {"counterparty": {"value": "IBM", "source_quote": None, "confidence": "high", "notes": None}})]
    manifest = build_manifest(schema, results)
    assert "vendors" not in manifest
