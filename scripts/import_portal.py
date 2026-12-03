"""Reconcilia la publicación institucional con elecciones individuales del Excel."""
from argparse import ArgumentParser
from datetime import date
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sqlite3
import unicodedata
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
URL = "https://elecciones.unimagdalena.edu.co/pages/publicaciondefinitivaderesultados"
DATE = "2026-12-03"


class Results(HTMLParser):
    """Lee etiquetas semánticas de cada desplegable, sin ejecutar JavaScript."""
    def __init__(self):
        super().__init__()
        self.council = self.field = self.item = self.current = None
        self.blocks = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "button" and attrs.get("data-toggle") == "collapse":
            self.field, self.buffer = "button", []
        elif tag == "h4":
            self.field, self.buffer = "h4", []
        elif tag == "li" and self.current is not None:
            self.item = []

    def handle_data(self, value):
        value = " ".join(value.split())
        if self.field and value:
            self.buffer.append(value)
        if self.item is not None and value:
            self.item.append(value)

    def handle_endtag(self, tag):
        if tag == self.field:
            name = " ".join(self.buffer)
            if tag == "button":
                self.council, self.current = name, None
            elif self.council and name in ("Docentes","Graduados","Estudiantes"):
                self.current = dict(council=self.council,group=name,rows=[])
                self.blocks.append(self.current)
            self.field = None
        if tag == "li" and self.item is not None:
            fields = self.item
            self.item = None
            text = " ".join(fields)
            match = re.search(r"([\d.]+)%\s*\(([\d,]+)\s+votos?\)\s*$", text, re.I)
            if not match:
                raise ValueError(f"Fila de resultados no reconocida: {text}")
            value = int(match[2].replace(",",""))
            if fields[0] in ("Votos en blanco","Total votos"):
                self.current["blank" if fields[0] == "Votos en blanco" else "total"] = value
            else:
                names = [part for part in fields[1:] if not re.match(r"^[\d(]",part)]
                if not fields[0].isdigit() or not names:
                    raise ValueError(f"Tarjetón o fórmula no reconocidos: {text}")
                self.current["rows"].append(dict(ballot=fields[0], names=names, votes=value, official_pct=float(match[1])))
            if fields[0] == "Total votos":
                self.current = None


def key(value):
    return re.sub(r"\s+", "", unicodedata.normalize("NFC", value).casefold().lstrip("*"))


SCHEMA = """
CREATE TABLE IF NOT EXISTS candidates (
 election_id TEXT NOT NULL REFERENCES elections(id), ballot TEXT NOT NULL,
 names TEXT NOT NULL CHECK(json_valid(names)), votes INTEGER NOT NULL CHECK(votes>=0),
 official_pct REAL CHECK(official_pct BETWEEN 0 AND 100), source TEXT NOT NULL, consulted TEXT NOT NULL,
 PRIMARY KEY (election_id,ballot)
);
CREATE TABLE IF NOT EXISTS import_audit (
 id INTEGER PRIMARY KEY, election_id TEXT NOT NULL REFERENCES elections(id),
 imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, payload TEXT NOT NULL
);
"""


def build(db_path, html, consulted):
    page = Results()
    page.feed(html)
    if not page.blocks:
        raise ValueError("La página no contiene los grupos de resultados esperados.")
    db = sqlite3.connect(db_path)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    elections = db.execute("SELECT * FROM elections WHERE period='2025-2028'").fetchall()
    index = {(key(r["council"]), key(r["group"])):r for r in elections}
    collected, matched, issues = [], set(), []
    for b in page.blocks:
        e = index.get((key(b['council']),key(b['group'])))
        rows = b["rows"]
        valid = e and e["id"] not in matched and e["blank"] == b.get("blank") and e["voters"] == b.get("total")
        valid = valid and len(rows) == e["candidacies"] and sum(r["votes"] for r in rows) == e["candidate_votes"]
        valid = valid and len(set(r['ballot'] for r in rows)) == len(rows)
        if valid and b["total"] > 0:
            valid = all(abs(r["official_pct"] - 100 * r["votes"] / b["total"]) <= 0.005001 for r in rows)
        if not valid:
            issues.append(f"{b['council']} / {b['group']}: revisar identidad o conteos")
            continue
        matched.add(e["id"])
        for r in rows:
            collected.append(dict(election_id=e["id"], **r, source=URL, consulted=consulted))
    pending = [r["id"] for r in elections if r["id"] not in matched]
    if not collected:
        raise ValueError("Ninguna elección conciliada; la base se conservó.")
    statements = []
    for e_id in sorted(matched):
        statements.append("DELETE FROM candidates WHERE election_id=" + db.execute("SELECT quote(?)",(e_id,)).fetchone()[0]+";")
    for r in collected:
        values = (r["election_id"],r["ballot"],json.dumps(r["names"],ensure_ascii=False),r["votes"],r["official_pct"],r["source"],r["consulted"])
        quoted = [db.execute("SELECT quote(?)",(v,)).fetchone()[0] for v in values]
        statements.append("INSERT INTO candidates VALUES ("+",".join(quoted)+");")
    sql = SCHEMA+"\n"+"\n".join(statements)+"\n"
    try:
        db.executescript("BEGIN;\n"+sql)
        db.commit()
    finally:
        db.close()
    (ROOT/'migrations/0003_candidates.sql').write_text(sql,encoding='utf-8')
    (ROOT/'public/candidates.json').write_text(json.dumps(collected,ensure_ascii=False,indent=1),encoding='utf-8')
    report=dict(source=URL,consulted=consulted,blocks=len(page.blocks),matched=len(matched),candidates=len(collected),
                pending=pending,issues=issues,snapshot_sha256=sha256(html.encode()).hexdigest())
    (ROOT/'public/calidad-resultados.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(report,ensure_ascii=False))


if __name__ == "__main__":
    p = ArgumentParser(description=__doc__)
    p.add_argument('--live',action='store_true',help='Usar la publicación actual del portal institucional.')
    p.add_argument('--db',type=Path,default=ROOT/'observatorio.sqlite')
    args = p.parse_args()
    if args.live:
        with urlopen(Request(URL,headers={'User-Agent':'ObservatorioDemocracia/1.0'}),timeout=45) as res:
            html = res.read().decode('utf-8')
        consulted = date.today().isoformat()
    else:
        html = (ROOT/'originales/resultados_2025-2028.html').read_text(encoding='utf-8')
        consulted = DATE
    build(args.db,html,consulted)
