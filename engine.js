(function (global) {
  "use strict";

  const ERR = {
    NA: { err: "#N/A" },
    VALUE: { err: "#VALUE!" },
    DIV0: { err: "#DIV/0!" },
    REF: { err: "#REF!" },
    NAME: { err: "#NAME?" },
    NUM: { err: "#NUM!" },
  };

  function isErr(v) {
    return v && typeof v === "object" && v.err;
  }
  function isRange(v) {
    return v && typeof v === "object" && v.range;
  }

  function colToNum(col) {
    let n = 0;
    for (let i = 0; i < col.length; i++) n = n * 26 + (col.charCodeAt(i) - 64);
    return n;
  }
  function numToCol(n) {
    let s = "";
    while (n > 0) {
      const r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }
  function addrOf(c, r) {
    return numToCol(c) + r;
  }

  function toNumber(v) {
    if (isErr(v)) return v;
    if (v == null || v === "") return 0;
    if (typeof v === "number") return v;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "string") {
      const t = v.trim().replace(/,/g, "");
      if (t === "") return 0;
      const n = Number(t);
      return Number.isFinite(n) ? n : ERR.VALUE;
    }
    if (isRange(v)) return toNumber(firstScalar(v));
    return ERR.VALUE;
  }
  function toText(v) {
    if (isErr(v)) return v;
    if (v == null) return "";
    if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
    if (isRange(v)) return toText(firstScalar(v));
    return String(v);
  }
  function toBool(v) {
    if (isErr(v)) return v;
    if (typeof v === "boolean") return v;
    if (v == null || v === "") return false;
    if (typeof v === "number") return v !== 0;
    if (typeof v === "string") {
      const u = v.toUpperCase();
      if (u === "TRUE") return true;
      if (u === "FALSE") return false;
      return ERR.VALUE;
    }
    return ERR.VALUE;
  }
  function firstScalar(range) {
    if (!range.rows.length || !range.rows[0].length) return null;
    return range.rows[0][0];
  }
  function flatten(v) {
    if (isRange(v)) {
      const out = [];
      for (const row of v.rows) for (const cell of row) out.push(cell);
      return out;
    }
    if (Array.isArray(v)) return v;
    return [v];
  }
  function excelEq(a, b) {
    if (isErr(a) || isErr(b)) return false;
    if (a == null) a = "";
    if (b == null) b = "";
    if (typeof a === "number" || typeof b === "number") {
      const na = toNumber(a), nb = toNumber(b);
      if (isErr(na) || isErr(nb)) return String(a) === String(b);
      return na === nb;
    }
    return String(a) === String(b);
  }
  function cmp(a, b) {
    if (a == null) a = typeof b === "number" ? 0 : "";
    if (b == null) b = typeof a === "number" ? 0 : "";
    if (typeof a === "number" && typeof b === "number") return a === b ? 0 : a < b ? -1 : 1;
    const na = typeof a === "number" ? a : Number(a);
    const nb = typeof b === "number" ? b : Number(b);
    if (Number.isFinite(na) && Number.isFinite(nb) && a !== "" && b !== "") {
      return na === nb ? 0 : na < nb ? -1 : 1;
    }
    const sa = String(a), sb = String(b);
    return sa === sb ? 0 : sa < sb ? -1 : 1;
  }

  class Tokenizer {
    constructor(src) {
      this.s = src[0] === "=" ? src.slice(1) : src;
      this.i = 0;
    }
    peek() {
      return this.s[this.i] || "";
    }
    get() {
      return this.s[this.i++] || "";
    }
    skip() {
      while (this.peek() === " " || this.peek() === "\n" || this.peek() === "\r" || this.peek() === "\t") this.i++;
    }
    next() {
      this.skip();
      const c = this.peek();
      if (!c) return { t: "eof" };
      if (c === '"' ) {
        this.get();
        let out = "";
        while (this.peek()) {
          const ch = this.get();
          if (ch === '"') {
            if (this.peek() === '"') { this.get(); out += '"'; }
            else break;
          } else out += ch;
        }
        return { t: "str", v: out };
      }
      if ((c >= "0" && c <= "9") || (c === "." && this.s[this.i + 1] >= "0" && this.s[this.i + 1] <= "9")) {
        let n = "";
        while ((this.peek() >= "0" && this.peek() <= "9") || this.peek() === ".") n += this.get();
        if (this.peek() === "%") { this.get(); return { t: "num", v: Number(n) / 100 }; }
        return { t: "num", v: Number(n) };
      }
      if (c === "'") {
        this.get();
        let name = "";
        while (this.peek() && this.peek() !== "'") name += this.get();
        if (this.peek() === "'") this.get();
        this.skip();
        if (this.peek() === "!") { this.get(); return { t: "sheet", v: name }; }
        return { t: "str", v: name };
      }
      if (/[A-Za-z_가-힣\\]/.test(c) || c === "$") {
        let id = "";
        while (/[A-Za-z0-9_가-힣.$]/.test(this.peek())) id += this.get();
        this.skip();
        if (this.peek() === "!") { this.get(); return { t: "sheet", v: id.replace(/\$/g, "") }; }
        if (this.peek() === "(") return { t: "fn", v: id.toUpperCase() };
        const up = id.toUpperCase();
        if (up === "TRUE" || up === "FALSE") return { t: "bool", v: up === "TRUE" };
        return { t: "id", v: id };
      }
      const two = this.s.slice(this.i, this.i + 2);
      if (two === "<=" || two === ">=" || two === "<>") { this.i += 2; return { t: "op", v: two }; }
      this.get();
      if ("+-*/^&=<>(),:%".includes(c)) return { t: "op", v: c };
      return { t: "op", v: c };
    }
  }

  class Parser {
    constructor(src) {
      this.tz = new Tokenizer(src);
      this.tok = this.tz.next();
    }
    eat(type, val) {
      const cur = this.tok;
      if (type && cur.t !== type) throw new Error("parse " + JSON.stringify(cur) + " in " + this.tz.s);
      if (val && cur.v !== val) throw new Error("parse expected " + val);
      this.tok = this.tz.next();
      return cur;
    }
    parse() {
      const n = this.cmp();
      return n;
    }
    cmp() {
      let n = this.concat();
      while (this.tok.t === "op" && ["=", "<>", "<", ">", "<=", ">="].includes(this.tok.v)) {
        const op = this.eat("op").v;
        n = { k: "bin", op, a: n, b: this.concat() };
      }
      return n;
    }
    concat() {
      let n = this.add();
      while (this.tok.t === "op" && this.tok.v === "&") {
        this.eat("op");
        n = { k: "bin", op: "&", a: n, b: this.add() };
      }
      return n;
    }
    add() {
      let n = this.mul();
      while (this.tok.t === "op" && (this.tok.v === "+" || this.tok.v === "-")) {
        const op = this.eat("op").v;
        n = { k: "bin", op, a: n, b: this.mul() };
      }
      return n;
    }
    mul() {
      let n = this.pow();
      while (this.tok.t === "op" && (this.tok.v === "*" || this.tok.v === "/")) {
        const op = this.eat("op").v;
        n = { k: "bin", op, a: n, b: this.pow() };
      }
      return n;
    }
    pow() {
      let n = this.unary();
      if (this.tok.t === "op" && this.tok.v === "^") {
        this.eat("op");
        n = { k: "bin", op: "^", a: n, b: this.pow() };
      }
      return n;
    }
    unary() {
      if (this.tok.t === "op" && (this.tok.v === "+" || this.tok.v === "-")) {
        const op = this.eat("op").v;
        return { k: "un", op, a: this.unary() };
      }
      let n = this.primary();
      if (this.tok.t === "op" && this.tok.v === "%") {
        this.eat("op");
        n = { k: "un", op: "%", a: n };
      }
      return n;
    }
    primary() {
      const tok = this.tok;
      if (tok.t === "num") { this.eat("num"); return { k: "num", v: tok.v }; }
      if (tok.t === "str") { this.eat("str"); return { k: "str", v: tok.v }; }
      if (tok.t === "bool") { this.eat("bool"); return { k: "bool", v: tok.v }; }
      if (tok.t === "fn") {
        const name = this.eat("fn").v;
        this.eat("op", "(");
        const args = [];
        if (!(this.tok.t === "op" && this.tok.v === ")")) {
          args.push(this.cmp());
          while (this.tok.t === "op" && this.tok.v === ",") {
            this.eat("op");
            if (this.tok.t === "op" && this.tok.v === ")") args.push({ k: "blank" });
            else args.push(this.cmp());
          }
        }
        this.eat("op", ")");
        return { k: "fn", name, args };
      }
      if (tok.t === "sheet" || tok.t === "id") {
        return this.ref();
      }
      if (tok.t === "op" && tok.v === "(") {
        this.eat("op");
        const first = this.cmp();
        if (this.tok.t === "op" && this.tok.v === ",") {
          const items = [first];
          while (this.tok.t === "op" && this.tok.v === ",") {
            this.eat("op");
            items.push(this.cmp());
          }
          this.eat("op", ")");
          return { k: "arr", items };
        }
        this.eat("op", ")");
        return first;
      }
      throw new Error("primary " + JSON.stringify(tok) + " in " + this.tz.s);
    }
    ref() {
      let sheet = null;
      if (this.tok.t === "sheet") sheet = this.eat("sheet").v;
      const id = this.eat("id").v.replace(/\$/g, "").toUpperCase();
      let a = parseRef(id);
      if (!a) return { k: "name", v: id };
      if (this.tok.t === "op" && this.tok.v === ":") {
        this.eat("op");
        let sheet2 = sheet;
        if (this.tok.t === "sheet") sheet2 = this.eat("sheet").v;
        const id2 = this.eat("id").v.replace(/\$/g, "").toUpperCase();
        const b = parseRef(id2);
        return { k: "range", sheet: sheet2 || sheet, a, b };
      }
      return { k: "cell", sheet, a };
    }
  }

  function parseRef(id) {
    let m = /^([A-Z]{1,3})(\d+)$/.exec(id);
    if (m) return { c: colToNum(m[1]), r: Number(m[2]), cAbs: false, rAbs: false, colOnly: false, rowOnly: false };
    m = /^([A-Z]{1,3})$/.exec(id);
    if (m) return { c: colToNum(m[1]), r: null, colOnly: true };
    m = /^(\d+)$/.exec(id);
    if (m) return { c: null, r: Number(m[1]), rowOnly: true };
    return null;
  }

  function Workbook(data) {
    this.data = data;
    this.cache = Object.create(null);
    this.computing = Object.create(null);
    this.parsed = Object.create(null);
    this.overrides = Object.create(null);
    this.tableIndex = Object.create(null);
    this.rangeCache = Object.create(null);
    this.lookupCache = Object.create(null);
    this.buildTables();
  }

  Workbook.prototype.buildTables = function () {
    for (const [name, rows] of Object.entries(this.data.tables)) {
      this.tableIndex[name] = rows;
    }
  };

  Workbook.prototype.key = function (sheet, addr) {
    return sheet + "!" + addr;
  };

  Workbook.prototype.setInput = function (sheet, addr, value) {
    const k = this.key(sheet, addr);
    if (value === "" || value == null) this.overrides[k] = null;
    else     this.overrides[k] = value;
    this.cache = Object.create(null);
    this.rangeCache = Object.create(null);
    this.lookupCache = Object.create(null);
  };

  Workbook.prototype.clearInputs = function () {
    this.overrides = Object.create(null);
    this.cache = Object.create(null);
    this.rangeCache = Object.create(null);
    this.lookupCache = Object.create(null);
  };

  Workbook.prototype.tableValue = function (sheet, c, r) {
    const rows = this.tableIndex[sheet];
    if (!rows) return undefined;
    const row = rows[r - 1];
    if (!row) return null;
    const v = row[c - 1];
    return v === undefined ? null : v;
  };

  Workbook.prototype.raw = function (sheet, addr) {
    const k = this.key(sheet, addr);
    if (Object.prototype.hasOwnProperty.call(this.overrides, k)) return { override: this.overrides[k] };
    const sh = this.data.sheets[sheet];
    if (sh) {
      if (sh.formulas[addr]) return { formula: sh.formulas[addr] };
      if (Object.prototype.hasOwnProperty.call(sh.values, addr)) return { value: sh.values[addr] };
      return { value: null };
    }
    if (this.tableIndex[sheet]) {
      const m = /^([A-Z]+)(\d+)$/.exec(addr);
      return { value: this.tableValue(sheet, colToNum(m[1]), Number(m[2])) };
    }
    return { value: null };
  };

  Workbook.prototype.get = function (sheet, addr, ctx) {
    const k = this.key(sheet, addr);
    if (Object.prototype.hasOwnProperty.call(this.cache, k)) return this.cache[k];
    if (this.tableIndex[sheet] && !Object.prototype.hasOwnProperty.call(this.overrides, k)) {
      const m = /^([A-Z]+)(\d+)$/.exec(addr);
      const v = m ? this.tableValue(sheet, colToNum(m[1]), Number(m[2])) : null;
      this.cache[k] = v;
      return v;
    }
    if (this.computing[k]) return ERR.REF;
    const raw = this.raw(sheet, addr);
    if (raw.override !== undefined) {
      this.cache[k] = raw.override;
      return raw.override;
    }
    if (raw.formula) {
      this.computing[k] = true;
      let ast = this.parsed[raw.formula];
      if (!ast) {
        ast = new Parser(raw.formula).parse();
        this.parsed[raw.formula] = ast;
      }
      const m = /^([A-Z]+)(\d+)$/.exec(addr);
      const val = this.eval(ast, { sheet, addr, c: colToNum(m[1]), r: Number(m[2]) });
      this.computing[k] = false;
      this.cache[k] = val;
      return val;
    }
    this.cache[k] = raw.value;
    return raw.value;
  };

  Workbook.prototype.rangeValues = function (sheet, a, b) {
    let c1, c2, r1, r2;
    if (a.colOnly || b.colOnly) {
      c1 = Math.min(a.c, b.c); c2 = Math.max(a.c, b.c);
      r1 = 1; r2 = this.sheetMaxRow(sheet);
    } else if (a.rowOnly || b.rowOnly) {
      r1 = Math.min(a.r, b.r); r2 = Math.max(a.r, b.r);
      c1 = 1; c2 = this.sheetMaxCol(sheet);
    } else {
      c1 = Math.min(a.c, b.c); c2 = Math.max(a.c, b.c);
      r1 = Math.min(a.r, b.r); r2 = Math.max(a.r, b.r);
    }
    const maxR = this.sheetMaxRow(sheet);
    const maxC = this.sheetMaxCol(sheet);
    if (r2 > maxR) r2 = maxR;
    if (c2 > maxC) c2 = maxC;
    if (r1 < 1) r1 = 1;
    if (c1 < 1) c1 = 1;
    const rk = sheet + "|" + c1 + "|" + r1 + "|" + c2 + "|" + r2;
    if (this.rangeCache[rk]) return this.rangeCache[rk];
    const rows = [];
    if (this.tableIndex[sheet]) {
      const table = this.tableIndex[sheet];
      for (let r = r1; r <= r2; r++) {
        const src = table[r - 1] || [];
        const row = [];
        for (let c = c1; c <= c2; c++) row.push(src[c - 1] === undefined ? null : src[c - 1]);
        rows.push(row);
      }
    } else {
      for (let r = r1; r <= r2; r++) {
        const row = [];
        for (let c = c1; c <= c2; c++) row.push(this.get(sheet, addrOf(c, r)));
        rows.push(row);
      }
    }
    const range = { range: true, sheet, c1, r1, c2, r2, rows };
    this.rangeCache[rk] = range;
    return range;
  };

  Workbook.prototype.sheetMaxRow = function (sheet) {
    if (this.data.sheets[sheet]) return this.data.sheets[sheet].maxRow || 1;
    if (this.tableIndex[sheet]) return this.tableIndex[sheet].length;
    return 1;
  };
  Workbook.prototype.sheetMaxCol = function (sheet) {
    if (this.data.sheets[sheet]) return this.data.sheets[sheet].maxCol || 1;
    if (this.tableIndex[sheet]) return Math.max(...this.tableIndex[sheet].map((r) => r.length), 1);
    return 1;
  };

  Workbook.prototype.eval = function (node, ctx) {
    if (!node) return null;
    switch (node.k) {
      case "num": return node.v;
      case "str": return node.v;
      case "bool": return node.v;
      case "blank": return null;
      case "cell": {
        const sheet = node.sheet || ctx.sheet;
        if (node.a.colOnly || node.a.rowOnly) return ERR.REF;
        return this.get(sheet, addrOf(node.a.c, node.a.r), ctx);
      }
      case "range": {
        const sheet = node.sheet || ctx.sheet;
        return this.rangeValues(sheet, node.a, node.b);
      }
      case "arr": {
        const rows = [node.items.map((it) => this.scalar(this.eval(it, ctx)))];
        return { range: true, rows };
      }
      case "un": {
        const v = this.scalar(this.eval(node.a, ctx));
        if (isErr(v)) return v;
        if (node.op === "%") {
          const n = toNumber(v); return isErr(n) ? n : n / 100;
        }
        const n = toNumber(v);
        if (isErr(n)) return n;
        return node.op === "-" ? -n : n;
      }
      case "bin": return this.bin(node, ctx);
      case "fn": return this.fn(node, ctx);
      default: return ERR.VALUE;
    }
  };

  Workbook.prototype.scalar = function (v) {
    if (isRange(v)) return firstScalar(v);
    return v;
  };

  Workbook.prototype.bin = function (node, ctx) {
    if (node.op === "&") {
      const a = toText(this.scalar(this.eval(node.a, ctx)));
      const b = toText(this.scalar(this.eval(node.b, ctx)));
      if (isErr(a)) return a;
      if (isErr(b)) return b;
      return a + b;
    }
    const a0 = this.scalar(this.eval(node.a, ctx));
    const b0 = this.scalar(this.eval(node.b, ctx));
    if (isErr(a0)) return a0;
    if (isErr(b0)) return b0;
    if (["=", "<>", "<", ">", "<=", ">="].includes(node.op)) {
      const c = cmp(a0 == null ? (typeof b0 === "number" ? 0 : "") : a0, b0 == null ? (typeof a0 === "number" ? 0 : "") : b0);
      if (node.op === "=") return excelEq(a0, b0);
      if (node.op === "<>") return !excelEq(a0, b0);
      if (node.op === "<") return c < 0;
      if (node.op === ">") return c > 0;
      if (node.op === "<=") return c <= 0;
      if (node.op === ">=") return c >= 0;
    }
    const a = toNumber(a0), b = toNumber(b0);
    if (isErr(a)) return a;
    if (isErr(b)) return b;
    if (node.op === "+") return a + b;
    if (node.op === "-") return a - b;
    if (node.op === "*") return a * b;
    if (node.op === "/") return b === 0 ? ERR.DIV0 : a / b;
    if (node.op === "^") return Math.pow(a, b);
    return ERR.VALUE;
  };

  Workbook.prototype.fn = function (node, ctx) {
    const name = node.name;
    const args = node.args;
    const ev = (i) => this.eval(args[i], ctx);
    const sc = (i) => this.scalar(ev(i));

    if (name === "IF") {
      const cond = toBool(sc(0));
      if (isErr(cond)) return cond;
      if (cond) return args[1] ? this.scalar(ev(1)) : true;
      return args[2] ? this.scalar(ev(2)) : false;
    }
    if (name === "IFERROR") {
      const v = this.scalar(ev(0));
      if (isErr(v)) return args[1] ? this.scalar(ev(1)) : null;
      return v;
    }
    if (name === "AND" || name === "OR") {
      let saw = false;
      for (let i = 0; i < args.length; i++) {
        const vals = flatten(ev(i));
        for (const raw of vals) {
          if (raw == null || raw === "") continue;
          const b = toBool(raw);
          if (isErr(b)) return b;
          saw = true;
          if (name === "AND" && !b) return false;
          if (name === "OR" && b) return true;
        }
      }
      return name === "AND" ? (saw ? true : ERR.VALUE) : false;
    }
    if (name === "NOT") {
      const b = toBool(sc(0));
      return isErr(b) ? b : !b;
    }
    if (name === "CONCATENATE") {
      let s = "";
      for (let i = 0; i < args.length; i++) {
        const t = toText(sc(i));
        if (isErr(t)) return t;
        s += t;
      }
      return s;
    }
    if (name === "FIND" || name === "SEARCH") {
      const needle = toText(sc(0));
      const hay = toText(sc(1));
      if (isErr(needle) || isErr(hay)) return needle.err ? needle : hay;
      const start = args[2] ? toNumber(sc(2)) : 1;
      const h = name === "SEARCH" ? hay.toUpperCase() : hay;
      const n = name === "SEARCH" ? needle.toUpperCase() : needle;
      const idx = h.indexOf(n, start - 1);
      return idx < 0 ? ERR.VALUE : idx + 1;
    }
    if (name === "MID") {
      const t = toText(sc(0));
      const start = toNumber(sc(1));
      const len = toNumber(sc(2));
      if ([t, start, len].some(isErr)) return ERR.VALUE;
      return t.substr(start - 1, len);
    }
    if (name === "SUBSTITUTE") {
      const t = toText(sc(0));
      const a = toText(sc(1));
      const b = toText(sc(2));
      return t.split(a).join(b);
    }
    if (name === "ROW") {
      if (!args.length) return ctx.r;
      const ref = args[0];
      if (ref.k === "cell") return ref.a.r;
      if (ref.k === "range") return ref.a.r || 1;
      return ctx.r;
    }
    if (name === "SUM" || name === "AVERAGE" || name === "MAX" || name === "MIN" || name === "COUNT") {
      const nums = [];
      for (let i = 0; i < args.length; i++) {
        for (const raw of flatten(ev(i))) {
          if (raw == null || raw === "") continue;
          if (isErr(raw)) return raw;
          if (typeof raw === "string" && name !== "COUNT") continue;
          const n = toNumber(raw);
          if (isErr(n)) {
            if (name === "COUNT") continue;
            return n;
          }
          if (typeof raw === "number" || typeof raw === "boolean" || (typeof raw === "string" && raw.trim() !== "" && Number.isFinite(Number(raw)))) nums.push(n);
        }
      }
      if (name === "COUNT") return nums.length;
      if (!nums.length) return name === "AVERAGE" ? ERR.DIV0 : 0;
      if (name === "SUM") return nums.reduce((a, b) => a + b, 0);
      if (name === "AVERAGE") return nums.reduce((a, b) => a + b, 0) / nums.length;
      if (name === "MAX") return Math.max.apply(null, nums);
      if (name === "MIN") return Math.min.apply(null, nums);
    }
    if (name === "LARGE" || name === "SMALL") {
      const nums = [];
      for (const raw of flatten(ev(0))) {
        if (raw == null || raw === "") continue;
        if (isErr(raw)) return raw;
        const n = toNumber(raw);
        if (!isErr(n) && typeof raw !== "string") nums.push(n);
        else if (!isErr(n) && typeof raw === "string" && raw.trim() !== "" && Number.isFinite(Number(raw))) nums.push(n);
      }
      const k = toNumber(sc(1));
      if (isErr(k) || k < 1 || k > nums.length) return ERR.NUM;
      nums.sort((a, b) => name === "LARGE" ? b - a : a - b);
      return nums[k - 1];
    }
    if (name === "ROUND") {
      const n = toNumber(sc(0));
      const d = toNumber(sc(1));
      if (isErr(n) || isErr(d)) return ERR.VALUE;
      const p = Math.pow(10, d);
      return Math.round((n + Number.EPSILON) * p) / p;
    }
    if (name === "POWER") {
      const a = toNumber(sc(0)), b = toNumber(sc(1));
      if (isErr(a) || isErr(b)) return ERR.VALUE;
      return Math.pow(a, b);
    }
    if (name === "COUNTIF" || name === "COUNTIFS") {
      return this.countifs(args, ctx, name === "COUNTIF" ? 1 : args.length / 2);
    }
    if (name === "MATCH") return this.match(sc(0), ev(1), args[2] ? sc(2) : 1);
    if (name === "INDEX") return this.index(ev(0), args[1] ? sc(1) : 1, args[2] ? sc(2) : null);
    if (name === "VLOOKUP") return this.vlookup(sc(0), ev(1), sc(2), args[3] ? sc(3) : true);
    if (name === "HLOOKUP") return this.hlookup(sc(0), ev(1), sc(2), args[3] ? sc(3) : true);
    if (name === "OFFSET") return this.offset(args, ctx);
    return ERR.NAME;
  };

  Workbook.prototype.countifs = function (args, ctx, pairs) {
    const ranges = [];
    const crits = [];
    if (pairs === 1 && args.length === 2) {
      ranges.push(this.eval(args[0], ctx));
      crits.push(this.scalar(this.eval(args[1], ctx)));
    } else {
      for (let i = 0; i < args.length; i += 2) {
        ranges.push(this.eval(args[i], ctx));
        crits.push(this.scalar(this.eval(args[i + 1], ctx)));
      }
    }
    const cols = ranges.map((r) => flatten(r));
    const n = cols[0].length;
    let count = 0;
    for (let i = 0; i < n; i++) {
      let ok = true;
      for (let p = 0; p < cols.length; p++) {
        if (!matchCrit(cols[p][i], crits[p])) { ok = false; break; }
      }
      if (ok) count++;
    }
    return count;
  };

  function matchCrit(value, crit) {
    if (crit == null) crit = "";
    const s = String(crit);
    const m = /^(<=|>=|<>|<|>|=)(.*)$/.exec(s);
    if (m) {
      const op = m[1];
      let rhs = m[2];
      const num = Number(rhs);
      const leftNum = toNumber(value);
      const useNum = rhs !== "" && Number.isFinite(num) && !isErr(leftNum) && value !== "" && value != null;
      if (op === "=") return useNum ? leftNum === num : excelEq(value, rhs);
      if (op === "<>") return useNum ? leftNum !== num : !excelEq(value, rhs);
      const c = useNum ? (leftNum === num ? 0 : leftNum < num ? -1 : 1) : cmp(value, rhs);
      if (op === "<") return c < 0;
      if (op === ">") return c > 0;
      if (op === "<=") return c <= 0;
      if (op === ">=") return c >= 0;
    }
    const num = Number(s);
    if (s !== "" && Number.isFinite(num) && typeof value === "number") return value === num;
    return excelEq(value, crit);
  }

  Workbook.prototype.match = function (key, range, type) {
    if (isErr(key)) return key;
    if (!isRange(range)) return ERR.NA;
    const vals = flatten(range);
    const t = type == null || type === true ? 1 : type === false ? 0 : Number(type);
    if (t === 0) {
      const mk = "m0|" + (range.sheet || "") + "|" + range.c1 + "|" + range.r1 + "|" + range.c2 + "|" + range.r2;
      let map = this.lookupCache[mk];
      if (!map) {
        map = new Map();
        for (let i = 0; i < vals.length; i++) {
          const keyName = vals[i] == null ? "" : String(vals[i]).trim();
          if (!map.has(keyName)) map.set(keyName, i + 1);
        }
        this.lookupCache[mk] = map;
      }
      const hit = map.get(key == null ? "" : String(key).trim());
      return hit || ERR.NA;
    }
    if (t === 1) {
      let best = -1;
      for (let i = 0; i < vals.length; i++) {
        if (vals[i] == null || vals[i] === "") continue;
        if (cmp(vals[i], key) <= 0) best = i;
        else break;
      }
      return best < 0 ? ERR.NA : best + 1;
    }
    if (t === -1) {
      let best = -1;
      for (let i = 0; i < vals.length; i++) {
        if (vals[i] == null || vals[i] === "") continue;
        if (cmp(vals[i], key) >= 0) best = i;
        else break;
      }
      return best < 0 ? ERR.NA : best + 1;
    }
    return ERR.NA;
  };

  function looseEq(a, b) {
    if (a == null || b == null) return false;
    return String(a).trim() === String(b).trim();
  }

  Workbook.prototype.index = function (range, row, col) {
    if (isErr(range)) return range;
    if (!isRange(range)) return range;
    if (isErr(row) || isErr(col)) return isErr(row) ? row : col;
    const r = Number(row) || 1;
    const hasCol = col != null && col !== "";
    const c = hasCol ? Number(col) : 1;
    if (range.rows.length === 1 && !hasCol) {
      const v = range.rows[0][r - 1];
      return v === undefined ? ERR.REF : v;
    }
    if (range.rows[0] && range.rows[0].length === 1 && !hasCol) {
      const v = range.rows[r - 1] ? range.rows[r - 1][0] : undefined;
      return v === undefined ? ERR.REF : v;
    }
    const rr = range.rows[r - 1];
    if (!rr) return ERR.REF;
    const v = rr[c - 1];
    return v === undefined ? ERR.REF : v;
  };

  Workbook.prototype.vlookup = function (key, range, col, approx) {
    if (!isRange(range)) return ERR.NA;
    const c = Number(col);
    const useApprox = !(approx === false || approx === 0 || approx === "FALSE");
    if (!useApprox) {
      const mk = "v0|" + (range.sheet || "") + "|" + range.c1 + "|" + range.r1 + "|" + range.c2 + "|" + range.r2;
      let map = this.lookupCache[mk];
      if (!map) {
        map = new Map();
        for (const row of range.rows) {
          const keyName = row[0] == null ? "" : String(row[0]).trim();
          if (!map.has(keyName)) map.set(keyName, row);
        }
        this.lookupCache[mk] = map;
      }
      const row = map.get(key == null ? "" : String(key).trim());
      if (!row) return ERR.NA;
      return row[c - 1] == null ? 0 : row[c - 1];
    }
    let best = null;
    for (const row of range.rows) {
      if (row[0] == null || row[0] === "") continue;
      if (cmp(row[0], key) <= 0) best = row;
      else break;
    }
    return best ? best[c - 1] : ERR.NA;
  };

  Workbook.prototype.hlookup = function (key, range, row, approx) {
    if (!isRange(range)) return ERR.NA;
    const r = Number(row);
    const useApprox = !(approx === false || approx === 0 || approx === "FALSE");
    const header = range.rows[0] || [];
    if (!useApprox) {
      const mk = "h0|" + (range.sheet || "") + "|" + range.c1 + "|" + range.r1 + "|" + range.c2 + "|" + range.r2;
      let map = this.lookupCache[mk];
      if (!map) {
        map = new Map();
        for (let i = 0; i < header.length; i++) {
          const keyName = header[i] == null ? "" : String(header[i]).trim();
          if (!map.has(keyName)) map.set(keyName, i);
        }
        this.lookupCache[mk] = map;
      }
      const idx = map.get(key == null ? "" : String(key).trim());
      if (idx == null) return ERR.NA;
      const v = range.rows[r - 1] ? range.rows[r - 1][idx] : null;
      return v == null ? 0 : v;
    }
    return ERR.NA;
  };

  Workbook.prototype.offset = function (args, ctx) {
    const ref = args[0];
    const sheet = (ref.sheet || ctx.sheet);
    let c1, r1, c2, r2;
    if (ref.k === "cell") {
      c1 = c2 = ref.a.c; r1 = r2 = ref.a.r;
    } else if (ref.k === "range") {
      c1 = ref.a.c; r1 = ref.a.r; c2 = ref.b.c; r2 = ref.b.r;
    } else return ERR.REF;
    const rows = toNumber(this.scalar(this.eval(args[1], ctx)));
    const cols = toNumber(this.scalar(this.eval(args[2], ctx)));
    const h = args[3] ? toNumber(this.scalar(this.eval(args[3], ctx))) : (r2 - r1 + 1);
    const w = args[4] ? toNumber(this.scalar(this.eval(args[4], ctx))) : (c2 - c1 + 1);
    const nr1 = r1 + rows;
    const nc1 = c1 + cols;
    const nr2 = nr1 + h - 1;
    const nc2 = nc1 + w - 1;
    return this.rangeValues(sheet, { c: nc1, r: nr1 }, { c: nc2, r: nr2 });
  };

  function applyInputs(wb, scores) {
    const map = {
      "국어(화작)": "C9", "국어(언매)": "C10",
      "수학(미적)": "C12", "수학(기하)": "C13", "수학(확통)": "C14",
      "영어": "C16", "한국사": "C17",
      "물리학 Ⅰ": "C18", "물리학 Ⅱ": "C19", "생명과학 Ⅰ": "C20", "생명과학 Ⅱ": "C21",
      "지구과학 Ⅰ": "C22", "지구과학 Ⅱ": "C23", "화학 Ⅰ": "C24", "화학 Ⅱ": "C25",
      "경제": "C26", "동아시아사": "C27", "사회·문화": "C28", "생활과 윤리": "C29",
      "세계사": "C30", "세계지리": "C31", "윤리와 사상": "C32", "정치와 법": "C33", "한국지리": "C34",
      "독일어 Ⅰ": "C35", "러시아어 Ⅰ": "C36", "베트남어 Ⅰ": "C37", "스페인어 Ⅰ": "C38",
      "아랍어 Ⅰ": "C39", "일본어 Ⅰ": "C40", "중국어 Ⅰ": "C41", "프랑스어 Ⅰ": "C42", "한문 Ⅰ": "C43",
    };
    const inputAddrs = Object.values(map);
    for (const addr of inputAddrs) wb.setInput("수능입력", addr, null);
    for (const [subj, addr] of Object.entries(map)) {
      if (scores[subj] !== undefined && scores[subj] !== "" && scores[subj] != null) {
        wb.setInput("수능입력", addr, Number(scores[subj]));
      }
    }
  }

  function seedNaesin(wb, value) {
    for (let r = 7; r <= 39; r++) wb.setInput("내신입력", "F" + r, value);
  }

  function clearNaesinSeed(wb) {
    for (let r = 7; r <= 39; r++) {
      const k = wb.key("내신입력", "F" + r);
      delete wb.overrides[k];
      delete wb.cache[k];
    }
    wb.rangeCache = Object.create(null);
    wb.lookupCache = Object.create(null);
  }

  function analyze(wb, scores, track) {
    applyInputs(wb, scores || {});
    for (let r = 7; r <= 39; r++) delete wb.overrides[wb.key("내신입력", "F" + r)];
    seedNaesin(wb, 0);
    for (let c = 4; c <= 569; c++) wb.get("환산총점계산", addrOf(c, 3));
    clearNaesinSeed(wb);
    const naesinFixed = [];
    for (let r = 7; r <= 39; r++) naesinFixed.push(wb.get("내신입력", "F" + r));
    for (let r = 7; r <= 39; r++) {
      wb.overrides[wb.key("내신입력", "F" + r)] = naesinFixed[r - 7];
    }
    wb.cache = Object.create(null);
    wb.rangeCache = Object.create(null);
    wb.lookupCache = Object.create(null);
    const eng = wb.get("수능입력", "E16");
    const hist = wb.get("수능입력", "E17");
    const engBad = eng == null || eng === "" || Number(wb.get("수능입력", "C16")) === 0 || Number(wb.get("수능입력", "C16")) > 9;
    const histBad = hist == null || hist === "" || Number(wb.get("수능입력", "C17")) === 0 || Number(wb.get("수능입력", "C17")) > 9;

    const convIndex = Object.create(null);
    const maxRow = wb.data.sheets["분석값"].maxRow;
    for (let r = 3; r <= Math.min(maxRow, 999); r++) {
      const name = wb.get("분석값", "B" + r);
      if (!name) continue;
      convIndex[name] = {
        suneung: wb.get("분석값", "C" + r),
        naesin: wb.get("분석값", "D" + r),
        totalPct: wb.get("분석값", "E" + r),
        totalRank: wb.get("분석값", "F" + r),
        sciPct: wb.get("분석값", "G" + r),
        sciRank: wb.get("분석값", "H" + r),
        humPct: wb.get("분석값", "K" + r),
        humRank: wb.get("분석값", "L" + r),
        mathOk: wb.get("분석값", "O" + r),
        tamOk: wb.get("분석값", "P" + r),
      };
    }

    const convBlock = Object.create(null);
    for (let r = 3; r <= 800; r++) {
      const key = wb.get("분석값", "R" + r);
      const msg = wb.get("분석값", "T" + r);
      if (key) convBlock[key] = msg || "";
    }
    const convExtra = Object.create(null);
    for (let r = 3; r <= 80; r++) {
      const key = wb.get("분석값", "V" + r);
      const msg = wb.get("분석값", "X" + r);
      if (key) convExtra[key] = msg || "";
    }
    const progBlock = Object.create(null);
    for (let r = 3; r <= 120; r++) {
      const key = wb.get("분석값", "Z" + r);
      const msg = wb.get("분석값", "AC" + r);
      if (key) progBlock[key] = msg || "";
    }

    const rows = [];
    for (const p of wb.data.programs) {
      const info = convIndex[p.conv] || {};
      const suneung = numOr0(info.suneung);
      const naesin = numOr0(info.naesin);
      const total = suneung + naesin;
      let pct, rank;
      if (track === "이과") { pct = info.sciPct; rank = info.sciRank; }
      else if (track === "문과") { pct = info.humPct; rank = info.humRank; }
      else { pct = info.totalPct; rank = info.totalRank; }

      let verdict;
      if (engBad || histBad) verdict = "오류(영어국사)";
      else if (convBlock[p.conv]) verdict = convBlock[p.conv];
      else if (convExtra[p.conv]) verdict = convExtra[p.conv];
      else if (progBlock[p.univ + " " + p.major]) verdict = progBlock[p.univ + " " + p.major];
      else if (total === 0) verdict = "제외(수탐결격)";
      else if (total + 1e-7 >= Number(p.safe)) verdict = "적정점수 이상";
      else if (total + 1e-7 >= Number(p.expected)) verdict = "예상점수 이상";
      else if (total + 1e-7 >= Number(p.risk)) verdict = "소신점수 이상";
      else verdict = "소신점수 미만";

      rows.push(Object.assign({}, p, {
        suneung, naesin, total, pct, rank, verdict,
      }));
    }
    wb.cache = Object.create(null);
    wb.rangeCache = Object.create(null);
    wb.lookupCache = Object.create(null);
    return {
      rows,
      summary: summarize(rows),
      inputs: readInputs(wb),
    };
  }

  function numOr0(v) {
    if (v == null || v === "" || isErr(v)) return 0;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  function summarize(rows) {
    const out = { total: rows.length, safe: 0, expected: 0, risk: 0, below: 0, blocked: 0 };
    for (const r of rows) {
      if (r.verdict === "적정점수 이상") out.safe++;
      else if (r.verdict === "예상점수 이상") out.expected++;
      else if (r.verdict === "소신점수 이상") out.risk++;
      else if (r.verdict === "소신점수 미만") out.below++;
      else out.blocked++;
    }
    return out;
  }

  function readInputs(wb) {
    const cells = ["C9","C10","C11","C12","C13","C14","C15","C16","C17","D11","E11","F11","E16","E17"];
    const out = {};
    for (const a of cells) out[a] = wb.get("수능입력", a);
    out.gachonMed = wb.get("환산총점계산", "H3");
    out.gachonSci = wb.get("환산총점계산", "H5");
    out.gachonHum = wb.get("환산총점계산", "H7");
    return out;
  }

  global.Jun2Engine = { Workbook, analyze, applyInputs, isErr };
})(window);
