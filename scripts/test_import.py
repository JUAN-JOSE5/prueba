"""Pruebas de reconstrucción y procedencia con los tres libros entregados."""
import hashlib
import json
from pathlib import Path
import sqlite3
import unittest

from import_excel import ROOT, pct_valid


class SnapshotTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db=sqlite3.connect(':memory:')
        cls.db.execute('PRAGMA foreign_keys=ON')
        for name in ('0001_electoral.sql','0002_datos.sql'):
            cls.db.executescript((ROOT/'migrations'/name).read_text(encoding='utf-8'))
        cls.data=json.loads((ROOT/'public/data.json').read_text(encoding='utf-8'))

    def test_migrations_reproduce_inventory(self):
        query='SELECT period, count(*) FROM elections GROUP BY period ORDER BY period'
        self.assertEqual(self.db.execute(query).fetchall(),
            [('2021-2023',89),('2023-2025',78),('2025-2028',105)])
        self.assertEqual(self.db.execute('PRAGMA foreign_key_check').fetchall(),[])
        with sqlite3.connect(ROOT/'observatorio.sqlite') as archive:
            self.assertEqual(archive.execute(query).fetchall(),self.db.execute(query).fetchall())

    def test_every_public_record_matches_its_original_row(self):
        self.assertEqual(len({e['id'] for e in self.data}),272)
        for e in self.data:
            query="SELECT cells FROM source_rows WHERE file=? AND sheet='Por elección' AND row=?"
            raw=json.loads(self.db.execute(query,(e['file'],e['row'])).fetchone()[0])
            keys=('candidacies','candidate_votes','blank','null_votes','unmarked','voters','census','source_ratio')
            self.assertEqual([e[k] for k in keys],raw[3:11])
        for f,checksum in self.db.execute('SELECT file,sha256 FROM sources'):
            self.assertEqual(hashlib.sha256((ROOT/'originales'/f).read_bytes()).hexdigest(),checksum)

    def test_superior_students(self):
        rows=self.db.execute("""SELECT voters,census FROM elections WHERE organ='Consejo Superior'
                                AND "group"='Estudiantes' ORDER BY period""").fetchall()
        self.assertEqual(rows,[(5326,22497),(8504,23747),(12790,28932)])
        previous,current=[100*v/c for v,c in rows[-2:]]
        self.assertAlmostEqual(current-previous,8.39626705,places=6)

    def test_missing_and_zero(self):
        self.assertTrue(pct_valid(None,10,None))
        self.assertTrue(pct_valid(0,0,None))
        self.assertTrue(pct_valid(0,10,0))
        self.assertFalse(pct_valid(None,10,0))
        self.assertFalse(pct_valid(11,100,0.1))


if __name__=='__main__':
    unittest.main()
