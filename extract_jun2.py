# -*- coding: utf-8 -*-
"""Extract jun2.xlsb tables and formulas into browser-loadable JS data."""
from __future__ import annotations

import json
import math
from pathlib import Path

import openpyxl
from pyxlsb import open_workbook

ROOT = Path(__file__).resolve().parent
XLSB = ROOT.parent / "jun2.xlsb"
XLSX = ROOT / "_jun2_formulas.xlsx"
OUT = ROOT / "data.js"

FORMULA_SHEETS = ["INFO", "수능입력", "내신입력", "환산총점계산", "분석값"]
VALUE_SHEETS = [
    "참고1)응시인원및변환표준점수",
    "참고2)표준점수to환산점수",
    "참고3)환산총점to누적백분위",
]


def clean(v):
    if v is None:
        return None
    if isinstance(v, float):
        if math.isnan(v) or math.isinf(v):
            return None
        if v.is_integer() and abs(v) < 1e15:
            return int(v)
        return v
    if isinstance(v, str):
        return v
    return v


def col_letter(n: int) -> str:
    s = ""
    while n:
        n, r = divmod(n - 1, 26)
        s = chr(65 + r) + s
    return s


def dump_value_sheet(wb, name):
    rows = []
    with wb.get_sheet(name) as sh:
        for row in sh.rows():
            vals = [clean(c.v) for c in row]
            while vals and vals[-1] is None:
                vals.pop()
            rows.append(vals)
    while rows and not rows[-1]:
        rows.pop()
    return rows


def dump_formula_sheet(ws):
    formulas = {}
    values = {}
    max_r = ws.max_row or 1
    max_c = ws.max_column or 1
    # 분석값 is tall because of the cutoff table; keep formulas and constants.
    for row in ws.iter_rows(min_row=1, max_row=max_r, max_col=max_c):
        for cell in row:
            v = cell.value
            if v is None or v == "":
                continue
            addr = f"{col_letter(cell.column)}{cell.row}"
            if isinstance(v, str) and v.startswith("="):
                formulas[addr] = v
            else:
                values[addr] = clean(v)
    return {"formulas": formulas, "values": values, "maxRow": max_r, "maxCol": max_c}


def dump_programs(wb):
    programs = []
    with wb.get_sheet("전체기준분석결과") as sh:
        for i, row in enumerate(sh.rows(), 1):
            if i < 6:
                continue
            vals = [clean(c.v) for c in row]
            if len(vals) < 35 or not vals[1]:
                continue
            def g(idx):
                return vals[idx] if idx < len(vals) else None
            programs.append({
                "univ": g(1),
                "major": g(2),
                "safe": g(9),
                "expected": g(10),
                "risk": g(11),
                "safePct": g(12),
                "expectedPct": g(13),
                "riskPct": g(14),
                "hist": [g(15), g(16), g(17), g(18), g(19)],
                "kind": g(25),
                "group": g(26),
                "quota": g(27),
                "sido": g(28),
                "sigun": g(29),
                "trait": g(30),
                "univShort": g(31),
                "majorShort": g(32),
                "track": g(33),
                "conv": g(34),
                "req": g(35),
            })
    return programs


def main():
    if not XLSB.exists():
        raise SystemExit(f"missing {XLSB}")
    if not XLSX.exists():
        raise SystemExit(f"missing {XLSX}; export formulas first")

    tables = {}
    with open_workbook(str(XLSB)) as wb:
        for name in VALUE_SHEETS:
            tables[name] = dump_value_sheet(wb, name)
            print(name, "rows", len(tables[name]), "cols", max((len(r) for r in tables[name]), default=0))
        programs = dump_programs(wb)
        print("programs", len(programs))

    sheets = {}
    xwb = openpyxl.load_workbook(XLSX, data_only=False, read_only=True)
    for name in FORMULA_SHEETS:
        sheets[name] = dump_formula_sheet(xwb[name])
        print(name, "formulas", len(sheets[name]["formulas"]), "values", len(sheets[name]["values"]))
    xwb.close()

    payload = {
        "title": "정시분석",
        "source": "jun2.xlsb",
        "sheets": sheets,
        "tables": tables,
        "programs": programs,
        "defaults": {
            "국어(화작)": 112,
            "수학(확통)": 109,
            "영어": 2,
            "한국사": 2,
            "사회·문화": 60,
            "생활과 윤리": 56,
        },
    }
    OUT.write_text("window.JUN2_DATA = " + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    print("wrote", OUT, "bytes", OUT.stat().st_size)


if __name__ == "__main__":
    main()
