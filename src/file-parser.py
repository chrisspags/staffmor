#!/usr/bin/python3
"""Inert bounded inspection, invoked only inside the macOS sandbox."""
import sys, os, json, re, hashlib, resource, zipfile, io, csv
import xml.etree.ElementTree as ET
resource.setrlimit(resource.RLIMIT_CPU,(2,2))
resource.setrlimit(resource.RLIMIT_FSIZE,(0,0))
resource.setrlimit(resource.RLIMIT_NOFILE,(32,32))
MAX_FILE=8*1024*1024; MAX_XML=2*1024*1024; MAX_TEXT=64000
MIMES={'txt':'text/plain','md':'text/markdown','html':'text/html','csv':'text/csv','json':'application/json','pdf':'application/pdf','gif':'image/gif','docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}
def refuse(why): raise ValueError(why)
def xml(raw):
 if len(raw)>MAX_XML or re.search(br'<!\s*(?:DOCTYPE|ENTITY)',raw,re.I): refuse('XML declaration or size refused')
 root=ET.fromstring(raw); stack=[(root,0)]; count=0
 while stack:
  el,depth=stack.pop(); count+=1
  if depth>64 or count>50000: refuse('XML structure limit')
  stack.extend((child,depth+1) for child in el)
 return root
def text(raw):
 s=raw.decode('utf-8-sig','strict')
 if any(ord(c)<32 and c not in '\n\r\t' for c in s): refuse('Binary data is not text')
 if s.startswith('#!') or re.match(r'\s*MZ',s): refuse('Executable content refused')
 return s
def office(raw,ext):
 if not raw.startswith(b'PK\x03\x04'): refuse('Office ZIP signature mismatch')
 with zipfile.ZipFile(io.BytesIO(raw)) as z:
  items=z.infolist(); names=[a.filename for a in items]
  if len(items)>256 or len(names)!=len(set(names)): refuse('Office entry limit or duplicates')
  if sum(a.file_size for a in items)>16*1024*1024: refuse('Office decompression budget')
  for a in items:
   n=a.filename
   if a.flag_bits&1 or a.compress_type not in (0,8): refuse('Encrypted or complex compression refused')
   if a.file_size>MAX_XML or a.file_size>max(1024,a.compress_size*100): refuse('Office compression ratio limit')
   if n.startswith('/') or '\\' in n or '..' in n.split('/') or ':' in n: refuse('Office path refused')
   if re.search(r'(vba|activex|embeddings|externallinks|\.bin$)',n,re.I): refuse('Macros, embedded or external content refused')
  if '[Content_Types].xml' not in names or '_rels/.rels' not in names: refuse('Missing Office manifest')
  roots={a.filename:xml(z.read(a)) for a in items if a.filename.endswith(('.xml','.rels'))}
  for n,root in roots.items():
   if n.endswith('.rels'):
    for rel in root:
     target=rel.attrib.get('Target','')
     if rel.attrib.get('TargetMode','').lower()=='external' or ':' in target or target.startswith('//') or '\\' in target: refuse('External Office relationship refused')
  types=ET.tostring(roots['[Content_Types].xml'])
  if ext=='docx':
   key='word/document.xml'
   if key not in roots or b'wordprocessingml.document.main+xml' not in types or 'xl/workbook.xml' in names: refuse('DOCX type mismatch')
   return '\n'.join(el.text or '' for el in roots[key].iter() if el.tag.endswith('}t')),'paragraph text; no layout, images or revision interpretation'
  if 'xl/workbook.xml' not in roots or b'spreadsheetml.sheet.main+xml' not in types or 'word/document.xml' in names: refuse('XLSX type mismatch')
  shared=roots.get('xl/sharedStrings.xml'); strings=[] if shared is None else [''.join(el.text or '' for el in si.iter() if el.tag.endswith('}t')) for si in shared]
  sheets=[n for n in roots if re.fullmatch(r'xl/worksheets/sheet\d+\.xml',n)]
  if not sheets or len(sheets)>16: refuse('Worksheet limit or missing sheets')
  lines=[]; cells=0
  for n in sorted(sheets):
   lines.append(n)
   for c in roots[n].iter():
    if not c.tag.endswith('}c'): continue
    cells+=1
    if cells>10000: refuse('Spreadsheet cell limit')
    v=next((el.text or '' for el in c if el.tag.endswith('}v')),'')
    if c.attrib.get('t')=='s':
     if not v.isdigit() or int(v)>=len(strings): refuse('Invalid shared string')
     v=strings[int(v)]
    if c.attrib.get('t')=='inlineStr': v=''.join(el.text or '' for el in c.iter() if el.tag.endswith('}t'))
    formula=any(el.tag.endswith('}f') for el in c)
    lines.append(c.attrib.get('r','?')+': '+('[cached formula value; not calculated] ' if formula else '')+v)
  return '\n'.join(lines),'cell values; formulas never calculated'
def inspect(raw,ext):
 if ext in ('docx','xlsx'): return office(raw,ext)
 if ext=='pdf':
  if not re.match(br'%PDF-[12]\.[0-9](?:\r|\n)',raw) or not re.search(br'%%EOF\s*$',raw[-1024:]): refuse('PDF signature/trailer mismatch')
  if re.search(br'/(?:JavaScript|JS|Launch|EmbeddedFile|Encrypt)\b',raw): refuse('Active, embedded or encrypted PDF refused')
  return None,'signature/trailer checked only; download-only, content not parsed'
 if ext=='gif':
  if raw[:6] not in (b'GIF87a',b'GIF89a') or len(raw)<14: refuse('GIF signature mismatch')
  w,h=int.from_bytes(raw[6:8],'little'),int.from_bytes(raw[8:10],'little')
  if not 0<w<=8192 or not 0<h<=8192 or w*h>16000000: refuse('GIF dimensions limit')
  at=13+(3*2**((raw[10]&7)+1) if raw[10]&128 else 0); frames=0; pixels=0
  def blocks(at):
   while True:
    if at>=len(raw): refuse('Truncated GIF')
    n=raw[at]; at+=1
    if not n: return at
    at+=n
    if at>len(raw): refuse('Truncated GIF block')
  while at<len(raw):
   k=raw[at]; at+=1
   if k==0x3b:
    if frames<1 or at!=len(raw): refuse('GIF trailer mismatch')
    return None,'bounded GIF structure; browser preview, no text extraction'
   if k==0x21:
    if at>=len(raw): refuse('Truncated extension')
    label=raw[at]; at+=1
    if label not in (0xf9,0xfe,0xff): refuse('Unsupported GIF extension')
    at=blocks(at)
   elif k==0x2c:
    if at+9>=len(raw): refuse('Truncated GIF image')
    frames+=1
    if frames>200: refuse('GIF frame limit')
    fw,fh=int.from_bytes(raw[at+4:at+6],'little'),int.from_bytes(raw[at+6:at+8],'little'); pixels+=fw*fh
    if pixels>64000000: refuse('GIF total frame pixel limit')
    if not fw or not fh or fw>w or fh>h: refuse('GIF frame dimensions')
    packed=raw[at+8]; at+=9
    if packed&128: at+=3*2**((packed&7)+1)
    if at>=len(raw) or not 2<=raw[at]<=8: refuse('GIF LZW header')
    at=blocks(at+1)
   else: refuse('Unknown GIF block')
  refuse('Missing GIF trailer')
 s=text(raw)
 if len(s)>200000: refuse('Text parsing size limit')
 if ext!='html' and re.match(r'\s*(?:<!doctype\s+html|<html\b)',s,re.I): refuse('HTML content/type mismatch')
 if ext=='html' and not re.search(r'<!doctype\s+html|<html\b|<(?:body|p|div|h[1-6]|script)\b',s,re.I): refuse('HTML type mismatch')
 if ext=='json':
  depth=0; quoted=False; escaped=False
  for c in s:
   if quoted:
    if escaped: escaped=False
    elif c=='\\': escaped=True
    elif c=='"': quoted=False
   elif c=='"': quoted=True
   elif c in '[{':
    depth+=1
    if depth>32: refuse('JSON depth limit')
   elif c in ']}': depth-=1
  json.loads(s,parse_constant=lambda x:refuse('Nonfinite JSON refused'))
 if ext=='csv':
  for i,row in enumerate(csv.reader(io.StringIO(s),strict=True)):
   if i>=10000 or len(row)>128 or any(len(x)>8000 for x in row): refuse('CSV structure limit')
 return s,'UTF-8 source only; HTML inert, Markdown unrendered, CSV formulas not executed'
try:
 file,ext=sys.argv[1:]
 if ext not in MIMES: refuse('Unsupported attachment type')
 if os.path.islink(file): refuse('Symlink input refused')
 with open(file,'rb') as f: raw=f.read(MAX_FILE+1)
 if not raw or len(raw)>MAX_FILE: refuse('File size limit')
 parsed,scope=inspect(raw,ext)
 if parsed=='': parsed=None
 print(json.dumps({'version':1,'mime':MIMES[ext],'size':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'scope':scope,'agentReadable':parsed is not None,'text':parsed[:MAX_TEXT] if parsed is not None else None,'truncated':parsed is not None and len(parsed)>MAX_TEXT,'untrusted':True},ensure_ascii=True))
except Exception as e:
 print(json.dumps({'version':1,'error':str(e)[:200]}));sys.exit(1)
