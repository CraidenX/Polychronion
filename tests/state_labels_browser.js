// Real browser, actual game runtime, actual province raster and native Canvas metrics.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.json':'application/json','.bin':'application/octet-stream'};
const server=http.createServer((req,res)=>{
  const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const file=path.resolve(root,'.'+(name==='/'?'/index.html':name));
  if(!file.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}
  fs.stat(file,(err,st)=>{
    if(err||!st.isFile()){res.writeHead(404);res.end();return;}
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});
    fs.createReadStream(file).pipe(res);
  });
});
(async()=>{
  let browser;
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
    const page=await browser.newPage({viewport:{width:1280,height:800}});
    const errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    // Isolate the label renderer from unrelated animated layers. The full
    // published game script still runs, including newGame/capture/stateLabels.
    await page.addInitScript(()=>{globalThis.__HEADLESS__=true;});
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    const results=await page.evaluate(async()=>{
      const check=(v,m)=>{if(!v)throw new Error(m);};
      const raster=new Image(); raster.src='ids.png'; await raster.decode();
      const c=document.createElement('canvas');c.width=raster.width;c.height=raster.height;
      const raw=c.getContext('2d',{willReadFrequently:true});raw.drawImage(raster,0,0);
      const d=raw.getImageData(0,0,c.width,c.height).data;
      PIX.w=c.width;PIX.h=c.height;PIX.s=MAPINFO.idsScale||2;
      PIX.ids=new Uint16Array(c.width*c.height);
      const bb=new Int32Array((MAPINFO.provs.length+1)*4);
      for(let k=0;k<bb.length;k+=4){bb[k]=bb[k+1]=1e9;bb[k+2]=bb[k+3]=-1;}
      for(let i=0;i<PIX.ids.length;i++){
        const id=PIX.ids[i]=d[i*4]*256+d[i*4+1];if(!id)continue;
        const x=i%PIX.w,y=Math.floor(i/PIX.w),o=id*4;
        bb[o]=Math.min(bb[o],x);bb[o+1]=Math.min(bb[o+1],y);
        bb[o+2]=Math.max(bb[o+2],x);bb[o+3]=Math.max(bb[o+3],y);
      }
      PIX.bb=bb;
      const sea=new Image();sea.src='sea.png';await sea.decode();
      c.width=sea.width;c.height=sea.height;raw.drawImage(sea,0,0);
      const sd=raw.getImageData(0,0,c.width,c.height).data;
      WV.mw=c.width;WV.mh=c.height;WV.md=new Uint8Array(c.width*c.height);
      for(let i=0;i<WV.md.length;i++)WV.md[i]=sd[i*4+3];
      const cv=document.createElement('canvas');cv.width=1280;cv.height=800;
      const ctx=cv.getContext('2d');ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
      newGame();
      const initial=JSON.stringify(G), initialOwners=G.prov.slice(), out=[];
      const ownerArea=f=>MAPINFO.provs.reduce((s,p,k)=>s+(p[0]>=0&&G.prov[k]===f?p[3]:0),0);
      const worldSpan=ref=>Math.hypot(ref.p.box[2]-ref.p.box[0],ref.p.box[3]-ref.p.box[1])/ref.z;
      const inkCoverage=(label,z)=>{
        let own=0,total=0;
        ctx.font='700 '+label.fs+'px Georgia,serif';
        for(const [ch,x,y,a] of label.gl) {
          if(ch===' ')continue;
          const m=ctx.measureText(ch),hx=Math.max(m.width/2,Math.abs(m.actualBoundingBoxLeft),Math.abs(m.actualBoundingBoxRight));
          const hy=Math.max(label.fs*.53,Math.abs(m.actualBoundingBoxAscent),Math.abs(m.actualBoundingBoxDescent));
          for(const u of [-.75,0,.75])for(const w of [-.75,0,.75]){
            const X=x+u*hx*Math.cos(a)-w*hy*Math.sin(a),Y=y+u*hx*Math.sin(a)+w*hy*Math.cos(a);
            total++;if(ownerAtMap(X/z,Y/z)===label.f)own++;
          }
        }
        return own/total;
      };
      const restore=()=>{G=JSON.parse(initial);};
      function checkMap(name) {
        const begin=performance.now(), entries=stateLabelEntries();
        const own=new Set(G.prov.filter((f,k)=>MAPINFO.provs[k][0]>=0&&FACTIONS[f]&&f!=='free'&&f!=='rebel'));
        check(entries.length===own.size,name+': wrong faction count');
        for(const e of entries)check(e.area===ownerArea(e.f),name+': incorrect area '+e.f);
        const sizes={}, seen=new Map();
        for(const z of [.2,.29,.46,.75,1.25,2.1,3.5,4,8,16]){
          const v={x:0,y:0,z};ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,cv.width,cv.height);
          const labels=drawAdaptiveStateLabels(ctx,[0,0,MAPINFO.W*z,MAPINFO.H*z],z,1,v,1);
          const now=new Map(labels.map(p=>[p.f,p]));
          check(now.size===labels.length,name+': duplicate state');
          for(const [f,alpha] of seen)check(now.has(f)&&now.get(f).opacity+1e-8>=alpha,name+': lost label '+f+' at '+z);
          for(let i=0;i<labels.length;i++){
            const l=labels[i];check(own.has(l.f),name+': stale owner '+l.f);
            check(l.fs<=34+1e-8,name+': oversized '+l.f);
            check(!stateLabelEnvelopeConflicts(l,labels.slice(0,i)),name+': overlap at '+z);
            seen.set(l.f,l.opacity);
          }
          sizes[z]={count:labels.length,byz:now.has('byz')?{fs:now.get('byz').fs,coverage:inkCoverage(now.get('byz'),z)}:null,
            bulgaria:now.has('bulgaria')?{fs:now.get('bulgaria').fs,coverage:inkCoverage(now.get('bulgaria'),z)}:null};
        }
        const refs=PIX.labelMotion.targets;
        const normalize=s=>s.replace(/\s/g,'');
        for(const [f,ref] of refs) {
          const e=entries.find(e=>e.f===f);
          const expected=e.area>=100000?e.name:e.short;
          check(normalize(ref.p.gl.map(g=>g[0]).join(''))===normalize(expected),name+': wrong name '+f);
        }
        for (const f of ['byz','bulgaria']) if (ownerArea(f)>=120000 && refs.has(f)) {
          for (const [z,s] of Object.entries(sizes)) {
            if (+z>=refs.get(f).z && s[f]) check(s[f].coverage>=.60,name+': border spill '+f+' at '+z+': '+s[f].coverage);
          }
        }
        const row={name,states:own.size,labels:refs.size,ms:Math.round(performance.now()-begin),sizes,
          byzArea:ownerArea('byz'),bulArea:ownerArea('bulgaria'),
          byzSpan:refs.has('byz')?worldSpan(refs.get('byz')):0,
          bulSpan:refs.has('bulgaria')?worldSpan(refs.get('bulgaria')):0};
        out.push(row);return {row,refs,entries};
      }
      const base=checkMap('1261');
      check(base.refs.has('byz')&&base.refs.has('bulgaria'),'starting major label missing');
      for(const f of ['byz','bulgaria']){
        const label=base.row.sizes[0.2][f];
        check(label&&label.coverage>=.66,'initial border coverage '+f+': '+JSON.stringify(label));
        check(base.row.sizes[16][f].coverage>=.90,'close border coverage '+f);
      }
      const shapes=['trebizond','rum_east','armenia'].map(f=>{
        const ref=base.refs.get(f);check(ref,'missing preferred state '+f);
        const p=ref.p, angles=p.gl.filter(g=>g[0]!==' ').map(g=>g[3]);
        check(p.foreign<=.25,'foreign spill '+f+': '+p.foreign);
        return {f,kind:p.kind,fs:p.fs,own:p.coverage,sea:p.sea,foreign:p.foreign,angleRange:Math.max(...angles)-Math.min(...angles)};
      });
      console.log('CURVED LABELS '+JSON.stringify(shapes));
      check(shapes.some(s=>s.kind==='arc'&&s.angleRange>.10),'no curved label selected');
      const labelText=(result,f)=>result.refs.get(f)?.p.gl.map(g=>g[0]).join('').replace(/\s/g,'');
      check(labelText(base,'trebizond')==='ТРАПЕЗУНД','small Trebizond name');
      check(labelText(base,'byz')==='РОМЕЙСКАЯИМПЕРИЯ','large Byzantium name');
      // Deliberately grow Trebizond across the size threshold, then restore.
      restore();G.prov=G.prov.map(f=>f==='rum_east'?'trebizond':f);
      const expanded=checkMap('Trebizond becomes a major power');
      check(labelText(expanded,'trebizond')==='ТРАПЕЗУНДСКАЯИМПЕРИЯ','expanded Trebizond did not gain full name');
      restore();
      // Extend the Black Sea coastal state westward, and reshape Eastern Rum.
      restore();
      const trebs=MAPINFO.provs.map((p,k)=>({p,k})).filter(q=>q.p[0]>=0&&initialOwners[q.k]==='trebizond');
      const west=Math.min(...trebs.map(q=>q.p[1]));
      const add=MAPINFO.provs.map((p,k)=>({p,k})).filter(q=>q.p[0]>=0&&initialOwners[q.k]!=='trebizond'&&q.p[1]<west&&q.p[1]>west-180&&q.p[2]>850&&q.p[2]<1100);
      for(const q of add)G.prov[q.k]='trebizond';
      check(add.length>0,'no coastal expansion');
      const coast=checkMap('Trebizond coastal expansion');
      check(coast.refs.has('trebizond')&&coast.entries.find(e=>e.f==='trebizond').area>base.entries.find(e=>e.f==='trebizond').area,'coastal expansion not reflected');
      restore();
      const rum=MAPINFO.provs.map((p,k)=>({p,k})).filter(q=>q.p[0]>=0&&initialOwners[q.k]==='rum_east').sort((a,b)=>a.p[1]-b.p[1]);
      for(const q of rum.slice(0,Math.floor(rum.length/3)))G.prov[q.k]='seljuk';
      const east=checkMap('Eastern Rum reshaped');
      check(east.refs.has('rum_east')&&east.entries.find(e=>e.f==='rum_east').area<base.entries.find(e=>e.f==='rum_east').area,'Rum area not updated');
      restore();
      // Use the actual capture and sync path for a regional conquest.
      capture(R('tarnovo'),'byz');syncProv();
      const captureCase=checkMap('capture Tarnovo');
      check(captureCase.row.byzArea>base.row.byzArea&&captureCase.row.bulArea<base.row.bulArea,'capture did not change territory');
      check(captureCase.entries!==base.entries,'capture did not invalidate label cache');
      // Annexation and subsequent restoration; a defeated state must disappear.
      restore();G.prov=G.prov.map(f=>f==='bulgaria'?'byz':f);
      for(const region of Object.values(G.regions))if(region.owner==='bulgaria'){region.owner='byz';region._po='byz';}
      const annex=checkMap('annex Bulgaria');
      check(!annex.refs.has('bulgaria')&&annex.row.bulArea===0,'annexed label survived');
      check(annex.row.byzArea===base.row.byzArea+base.row.bulArea,'annex area incorrect');
      // Reduce Byzantium to Constantinople, then test a fragmented two-region state.
      restore();
      const konst=REGION_IDX[RID('konst')], thessal=REGION_IDX[RID('thessal')];
      const shrink=keep=>{
        G.prov=initialOwners.map((f,k)=>f==='byz'&&!keep.includes(MAPINFO.provs[k][0])?'bulgaria':f);
        for(const r of Object.values(G.regions))if(r.owner==='byz'&&!keep.includes(REGION_IDX[r.id])){r.owner='bulgaria';r._po='bulgaria';}
      };
      shrink([konst]);
      const remnant=checkMap('Byzantium reduced to Constantinople');
      check(remnant.row.byzArea<base.row.byzArea&&remnant.refs.has('byz'),'remnant missing');
      check(remnant.row.byzSpan<base.row.byzSpan,'remnant label did not contract');
      check(labelText(remnant,'byz')==='РОМАНИЯ','small Byzantium name');
      restore();shrink([konst,thessal]);
      const split=checkMap('fragmented Byzantium');
      check(split.refs.has('byz')&&split.row.byzArea<base.row.byzArea,'fragmented state missing');
      // Renaming both forms must invalidate the fit, even without territorial change.
      restore();G.fnames.byz='Новая Романия';G.fshort.byz='Романия';
      const renamed=checkMap('renamed Byzantium');
      check(renamed.refs.has('byz')&&['НОВАЯ РОМАНИЯ','РОМАНИЯ'].includes(renamed.refs.get('byz').p.gl.map(g=>g[0]).join('').replace(/ +/g,' ').trim())||
        renamed.refs.has('byz')&&renamed.refs.get('byz').p.gl.map(g=>g[0]).join('').replace(/\s/g,'')==='НОВАЯРОМАНИЯ','stale renamed text');
      restore();const restored=checkMap('restore 1261');
      check(restored.row.byzArea===base.row.byzArea&&restored.row.bulArea===base.row.bulArea,'restore area');
      check(restored.refs.has('bulgaria')&&restored.row.byzSpan===base.row.byzSpan,'restored layout differs');
      check(labelText(restored,'trebizond')==='ТРАПЕЗУНД','restored Trebizond name');
      console.log('OK: title changes with territorial size, not zoom; full/short names restored');
      return out;
    });
    const terrainResults=await page.evaluate(()=>{
      const assert=(v,m)=>{if(!v)throw Error(m);};
      const P=TCH.P, levels=TCH.LV, mode=2, cache=new Map();
      const cv=document.createElement('canvas');cv.width=cv.height=P+2;
      const x=cv.getContext('2d');x.fillStyle='#775533';x.fillRect(1,1,P,P);
      const tile={cv,use:1};
      cache.set('3:2:0:0',tile);
      let src=tchTileSources(cache,P,levels,6,mode,1,1);
      assert(src&&!src.exact&&src.tiles.length===1,'complete coarse fallback');
      cache.clear();cache.set('12:2:0:0',tile);
      assert(!tchTileSources(cache,P,levels,6,mode,0,0),'partial fine tiles accepted');
      for(let a=0;a<2;a++)for(let b=0;b<2;b++)cache.set('12:2:'+a+':'+b,tile);
      src=tchTileSources(cache,P,levels,6,mode,0,0);
      assert(src&&src.tiles.length===4,'complete fine fallback missing');
      cache.set('6:2:0:0',tile);
      assert(tchTileSources(cache,P,levels,6,mode,0,0).exact,'exact tile not preferred');
      assert(!tchTileSources(cache,P,levels,6,FSH,0,0),'wrong map mode used as fallback');
      const target=document.createElement('canvas');target.width=target.height=P;
      const c=target.getContext('2d');c.fillStyle='#00ff00';c.fillRect(0,0,P,P);
      terrainLive(c,0,0,P/6,P/6,6,1,{x:0,y:0},{f:FSH,plan:[{cx:0,cy:0,L:6,tiles:[{L:6,x:0,y:0,e:tile}]}]});
      let rgba=[...c.getImageData(128,128,1,1).data];
      assert(rgba.join(',')==='119,85,51,255','terrain replacement not opaque '+rgba);
      // Every parent fallback must put the same world point at the same
      // fractional screen position. Only the clip rectangle is rounded.
      for(const L of [0.5,1,3,6]){
        const before=c.drawImage.bind(c);let args;
        c.drawImage=(...a)=>{args=a;before(...a)};
        const v={x:-.27,y:-.39};
        terrainLive(c,0,0,P/6,P/6,6,1,v,{f:FSH,plan:[{cx:0,cy:0,L:6,tiles:[{L,x:0,y:0,e:tile}]}]});
        c.drawImage=before;
        assert(Math.abs(args[1]+6/L-v.x)<1e-6&&Math.abs(args[2]+6/L-v.y)<1e-6,'rounded world origin');
      }
      const detail=document.createElement('canvas');detail.width=detail.height=P+2;
      const dc=detail.getContext('2d');dc.fillStyle='#3366dd';dc.fillRect(0,0,P+2,P+2);
      const part={cx:1,cy:1,L:6,tiles:[{L:6,x:1,y:1,e:{cv:detail}}]};
      const pixel=t=>{
        part.mix={from:3,x:0,y:0,e:tile,t};
        return [...terrainMix168(part,P).e.cv.getContext('2d').getImageData(120,120,1,1).data];
      };
      const a=pixel(0),b=pixel(.5),d=pixel(1);
      assert(a[0]>b[0]&&b[0]>d[0]&&b[3]===255,'ground exposed during refinement '+b);
      // The dry pass must not expose the clean background if a tile is pending.
      const H={idx:{T:512},has:new Set(['0_0']),img:new Map([['0_0',{ok:false}]]),use:0};
      assert(drawHiTiles(null,0,0,100,100,null,H)===false,'pending ground considered ready');
      H.img.get('0_0').ok=true;
      assert(drawHiTiles(null,0,0,100,100,null,H)===true,'loaded ground rejected');
      return {coarse:true,partialRejected:true,exact:true,mode:true,opaque:true,groundGate:true};
    });
    console.log('TERRAIN CACHE '+JSON.stringify(terrainResults));
    assert.deepEqual(errors,[],'browser errors');
    await page.close();
    // Normal game startup (not __HEADLESS__): real assets, Worker and paintVector.
    const live=await browser.newPage({viewport:{width:900,height:650},deviceScaleFactor:1});
    const liveErrors=[];
    live.on('pageerror',e=>liveErrors.push(String(e)));
    await live.addInitScript(()=>{localStorage.setItem('poly_style','wc');localStorage.setItem('poly_clouds','off');localStorage.setItem('poly_waves','off');localStorage.setItem('poly_foam','off');});
    await live.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    await live.waitForFunction(()=>titleReady(),{},{timeout:90000});
    await live.evaluate(()=>{newGame();enterGame();});
    await live.waitForFunction(()=>!!(PIX.ids&&PRE.imgOk&&TSP.st===2&&TCH.wst===2&&TCH.lsReady&&HIC.idx),{},{timeout:60000});
    const liveSamples=[];
    for(const mode of ['geo','pol']){
      await live.evaluate(mode=>setMapMode(mode),mode);
      for(const z of [2.4,2.8,4,6,9,4]){
        const sample=await live.evaluate(z=>{
          const v=UI.view,w=$('mapwrap'),p=MAPINFO.pos[RID('konst')]||[2357,1000];
          v.z=z;v.x=w.clientWidth/2-p[0]*z;v.y=w.clientHeight/2-p[1]*z;
          clampView();applyView();paintVector();
          const X0=Math.max(0,-v.x/z),Y0=Math.max(0,-v.y/z),X1=Math.min(MAPINFO.W,(w.clientWidth-v.x)/z),Y1=Math.min(MAPINFO.H,(w.clientHeight-v.y)/z);
          const plan=terrainPrepare(X0,Y0,X1,Y1,z,1);
          const c=$('veccv'),x=c.getContext('2d');
          return {mode:UI.mapMode,z,plan:!!plan,empty:TCH.empty,pixels:[...x.getImageData(c.width>>1,c.height>>1,1,1).data]};
        },z);
        assert.equal(sample.pixels[3],255,'transparent map frame');
        liveSamples.push(sample);
      }
      // A settled camera must eventually reach the detailed sprite layer in
      // both modes, rather than silently staying on the baked background.
      await live.waitForFunction(()=>{
        const v=UI.view,w=$('mapwrap'),z=v.z;
        return !!terrainPrepare(Math.max(0,-v.x/z),Math.max(0,-v.y/z),Math.min(MAPINFO.W,(w.clientWidth-v.x)/z),Math.min(MAPINFO.H,(w.clientHeight-v.y)/z),z,1);
      },{},{timeout:60000,polling:200});
      await live.evaluate(()=>paintVector());
    }
    // Terrain 2D: exercise the native atlas, the main-thread fallback and
    // the same river junction at two fractional camera positions.
    await live.evaluate(()=>setMapMode('geo'));
    await live.waitForFunction(()=>!!(marine95.tile&&RIVS.st===2),{},{timeout:30000});
    const art=await live.evaluate(()=>{
      // Exercise the wave shader where WebGL is available on the CI runner.
      const probe=document.createElement('canvas').getContext('webgl');
      if(probe){
        seaGLInit();
        if(!SGL.ok||!seaGLDraw(1,1,320,240,true)||SGL.gl.getError()!==0)throw Error('Sea shader');
        const old={...UI.view},gl=SGL.gl;
        // A patch of open Black Sea must change even without shore foam.
        try{
          for(const z of [.65,2.4,6.8]){
            Object.assign(UI.view,{z,x:160-2680*z,y:120-710*z});
            const water=t=>{
              seaGLDraw(t,1,320,240,true);
              const data=new Uint8Array(320*240*4);
              gl.readPixels(0,0,320,240,gl.RGBA,gl.UNSIGNED_BYTE,data);return data;
            };
            const first=water(1),next=water(3);
            if(!next.some((a,i)=>Math.abs(a-first[i])>=2))throw Error('Stationary sea '+z);
          }
        }finally{Object.assign(UI.view,old);seaGLDraw(0,1,0,0,false)}
      }
      const sample=(cx,cy)=>tchBuild(6,2,cx,cy).cv.getContext('2d').getImageData(0,0,258,258).data.some((a,i)=>i%4===3&&a>60);
      const canvas=document.createElement('canvas');canvas.width=360;canvas.height=240;
      const ctx=canvas.getContext('2d');
      const channels=[8,8.35].map(z=>{
        ctx.clearRect(0,0,360,240);
        mapArt95.rivers(ctx,RIVS.lines,1930,598,2000,640,z,1,{x:180-1965.5*z,y:120-618.5*z},catmull);
        return ctx.getImageData(176,116,8,8).data.some((a,i)=>i%4===3&&a>100);
      });
      return {channels,relief:sample(40,17)||sample(39,18)||sample(41,17),worker:TCH.wst};
    });
    assert.deepEqual(art,{channels:[true,true],relief:true,worker:2});
    await live.waitForFunction(()=>!!(RIVS.rn&&TSP.wfm),{},{timeout:20000});
    const details=await live.evaluate(()=>{
      const all=[...ICO.sg.values()].flat();
      if(all.some(m=>m.set==='lego_hill'&&m.x===1369&&m.y===1345))throw Error('Aetolia knoll');
      const passes=all.filter(m=>m.set?.startsWith('pass_'));
      const aligned=passes.filter(m=>RIVS.rn.passes.some(([x,y])=>x===m.x&&y===m.y));
      const falls=TSP.lms.filter(m=>m.wf),cv=document.createElement('canvas');
      cv.width=320;cv.height=240;
      const c=cv.getContext('2d');
      for(const z of [4,8.35,16,20]){
        c.clearRect(0,0,320,240);
        mapArt95.rivers(c,RIVS.lines,1280,1300,1375,1370,z,1,{x:160-1329.5*z,y:120-1334.5*z},catmull);
        if(!c.getImageData(159,119,2,2).data.some((v,i)=>i%4===3&&v>110))throw Error('Aetolia confluence '+z);
      }
      for(const m of falls){
        c.clearRect(0,0,320,240);
        const h=m.w*m.r[3]/m.r[2];
        waterfallBank167(c,m,m.x-m.w/2,m.y-h*m.an,m.w,h,8,{x:160-m.x*8,y:195-m.y*8},1,1);
        if(!c.getImageData(0,0,320,240).data.some((v,i)=>i%4===3&&v>150))throw Error(m.set);
        const job=wfBuild(m,96);let result;
        do result=job.next();while(!result.done);
        wfRender(result.value,1);
      }
      return {passes:passes.length,aligned:aligned.length,falls:falls.length,links:falls.filter(m=>m.bank167.link).length};
    });
    console.log('TERRAIN DETAILS '+JSON.stringify(details));
    assert(details.passes>0&&details.passes===details.aligned);
    assert(details.falls>0&&details.links>0);
    assert.deepEqual(liveErrors,[],'normal game browser errors');
    console.log('LIVE TERRAIN '+JSON.stringify(liveSamples));
    await live.close();
    for(const row of results) console.log('BROWSER LABEL SCENARIO '+JSON.stringify(row));
    console.log('OK: native browser canvas, actual capture, annexation, remnant, fragmentation, rename, restoration');
  } finally {if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(err=>{console.error(err);process.exitCode=1;});
