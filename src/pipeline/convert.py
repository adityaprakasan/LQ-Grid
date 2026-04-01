#!/usr/bin/env python3
"""
Convert documents to plain text for extraction.

Supports: .pdf, .docx, .doc, .txt, .md, .xlsx, .xls, .csv, .zip
ZIP files are extracted and each file inside is converted, preserving
the folder structure as context in the output.

Usage:
    python3 convert.py --input data/contracts/ --output data/output/texts/
    python3 convert.py --file quote.xlsx --output data/output/texts/
"""

import argparse
import csv
import io
import os
import sys
import zipfile
from pathlib import Path


SUPPORTED = {".pdf", ".docx", ".doc", ".txt", ".md", ".xlsx", ".xls", ".csv", ".zip"}


def convert_pdf(filepath: Path) -> str:
    try:
        import pdfplumber
        parts = []
        with pdfplumber.open(filepath) as pdf:
            for i, page in enumerate(pdf.pages, 1):
                text = page.extract_text() or ""
                if text.strip():
                    parts.append(f"--- Page {i} ---\n{text}")
        return "\n\n".join(parts)
    except ImportError:
        pass
    try:
        from PyPDF2 import PdfReader
        reader = PdfReader(str(filepath))
        parts = []
        for i, page in enumerate(reader.pages, 1):
            text = page.extract_text() or ""
            if text.strip():
                parts.append(f"--- Page {i} ---\n{text}")
        return "\n\n".join(parts)
    except ImportError:
        print("Install pdfplumber or PyPDF2: pip install pdfplumber")
        sys.exit(1)


def convert_docx(filepath: Path) -> str:
    try:
        from docx import Document
        doc = Document(str(filepath))
        paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
        return "\n\n".join(paragraphs)
    except ImportError:
        print("Install python-docx: pip install python-docx")
        sys.exit(1)


def convert_excel(filepath: Path) -> str:
    """Convert Excel workbook to readable text, one section per sheet."""
    try:
        import openpyxl
    except ImportError:
        print("Install openpyxl: pip install openpyxl")
        sys.exit(1)

    wb = openpyxl.load_workbook(str(filepath), data_only=True)
    parts = []
    for sheet_name in wb.sheetnames:
        ws = wb[sheet_name]
        rows = list(ws.iter_rows(values_only=True))
        # Skip fully empty sheets
        non_empty = [r for r in rows if any(c is not None and str(c).strip() for c in r)]
        if not non_empty:
            continue
        parts.append(f"=== Sheet: {sheet_name} ===")
        for row in non_empty:
            cells = [str(c) if c is not None else "" for c in row]
            parts.append(" | ".join(cells))
    return "\n".join(parts)


def convert_xls(filepath: Path) -> str:
    """Convert legacy .xls workbook to text."""
    try:
        import xlrd
    except ImportError:
        # Fall back to openpyxl for .xls if xlrd not available
        try:
            import openpyxl
            return convert_excel(filepath)
        except Exception:
            print("Install xlrd for .xls files: pip install xlrd")
            sys.exit(1)

    wb = xlrd.open_workbook(str(filepath))
    parts = []
    for sheet in wb.sheets():
        rows = []
        for rx in range(sheet.nrows):
            cells = [str(sheet.cell_value(rx, cx)) for cx in range(sheet.ncols)]
            if any(c.strip() for c in cells):
                rows.append(" | ".join(cells))
        if rows:
            parts.append(f"=== Sheet: {sheet.name} ===")
            parts.extend(rows)
    return "\n".join(parts)


def convert_csv(filepath: Path) -> str:
    """Convert CSV to pipe-delimited text."""
    text = filepath.read_text(encoding="utf-8-sig", errors="replace")
    reader = csv.reader(io.StringIO(text))
    rows = [" | ".join(cells) for cells in reader if any(c.strip() for c in cells)]
    return "\n".join(rows)


def convert_file(filepath: Path) -> str:
    suffix = filepath.suffix.lower()
    if suffix == ".pdf":
        return convert_pdf(filepath)
    elif suffix in (".docx", ".doc"):
        return convert_docx(filepath)
    elif suffix == ".xlsx":
        return convert_excel(filepath)
    elif suffix == ".xls":
        return convert_xls(filepath)
    elif suffix == ".csv":
        return convert_csv(filepath)
    elif suffix in (".txt", ".md"):
        return filepath.read_text(encoding="utf-8", errors="replace")
    else:
        print(f"Unsupported file type: {suffix} ({filepath.name})")
        return ""


def convert_zip(filepath: Path, output_dir: Path) -> int:
    """
    Extract a ZIP and convert every supported file inside.
    Folder structure is preserved as context: each output file is prefixed
    with its path within the archive so Claude understands the hierarchy.
    Returns count of files converted.
    """
    count = 0
    with zipfile.ZipFile(filepath, "r") as zf:
        # Build a tree summary for context
        entries = [e for e in zf.infolist() if not e.filename.startswith("__MACOSX")]
        dirs = sorted({str(Path(e.filename).parent) for e in entries if "/" in e.filename} - {"."})

        for entry in entries:
            if entry.is_dir():
                continue
            entry_path = Path(entry.filename)
            if entry_path.name.startswith("."):
                continue
            if entry_path.suffix.lower() not in SUPPORTED - {".zip"}:
                continue

            # Safe stem: replace path separators with double underscore
            safe_stem = entry_path.as_posix().replace("/", "__").replace(" ", "_")
            safe_stem = "".join(c for c in safe_stem if c.isalnum() or c in "._-")
            output_path = output_dir / (safe_stem + ".txt")

            with zf.open(entry) as fh:
                data = fh.read()

            # Write to temp file so converters can open it
            import tempfile
            with tempfile.NamedTemporaryFile(suffix=entry_path.suffix, delete=False) as tmp:
                tmp.write(data)
                tmp_path = Path(tmp.name)

            try:
                text = convert_file(tmp_path)
            finally:
                tmp_path.unlink(missing_ok=True)

            if text.strip():
                # Prefix with archive path context
                header = f"[Archive: {filepath.name}]\n[Path: {entry.filename}]\n"
                if dirs:
                    header += f"[Folder structure: {', '.join(dirs[:10])}]\n"
                header += "\n"
                output_path.write_text(header + text, encoding="utf-8")
                print(f"  Extracted: {entry.filename} -> {output_path.name}")
                count += 1

    return count


def sanitize_filename(name: str) -> str:
    return Path(name).name.replace("..", "").replace("/", "_")


def process_directory(input_dir: Path, output_dir: Path) -> int:
    output_dir.mkdir(parents=True, exist_ok=True)
    count = 0

    for filepath in sorted(input_dir.iterdir()):
        if filepath.name.startswith("."):
            continue
        suffix = filepath.suffix.lower()
        if suffix not in SUPPORTED:
            continue

        if suffix == ".zip":
            print(f"Extracting ZIP: {filepath.name}")
            count += convert_zip(filepath, output_dir)
            continue

        safe_name = sanitize_filename(filepath.stem) + ".txt"
        output_path = output_dir / safe_name
        print(f"Converting: {filepath.name} -> {safe_name}")
        text = convert_file(filepath)

        if text.strip():
            output_path.write_text(text, encoding="utf-8")
            count += 1
        else:
            print(f"  Warning: no text extracted from {filepath.name}")

    return count


def main():
    parser = argparse.ArgumentParser(description="Convert documents to text")
    parser.add_argument("--input", help="Input directory of documents")
    parser.add_argument("--file", help="Single file to convert")
    parser.add_argument("--output", required=True, help="Output directory")
    args = parser.parse_args()

    output_dir = Path(args.output)

    if args.file:
        filepath = Path(args.file)
        if not filepath.exists():
            print(f"File not found: {filepath}")
            sys.exit(1)
        output_dir.mkdir(parents=True, exist_ok=True)
        if filepath.suffix.lower() == ".zip":
            count = convert_zip(filepath, output_dir)
            print(f"Extracted {count} files from {filepath.name}")
        else:
            safe_name = sanitize_filename(filepath.stem) + ".txt"
            text = convert_file(filepath)
            (output_dir / safe_name).write_text(text, encoding="utf-8")
            print(f"Converted: {filepath.name} -> {safe_name}")

    elif args.input:
        input_dir = Path(args.input)
        if not input_dir.is_dir():
            print(f"Directory not found: {input_dir}")
            sys.exit(1)
        count = process_directory(input_dir, output_dir)
        print(f"\nConverted {count} files to {output_dir}")

    else:
        parser.print_help()
        sys.exit(1)


if __name__ == "__main__":
    main()
