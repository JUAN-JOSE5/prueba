"""Reconstruye la instantánea electoral desde los libros originales, sin modificar éstos."""
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path
import json
import math
import os
import re
import sqlite3
import tempfile
import unicodedata

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
FIELDS = ('organ','council','group','candidacies','candidate_votes','blank','null_votes',
          'unmarked','voters','census','source_ratio','event','note')
HEADER = ('Órgano','Consejo','Estamento','N° candidaturas','Votos candidaturas','Votos en blanco',
          'Votos nulos','Tarjetones no marcados','Total votos (participantes)','Habilitados',
          '% Participación','Id evento (censo)','Observaciones')
CHECK_FIELDS = FIELDS[3:11]
FAC_PREFIX = 'Consejo de Facultad de '
PROG_PREFIX = 'Consejo de Programa de '


def key(value):
    return ' '.join(unicodedata.normalize('NFC', str(value)).casefold().split())


def clean(value):
    return re.sub(r'\s*\(', ' (', ' '.join(value.lstrip('*').split()))


def digest(*parts):
    return sha256('|'.join(map(key,parts)).encode()).hexdigest()[:20]


def close(a,b):
    return a is not None and b is not None and math.isclose(a,b,abs_tol=1e-8)


def pct_valid(votes,census,ratio):
    if votes is None or not census:
        return ratio is None
    return close(votes/census,ratio)


def write_text(path, content):
    with tempfile.NamedTemporaryFile('w', encoding='utf-8', dir=path.parent, delete=False) as f:
        f.write(content)
    os.replace(f.name,path)


def build(root=ROOT):
    files = sorted((root/'originales').glob('Participacion_Elecciones_*.xlsx'))
    if not files:
        raise ValueError('No se encontraron archivos originales.')
    db = sqlite3.connect(':memory:')
    db.execute('PRAGMA foreign_keys=ON')
    db.executescript((root/'migrations/0001_electoral.sql').read_text(encoding='utf-8'))
    archive=root/'observatorio.sqlite'
    if archive.exists():
        query="SELECT name FROM sqlite_master WHERE type='table'"
        with sqlite3.connect(archive) as previous:
            additional=set(previous.execute(query))-set(db.execute(query))
        previous.close()
        if additional:
            raise ValueError('La base de destino contiene módulos adicionales. Use una copia del '
                             'proyecto sin base de destino para generar la instantánea de los Excel.')
    seed = []
    def insert(table, values, *, once=False):
        kind = 'INSERT OR IGNORE' if once else 'INSERT'
        stmt = f'{kind} INTO {table} VALUES ({",".join("?" for _ in values)})'
        if db.execute(stmt,values).rowcount:
            literals=[db.execute('SELECT quote(?)',(v,)).fetchone()[0] for v in values]
            seed.append(f'{kind} INTO {table} VALUES ({",".join(literals)});')

    insert('universities',('unimagdalena','Universidad del Magdalena'))
    canonical, elections, findings, inventory = {}, [], [], []
    for path in files:
        period = re.fullmatch(r'Participacion_Elecciones_(\d{4}-\d{4})\.xlsx',path.name).group(1)
        insert('periods',(period,),once=True)
        checksum = sha256(path.read_bytes()).hexdigest()
        insert('sources',(path.name,checksum,'unimagdalena',period))
        wb = load_workbook(path,read_only=True,data_only=True)
        if wb.sheetnames != ['Por elección','Resumen']:
            raise ValueError(f'Hojas nuevas o faltantes en {path.name}; revisar antes de importar.')
        sheets = {s.title: list(s.values) for s in wb}
        wb.close()
        for sheet,rows in sheets.items():
            for n,row in enumerate(rows,1):
                insert('source_rows',(path.name,sheet,n,json.dumps(row,ensure_ascii=False)))
        detail,summary = sheets.values()
        if tuple(key(v).replace('º','°') for v in detail[2]) != tuple(key(v).replace('º','°') for v in HEADER):
            raise ValueError(f'Cabeceras inesperadas: {detail[2]}')
        def flag(sheet,i,msg,severity='advertencia'):
            findings.append(dict(file=path.name,sheet=sheet,row=i,detail=msg,severity=severity))
            insert('quality_findings',(path.name,sheet,i,msg,severity))
        groups=defaultdict(list)
        seen=Counter()
        missing=Counter()
        for i,raw in enumerate(detail[3:],4):
            if not any(v is not None for v in raw):
                continue
            record=dict(zip(FIELDS,raw,strict=True))
            if not all(record[k] for k in ('organ','council','group')):
                raise ValueError(f'Identidad incompleta en {path.name}, fila {i}')
            for col in ('organ','council','group'):
                name=clean(record[col])
                if col=='council' and key(name).startswith(key(PROG_PREFIX)+' '):
                    name=PROG_PREFIX+name[len(PROG_PREFIX):]
                record[col]=canonical.setdefault((col,key(name)),name)
            organ,council,group=(record[k] for k in ('organ','council','group'))
            record.update(id=digest('unimagdalena',period,organ,council,group),period=period,
                          file=path.name,row=i,faculty=None,program=None)
            seen[record['id']]+=1
            if seen[record['id']]>1:
                flag('Por elección',i,'Posible duplicado de elección. Revisar antes de comparar.','error')
                record['id']+='-'+str(i)
            for k in CHECK_FIELDS:
                if record[k] is None:
                    missing[k]+=1
                    flag('Por elección',i,f'Dato faltante: {k}.','cobertura')
            for k in CHECK_FIELDS[:-1]:
                value=record[k]
                if value is not None and (type(value) is not int or value<0):
                    raise ValueError(f'Conteo inválido: {path.name}, fila {i}, {k}')
            counts=[record[k] for k in ('candidate_votes','blank','null_votes','unmarked')]
            if None not in counts and record['voters'] is not None and sum(counts)!=record['voters']:
                flag('Por elección',i,'Las categorías de votos difieren del total reportado.')
            if not pct_valid(record['voters'],record['census'],record['source_ratio']):
                flag('Por elección',i,'La participación publicada difiere de votantes / censo.')
            if None not in (record['census'],record['voters']) and record['voters']>record['census']:
                flag('Por elección',i,'Los votos emitidos superan el censo reportado.')
            insert('organs',(organ,),once=True)
            insert('constituencies',(group,),once=True)
            insert('councils',(council,organ),once=True)
            if council.startswith(FAC_PREFIX):
                code=digest('unimagdalena',council)
                insert('faculties',(code,'unimagdalena',council[len(FAC_PREFIX):]),once=True)
                record['faculty']=code
            elif council.startswith(PROG_PREFIX):
                code=digest('unimagdalena',council)
                insert('programs',(code,'unimagdalena',council[len(PROG_PREFIX):],None),once=True)
                record['program']=code
            cols='id period organ council group candidacies candidate_votes blank null_votes unmarked voters census file row note source_ratio event faculty program'.split()
            insert('elections',tuple(record[k] for k in cols))
            groups[organ,group].append(record)
            elections.append(record)
        summary_keys=set()
        for i,raw in enumerate(summary[3:],4):
            organ,group,total,votes,census,ratio=raw
            if (organ,group) in groups:
                summary_keys.add((organ,group))
                block=groups[organ,group]
                for field,given in [('voters',votes),('census',census)]:
                    values=[r[field] for r in block]
                    if None in values or sum(values)!=given:
                        flag('Resumen',i,f'La suma de {field} no concuerda con el resumen.')
                if len(block)!=total or not pct_valid(votes,census,ratio):
                    flag('Resumen',i,'Revisar número de elecciones o porcentaje agregado.')
            elif organ in ('Docentes','Estudiantes','Graduados'):
                superior=groups.get(('Consejo Superior',organ),[])
                if len(superior)!=1 or group!=superior[0]['voters'] or not pct_valid(group,total,votes):
                    flag('Resumen',i,'Revisar el indicador general por estamento.')
            elif group is not None and organ!='Estamento':
                flag('Resumen',i,'Categoría sin detalle comparable.')
        for org,g in groups.keys()-summary_keys:
            flag('Resumen',3,f'Falta el resumen de {org} / {g}.')
        inventory.append(dict(file=path.name,period=period,sha256=checksum,
            sheets=[dict(name=s,rows=len(rows),columns=list(rows[2])) for s,rows in sheets.items()],
            elections=sum(map(len,groups.values())),missing=dict(missing)))
    out=root/'public'
    out.mkdir(exist_ok=True)
    quality=dict(files=inventory,findings=findings,count=len(elections),
                 coverage='Las elecciones ausentes en un periodo carecen de registro. La fuente no permite asignarles participación cero.',
                 methodology='Se comparan los conteos por elección, los porcentajes publicados y las dos secciones del resumen. Las categorías de votos se cotejan con el total solo si están completas. Se conservan filas originales de ambas hojas y la huella SHA-256 de cada archivo.')
    write_text(out/'data.json',json.dumps(elections,ensure_ascii=False,indent=1))
    write_text(out/'calidad.json',json.dumps(quality,ensure_ascii=False,indent=2))
    report=['# Informe de validación de participación electoral','',quality['methodology'],'',
            '| Periodo | Elecciones | Filas de detalle, incluido encabezado | Filas de resumen, incluido encabezado |',
            '|---|---:|---:|---:|']
    for item in inventory:
        a,b=item['sheets']
        report.append(f"| {item['period']} | {item['elections']} | {a['rows']} | {b['rows']} |")
    report+=['','## Resultados del control','',
             f"Se analizaron {len(elections)} elecciones. Se registraron {len(findings)} alertas.",
             '',quality['coverage'],'',
             'La tabla de resúmenes es un control independiente y no se incorpora como elecciones adicionales. '
             'El mismo elector puede intervenir en órganos distintos. El censo agregado de varios eventos '
             'no representa necesariamente personas únicas.','',
             'Los espacios de matemáticas sin modalidad, presenciales y virtuales conservan identidades distintas. '
             'La normalización corrige mayúsculas, espaciado y asteriscos de presentación. '
             'La afiliación de un programa a una facultad requiere otra fuente.','',
             'Las votaciones por candidatura tienen un proceso separado de conciliación. '
             'Este informe verifica las cifras agregadas de los libros.','']
    for item in findings:
        report.append(f"- {item['file']}, {item['sheet']}, fila {item['row']}: {item['detail']}")
    write_text(root/'CALIDAD.md','\n'.join(report))
    write_text(root/'migrations/0002_datos.sql','\n'.join(seed)+'\n')
    # La copia es una base de distribución. Las migraciones de D1 no la sobrescriben.
    with tempfile.NamedTemporaryFile(dir=root,delete=False) as f:
        temp=f.name
    dest=sqlite3.connect(temp)
    db.commit()
    db.backup(dest)
    dest.close()
    db.close()
    os.replace(temp,root/'observatorio.sqlite')
    print(f'{len(elections)} elecciones; {len(findings)} hallazgos.')


if __name__=='__main__':
    build()
