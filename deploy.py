from pathlib import Path
import re, json, zipfile
root=Path(__file__).parent
shell=re.search(r'const SHELL=\[(.*?)\];',(root/'sw.js').read_text()).group(1)
files=[x.removeprefix('./') for x in re.findall(r"'([^']+)'",shell)]+['sw.js']
assert len(files)==len(set(files))
for f in files:
 assert (root/f).is_file(),f
for f in files:
 if f.endswith('.mjs'):
  for dep in re.findall(r"(?:from\s*|import\s*)['\"]\./([^'\"]+)['\"]",(root/f).read_text()):
   assert dep in files,(f,dep)
m=json.loads((root/'manifest.webmanifest').read_text()); assert all(i['src'] in files for i in m['icons'])
with zipfile.ZipFile(root.parent/'CycloCoach_installation_v027.zip','w',zipfile.ZIP_DEFLATED) as z:
 for f in files:z.write(root/f,f)
 z.writestr('.nojekyll','')
print(f'{len(files)} ressources applicatives vérifiées, archive de publication créée.')
