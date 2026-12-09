import json,sys
SP=__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/'
mi=json.load(open(SP+(sys.argv[2] if len(sys.argv)>2 else 'mapinfo.json')))
mi.setdefault('ids',[r[0] for r in json.load(open(SP+'regions.json'))])
mi.pop('adj',None)
if __import__('os').path.exists(SP+'umap/labels_fit.json'): mi['lfit']=json.load(open(SP+'umap/labels_fit.json'))   # W2: подписи внутри границ, по буквам (mklabelsfit.py)
js=''.join(open(SP+'src/'+f).read() for f in ['2_data.js','3_core.js','3n_nav.js','3h_hold.js','4_events.js','5_battle.js','6_ui.js'])
import subprocess, datetime
try: vn=int(subprocess.run(['git','-C',SP,'rev-list','--count','HEAD'],capture_output=True,text=True).stdout.strip())+1
except Exception: vn=0
vd=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=4))).strftime('%d.%m.%Y %H:%M')
VER={'v':vn,'date':vd}
json.dump(VER,open(SP+'../version.json','w'),ensure_ascii=False)
js='const GAME_VERSION = '+json.dumps(VER,ensure_ascii=False)+';\n'+js
js=js.replace('/*MAPINFO*/null',json.dumps(mi,ensure_ascii=False,separators=(',',':')))
if len(sys.argv)>3: js=js.replace('/*GEN*/null',open(SP+sys.argv[3]).read())
import os
roads=open(SP+'../roads.js').read() if os.path.exists(SP+'../roads.js') else ''
open(SP+'game.js','w').write(roads.replace('const ROADS','var ROADS')+js)   # для безголовых прогонов — с дорогами
html=open(SP+'src/1_head.html').read()+js+'\n</script>\n<script src="minimap.js"></script>\n</body>\n</html>\n'   # T7: мини-карта (minimap.js, minimap.jpg; картинка — make_minimap.py)
open(sys.argv[1],'w').write(html)
print(len(html))
