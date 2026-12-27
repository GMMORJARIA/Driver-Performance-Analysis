const $ = id => document.getElementById(id);
const channelNames = {speed_kmh:"Speed",throttle_pct:"Throttle",brake_applied:"Brake applied",gear:"Gear",rpm:"Engine speed",drs_code:"DRS raw code",accel_ms2:"Estimated longitudinal acceleration"};
let serial = 0;
const card = (type,channel="speed_kmh",width=12,height=250,xchannel="speed_kmh",scope="global") => ({id:++serial,type,channel,width,height,xchannel,scope});
const presets = {
 lap:()=>[card("line","speed_kmh",12,250),card("line","throttle_pct",12,205),card("line","brake_applied",6,200),card("line","gear",6,200),card("track","speed_kmh",6,320),card("delta","speed_kmh",6,320)],
 loss:()=>[card("delta","speed_kmh",12,300),card("loss","speed_kmh",8,300),card("sector","speed_kmh",4,300),card("deltamap","speed_kmh",6,365),card("line","speed_kmh",6,365)],
 line:()=>[card("track","speed_kmh",6,390),card("deltamap","speed_kmh",6,390),card("speedmap","speed_kmh",6,360,"speed_kmh","A"),card("speedmap","speed_kmh",6,360,"speed_kmh","B")],
 metrics:()=>[card("metrics","speed_kmh",6,420),card("scatter","throttle_pct",6,420,"speed_kmh"),card("hist","speed_kmh",6,300),card("hist","accel_ms2",6,300)],
 custom:()=>[card("line","speed_kmh",8,280),card("track","speed_kmh",4,280)]
};
const pageNames={lap:"Lap viewer",loss:"Time loss",line:"Driver line",metrics:"Performance metrics",custom:"Custom workspace"};
const descriptions={lap:"Linked telemetry channels along the estimated reference distance.",loss:"Local time gain and loss with separately recorded sector timing.",line:"Recorded positions, overlaid trajectories and colour gradients.",metrics:"Region-based metrics and channel relationships.",custom:"Drag, resize and configure plots to build your own analysis page."};
let page="lap", layouts=Object.fromEntries(Object.keys(presets).map(k=>[k,presets[k]()]));
let data=null, stats=null, region=[0,100], cursor=0, mode="dual", markers=[], sectors=true, editId=null, timer=null, dragged=null, metricVersion=0;
const types={line:"Telemetry",scatter:"XY scatter",hist:"Histogram",delta:"Cumulative time delta",loss:"Incremental time loss",track:"Driver line overlay",speedmap:"Speed gradient",deltamap:"Time delta gradient",sector:"Recorded sector timing",metrics:"Region performance metrics"};
const isTrack=t=>["track","speedmap","deltamap"].includes(t);
const css=n=>getComputedStyle(document.body).getPropertyValue(n).trim();
const colors=()=>[css("--a"),css("--b")];
const visible=(c)=>{const m=c?.scope&&c.scope!=="global"?c.scope:mode;return m==="dual"?[0,1]:[m==="A"?0:1];};
const list=()=>layouts[page];
const fmt=(v,n=3)=>Number(v).toFixed(n);
const time=t=>Math.floor(t/60)+":"+fmt(t%60).padStart(6,"0");
const dist=p=>p*data.distance/100;
const progress=m=>m/data.distance*100;
const index=p=>Math.max(0,Math.min(1000,Math.round(p*10)));
const channelName=k=>data?.channels[k]?.[0]||channelNames[k]||k;
const channelLabel=k=>{const unit=data?.channels[k]?.[1];return channelName(k)+(unit?unit==="[-]"?" [-]":" ["+unit+"]":"");};
const available=()=>Object.keys(channelNames).filter(k=>data?.frames.some(f=>k in f));
const setStatus=t=>$("status").textContent=t;
async function api(path,body){
 const res=await fetch("/api/"+path,body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{});
 const json=await res.json();
 if(!res.ok) throw new Error(json.error||"Request failed");
 return json;
}
function option(select,items,placeholder){
 select.replaceChildren();
 if(placeholder) select.add(new Option(placeholder,""));
 for(const [value,label] of items) select.add(new Option(label,value));
}
function setData(d){
 if(timer){clearInterval(timer);timer=null;$("play").textContent="▶";} data=d; stats=null; region=[0,100]; cursor=0; markers=[]; $("lo").value=0;$("hi").value=100;
 $("event").textContent=d.event;$("labelA").textContent=d.labels[0];$("labelB").textContent=d.labels[1];
 $("timeA").textContent=time(d.times[0]);$("timeB").textContent=time(d.times[1]);
 const delta=d.times[1]-d.times[0];$("lapDelta").textContent=(delta>=0?"+":"")+fmt(delta)+" s";
 setStatus("");render();updateStats();
}
async function reference(){
 setStatus("Loading bundled reference…");
 try{setData(await api("reference"));$("sourceDialog").close();}
 catch(e){setStatus(e.message);}
}
async function updateStats(){
 if(!data)return;
 const version=++metricVersion;
 try{
  const result=await api("metrics",{key:data.key,region,bins:10});
  if(version!==metricVersion)return;
  stats=result;
  for(const c of list())if(["metrics","loss"].includes(c.type))draw(c);
 }catch(e){if(version===metricVersion)setStatus(e.message);}
}
function applyRegion(){
 const a=Number($("lo").value),b=Number($("hi").value);
 if(!Number.isFinite(a)||!Number.isFinite(b)||a<0||b>100||b-a<.2){setStatus("Region must be at least 0.2% within 0–100%.");return;}
 region=[a,b];cursor=Math.min(b,Math.max(a,cursor));setStatus("");stats=null;render();updateStats();
}
function setPage(key){
 page=key;document.querySelectorAll(".rail button").forEach(b=>b.classList.toggle("active",b.dataset.page===key));render();
}
function title(c){const main=c.type==="line"?channelLabel(c.channel):c.type==="scatter"?channelName(c.channel)+" vs "+channelName(c.xchannel):c.type==="hist"?channelName(c.channel)+" distribution":types[c.type];return main+(c.scope&&c.scope!=="global"?" · "+c.scope:"");}
function makeButton(text,label,fn){
 const b=document.createElement("button");b.textContent=text;b.title=label;b.setAttribute("aria-label",label);b.onclick=fn;return b;
}
function render(){
 $("pageTitle").textContent=pageNames[page];$("pageDesc").textContent=descriptions[page];
 const grid=$("grid");const previous=[...grid.querySelectorAll(".js-plotly-plot")];grid.replaceChildren();setTimeout(()=>previous.forEach(old=>{if(old._fullLayout)Plotly.purge(old);}),1500);
 for(const c of list()){
  const el=document.createElement("article");el.className="panel";el.dataset.id=c.id;
  el.style.setProperty("--span",c.width);el.style.setProperty("--height",c.height+"px");
  const head=document.createElement("div");head.className="panel-header";
  const handle=document.createElement("span");handle.className="handle";handle.textContent="⠿";handle.title="Drag to rearrange";handle.draggable=true;
  handle.addEventListener("dragstart",e=>{dragged=c.id;el.classList.add("dragging");e.dataTransfer.setData("text/plain",String(c.id));e.dataTransfer.effectAllowed="move";});
  handle.addEventListener("dragend",()=>{dragged=null;document.querySelectorAll(".panel").forEach(x=>x.classList.remove("dragging","drop"));});
  el.addEventListener("dragover",e=>{if(dragged!==null&&dragged!==c.id){e.preventDefault();el.classList.add("drop");}});
  el.addEventListener("dragleave",()=>el.classList.remove("drop"));
  el.addEventListener("drop",e=>{e.preventDefault();if(dragged===null||dragged===c.id)return;const cards=list();const from=cards.findIndex(x=>x.id===dragged),to=cards.findIndex(x=>x.id===c.id);if(from<0||to<0)return;const [moved]=cards.splice(from,1);cards.splice(to,0,moved);dragged=null;render();});
  const label=document.createElement("strong");label.textContent=title(c);const controls=document.createElement("div");controls.className="panel-controls";
  controls.append(makeButton("⚙","Configure plot",()=>openPlot(c)),makeButton("×","Remove plot",()=>{layouts[page]=list().filter(x=>x.id!==c.id);render();}));
  head.append(handle,label,controls);const plot=document.createElement("div");plot.className="plot";plot.id="plot-"+c.id;
  const resize=document.createElement("div");resize.className="resize";resize.title="Drag to resize";
  resize.addEventListener("pointerdown",e=>{e.preventDefault();resize.setPointerCapture(e.pointerId);const x=e.clientX,y=e.clientY,w=c.width,h=c.height;const unit=(grid.clientWidth+9)/12;
   resize.onpointermove=ev=>{c.width=Math.max(3,Math.min(12,Math.round(w+(ev.clientX-x)/unit)));c.height=Math.max(180,Math.min(800,Math.round(h+ev.clientY-y)));el.style.setProperty("--span",c.width);el.style.setProperty("--height",c.height+"px");if(plot.classList.contains("js-plotly-plot")){clearTimeout(plot.resizeTimer);plot.resizeTimer=setTimeout(()=>{if(plot.isConnected)Plotly.Plots.resize(plot).catch(()=>{});},80);}};
   resize.onpointerup=resize.onpointercancel=()=>{resize.onpointermove=null;resize.onpointerup=null;resize.onpointercancel=null;};
  });
  el.append(head,plot,resize);grid.append(el);if(data)draw(c);
 }
 if(!list().length){const e=document.createElement("div");e.className="empty";e.textContent="Add a plot to start building this workspace.";grid.append(e);}
 updateCursor(false);
}
function baseLayout(){
 return {autosize:true,paper_bgcolor:css("--panel"),plot_bgcolor:css("--panel"),font:{family:"Arial, sans-serif",size:11,color:css("--fg")},margin:{l:55,r:20,t:12,b:40},showlegend:false,hovermode:"x unified",xaxis:{gridcolor:css("--grid"),zerolinecolor:css("--zero"),automargin:true},yaxis:{gridcolor:css("--grid"),zerolinecolor:css("--zero"),automargin:true},legend:{orientation:"h",x:0,y:1.1},dragmode:"zoom"};
}
const config={responsive:true,displaylogo:false,modeBarButtonsToRemove:["select2d","lasso2d","autoScale2d"],toImageButtonOptions:{format:"png",scale:2}};
function markShapes(){
 const m=[...markers];if(sectors&&data) data.sector_positions.forEach((p,i)=>m.push({name:"S"+(i+2),pos:p}));
 return {shapes:[...m.map(x=>({type:"line",xref:"x",yref:"paper",x0:dist(x.pos),x1:dist(x.pos),y0:0,y1:1,line:{color:css("--muted"),width:1,dash:"dot"},opacity:.55})),{type:"line",xref:"x",yref:"paper",x0:dist(cursor),x1:dist(cursor),y0:0,y1:1,line:{color:css("--accent"),width:1.5}}],
 annotations:m.map(x=>({xref:"x",yref:"paper",x:dist(x.pos),y:1,text:x.name,showarrow:false,font:{size:10,color:css("--muted")},yanchor:"bottom"}))};
}
function graph(el,traces,l){
 Plotly.react(el,traces,l,config).then(()=>{if(!el.isConnected)return;if(el.removeAllListeners){el.removeAllListeners("plotly_click");el.removeAllListeners("plotly_relayout");}el.on("plotly_click",event=>{const p=event.points[0];const c=list().find(x=>el.id==="plot-"+x.id);
  if(c&&["line","delta"].includes(c.type)&&typeof p.x==="number"){cursor=Math.min(region[1],Math.max(region[0],progress(p.x)));updateCursor();}
  else if(c&&isTrack(c.type)&&typeof p.customdata==="number"){cursor=p.customdata;updateCursor();}
 });
 el.on("plotly_relayout",event=>{
  const c=list().find(x=>el.id==="plot-"+x.id);
  if(!c||!["line","delta"].includes(c.type))return;
  const r=event["xaxis.range"]||[event["xaxis.range[0]"],event["xaxis.range[1]"]];
  if(r.every(Number.isFinite)){const a=Math.max(0,progress(r[0])),b=Math.min(100,progress(r[1]));if(b-a>=.2){$("lo").value=fmt(a,2);$("hi").value=fmt(b,2);setTimeout(applyRegion,0);}}
  else if(event["xaxis.autorange"]===true){$("lo").value=0;$("hi").value=100;setTimeout(applyRegion,0);}
 });});
}
function table(el,rows,keys){
 el.className="plot table-scroll";el.replaceChildren();const t=document.createElement("table"),head=document.createElement("tr");
 if(!rows?.length){el.textContent="Calculating…";return;}
 for(const k of keys){const th=document.createElement("th");th.textContent=k;head.append(th);}t.append(head);
 for(const row of rows){const tr=document.createElement("tr");for(const k of keys){const cell=document.createElement("td");cell.textContent=typeof row[k]==="number"?fmt(row[k],3):row[k];tr.append(cell);}t.append(tr);}el.append(t);
}
function draw(c){
 const el=$("plot-"+c.id);if(!el||!data)return;
 const l=baseLayout(), traces=[], frames=data.frames,ids=visible(c),x=frames[0].progress_pct.map(dist),col=colors();
 const mask=frames[0].progress_pct.map((p,i)=>p>=region[0]&&p<=region[1]?i:-1).filter(i=>i>=0);
 const take=arr=>mask.map(i=>arr[i]);
 if(c.type==="sector"){table(el,data.sectors,["Sector","A [s]","B [s]","B − A [s]"]);return;}
 if(c.type==="metrics"){table(el,stats?.metrics,["Metric","A","B","B − A"]);return;}
 if(c.type==="line"||c.type==="delta"){
  Object.assign(l,markShapes());l.margin.t=25;l.xaxis={...l.xaxis,title:{text:"Reference distance [m]"},range:region.map(dist)};l.yaxis.title={text:c.type==="delta"?"B − A [s]":channelLabel(c.channel)};
  if(c.type==="delta"){traces.push({x,y:data.delta,type:"scatter",mode:"lines",name:"B − A",line:{color:css("--accent"),width:2}});l.yaxis.zeroline=true;}
  else for(const i of ids)if(frames[i][c.channel])traces.push({x,y:frames[i][c.channel],type:"scatter",mode:"lines",name:data.labels[i],line:{color:col[i],width:1.8,shape:["gear","brake_applied","drs_code"].includes(c.channel)?"hv":"linear"}});
 }else if(c.type==="scatter"||c.type==="hist"){
  l.hovermode="closest";l.xaxis.title={text:channelLabel(c.type==="scatter"?c.xchannel:c.channel)};l.yaxis.title={text:c.type==="scatter"?channelLabel(c.channel):"Distance samples [%]"};l.barmode="overlay";
  for(const i of ids){const f=frames[i];if(!f[c.channel]||(c.type==="scatter"&&!f[c.xchannel]))continue;
   if(c.type==="scatter")traces.push({x:take(f[c.xchannel]),y:take(f[c.channel]),type:"scatter",mode:"markers",name:data.labels[i],marker:{color:col[i],size:4,opacity:.6}});
   else traces.push({x:take(f[c.channel]),type:"histogram",histnorm:"percent",name:data.labels[i],marker:{color:col[i]},opacity:.55,nbinsx:30});
  }
 }else if(c.type==="loss"){
  if(!stats){el.textContent="Calculating…";return;}
  const rows=stats.segments;
  traces.push({type:"bar",x:rows.map(r=>r.Region),y:rows.map(r=>r["B − A [s]"]),marker:{color:rows.map(r=>r["B − A [s]"]>=0?"#d66d73":"#36b394")},name:"B − A"});
  l.xaxis.title={text:"Selected region [% lap]"};l.yaxis.title={text:"Incremental delta [s]"};l.margin.b=75;l.xaxis.tickangle=-35;
 }else if(isTrack(c.type)){
  l.hovermode="closest";l.margin={l:15,r:20,t:13,b:15};l.xaxis={visible:false};l.yaxis={visible:false,scaleanchor:"x",scaleratio:1};
  const valid=ids.filter(i=>frames[i].pos_x&&frames[i].pos_y);
  if(c.type==="track"){
   for(const i of valid){const f=frames[i];traces.push({x:f.pos_x,y:f.pos_y,customdata:f.progress_pct,type:"scatter",mode:"lines",name:data.labels[i],line:{color:col[i],width:i===0?3:2,dash:i===0?"solid":"dot"},hovertemplate:data.labels[i]+"<br>%{customdata:.1f}%<extra></extra>"});}
  }else if(c.type==="speedmap"){
   const speed=frames.flatMap(f=>f.speed_kmh),min=Math.min(...speed),max=Math.max(...speed);
   for(const i of valid){const f=frames[i];traces.push({x:f.pos_x,y:f.pos_y,type:"scatter",mode:"lines",line:{color:col[i],width:1.5},hoverinfo:"skip",showlegend:false});traces.push({x:take(f.pos_x),y:take(f.pos_y),customdata:take(f.progress_pct),text:take(f.speed_kmh).map(v=>fmt(v,1)+" km/h"),mode:"markers",type:"scatter",marker:{size:5,color:take(f.speed_kmh),colorscale:[[0,"#3155bc"],[.25,"#20a4ce"],[.5,"#37cba0"],[.75,"#f6d35d"],[1,"#d94d4e"]],cmin:min,cmax:max,showscale:i===valid[0],colorbar:{title:{text:"km/h"},thickness:10,len:.75}},name:data.labels[i],hovertemplate:"%{text}<br>%{customdata:.1f}%<extra>"+data.labels[i]+"</extra>"});}
  }else if(frames[0].pos_x&&frames[0].pos_y){
   const f=frames[0],limit=Math.max(.001,...data.delta.map(Math.abs));traces.push({x:f.pos_x,y:f.pos_y,type:"scatter",mode:"lines",line:{color:css("--muted"),width:3},hoverinfo:"skip"});
   traces.push({x:take(f.pos_x),y:take(f.pos_y),customdata:take(f.progress_pct),text:take(data.delta).map(v=>fmt(v)+" s"),type:"scatter",mode:"markers",marker:{size:6,color:take(data.delta),colorscale:[[0,"#159b78"],[.5,"#e4e9e8"],[1,"#c84957"]],cmin:-limit,cmax:limit,showscale:true,colorbar:{title:{text:"B − A [s]"},thickness:10,len:.75}},hovertemplate:"%{text}<br>%{customdata:.1f}%<extra>Estimated delta</extra>"});
  }
  if(!traces.length){el.textContent="No complete position trace available for this lap.";return;}
  if(frames[0].pos_x&&frames[0].pos_y){const f=frames[0],points=[{name:"S/F",pos:0},...markers];if(sectors)data.sector_positions.forEach((p,i)=>points.push({name:"S"+(i+2),pos:p}));traces.push({x:points.map(m=>f.pos_x[index(m.pos)]),y:points.map(m=>f.pos_y[index(m.pos)]),customdata:points.map(m=>m.pos),text:points.map(m=>m.name),type:"scatter",mode:"markers+text",textposition:"top center",textfont:{size:10,color:css("--muted")},marker:{size:5,color:css("--muted")},hoverinfo:"text",showlegend:false});}
  for(const i of (c.type==="deltamap"?[0]:valid)){const f=frames[i];if(!f.pos_x)continue;const k=index(cursor),a=f.pos_x[k],b=f.pos_y[k];traces.push({x:[a],y:[b],mode:"markers",type:"scatter",name:"Cursor",meta:"cursor",marker:{size:12,color:col[i],line:{color:css("--panel"),width:2}},hoverinfo:"skip",showlegend:false});}
 }
 if(!traces.length){el.textContent="Selected channel is not available for these laps.";return;}
 graph(el,traces,l);
}
function updateCursor(redraw=true){
 if(!data)return;$("cursor").value=cursor;$("position").textContent=Math.round(dist(cursor))+" m";
 if(!redraw)return;
 for(const c of list()){const el=$("plot-"+c.id);if(!el?.data)continue;
  if(["line","delta"].includes(c.type)){const last=el.layout.shapes?.length-1;if(last>=0)Plotly.relayout(el,{["shapes["+last+"].x0"]:dist(cursor),["shapes["+last+"].x1"]:dist(cursor)});}
  else if(isTrack(c.type)){const ids=c.type==="deltamap"?[0]:visible(c).filter(i=>data.frames[i].pos_x&&data.frames[i].pos_y);const indices=el.data.map((t,i)=>t.meta==="cursor"?i:-1).filter(i=>i>=0);indices.forEach((trace,j)=>{const f=data.frames[ids[j]],k=index(cursor);if(f?.pos_x)Plotly.restyle(el,{x:[[f.pos_x[k]]],y:[[f.pos_y[k]]]},[trace]);});}
 }
}
function openPlot(c){
 editId=c?.id??null;$("plotTitle").textContent=c?"Configure plot":"Add plot";
 const channels=available().map(k=>[k,channelName(k)]);option($("channel"),channels);option($("xchannel"),channels);
 $("plotType").value=c?.type||"line";$("channel").value=c?.channel||"speed_kmh";$("xchannel").value=c?.xchannel||"speed_kmh";
 if(!$("channel").value)$("channel").selectedIndex=0;if(!$("xchannel").value)$("xchannel").selectedIndex=0;
 $("scope").value=c?.scope||"global";$("width").value=String(c?.width||12);$("height").value=c?.height||270;plotFields();$("plotDialog").showModal();
}
function plotFields(){const t=$("plotType").value;$("channelField").style.display=["line","scatter","hist"].includes(t)?"grid":"none";$("xField").style.display=t==="scatter"?"grid":"none";}
function saveFile(name,contents,type){const url=URL.createObjectURL(new Blob([contents],{type}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function exportCSV(){
 if(!data)return;const f=data.frames;const keys=available();let out=["Reference distance [m]","Progress [%]","Delta B-A [s]",...keys.flatMap(k=>["A "+k,"B "+k])].join(",")+"\n";
 for(let i=index(region[0]);i<=index(region[1]);i++)out+=[fmt(dist(f[0].progress_pct[i])),fmt(f[0].progress_pct[i]),fmt(data.delta[i],6),...keys.flatMap(k=>[f[0][k]?.[i]??"",f[1][k]?.[i]??""])].join(",")+"\n";
 saveFile("DPA_telemetry.csv",out,"text/csv");
}
function markerList(){const list=$("markerList");list.replaceChildren();markers.forEach((m,i)=>{const row=document.createElement("div");row.className="marker-row";const label=document.createElement("span");label.textContent=m.name+" · "+fmt(m.pos,1)+"%";row.append(label,makeButton("Remove","Remove marker",()=>{markers.splice(i,1);markerList();render();}));list.append(row);});}
async function loadSessions(){
 $("sourceStatus").textContent="Loading sessions…";try{
 const year=Number($("year").value);const s=await api("sessions?year="+year+"&name="+encodeURIComponent($("sessionType").value));
 option($("session"),s.map(x=>[x.session_key,x.date_start.slice(0,10)+" · "+x.circuit_short_name+" · "+x.session_name]),"Select a session");
 for(const id of ["driverA","driverB","lapA","lapB"])option($(id),[]);
 $("sourceStatus").textContent=s.length+" sessions available.";
 }catch(e){$("sourceStatus").textContent=e.message;}
}
async function loadDrivers(){
 const key=$("session").value;if(!key)return;$("sourceStatus").textContent="Loading drivers…";
 try{const rows=await api("drivers?session="+key);
 for(const side of ["A","B"])option($("driver"+side),rows.map(r=>[r.driver_number,(r.name_acronym||r.driver_number)+" · "+(r.full_name||"")]),"Select driver");
 $("sourceStatus").textContent="Select two drivers and timed laps.";
 }catch(e){$("sourceStatus").textContent=e.message;}
}
async function loadLaps(side){
 const key=$("session").value,num=$("driver"+side).value;if(!key||!num)return;
 try{const rows=await api("laps?session="+key+"&driver="+num);option($("lap"+side),rows.map(r=>[r.lap_number,"Lap "+r.lap_number+" · "+time(r.lap_duration)]),"Select timed lap");$("sourceStatus").textContent=rows.length+" timed laps available for "+side;}
 catch(e){$("sourceStatus").textContent=e.message;}
}
async function compare(){
 const selection=["A","B"].map(side=>({driver:Number($("driver"+side).value),lap:Number($("lap"+side).value)}));if(selection.some(s=>!s.driver||!s.lap)){ $("sourceStatus").textContent="Select both drivers and laps.";return;}
 const event=$("session").selectedOptions[0].textContent;$("compare").disabled=true;$("sourceStatus").textContent="Downloading car and position telemetry…";
 try{const result=await api("compare",{session:Number($("session").value),selection,event});setData(result);$("sourceDialog").close();}
 catch(e){$("sourceStatus").textContent=e.message;}finally{$("compare").disabled=false;}
}
document.querySelectorAll(".rail button").forEach(b=>b.onclick=()=>setPage(b.dataset.page));
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>b.closest("dialog").close());
$("theme").onclick=()=>{const dark=document.body.dataset.theme==="dark";document.body.dataset.theme=dark?"light":"dark";$("theme").textContent=dark?"☾ Dark":"☀ Light";localStorage.setItem("dpa-theme",document.body.dataset.theme);render();};
const savedTheme=localStorage.getItem("dpa-theme");if(savedTheme==="light"){document.body.dataset.theme="light";$("theme").textContent="☾ Dark";}
$("source").onclick=()=>$("sourceDialog").showModal();$("reference").onclick=reference;$("refresh").onclick=async()=>{try{await api("refresh");await loadSessions();}catch(e){$("sourceStatus").textContent=e.message;}};
$("findSessions").onclick=loadSessions;$("session").onchange=loadDrivers;for(const side of ["A","B"])$("driver"+side).onchange=()=>loadLaps(side);$("compare").onclick=compare;
$("year").max=new Date().getFullYear();
$("lo").onchange=$("hi").onchange=applyRegion;$("resetView").onclick=()=>{$("lo").value=0;$("hi").value=100;applyRegion();};
$("cursor").oninput=e=>{cursor=Math.min(region[1],Math.max(region[0],Number(e.target.value)));updateCursor();};
$("back").onclick=()=>{cursor=Math.max(region[0],cursor-1);updateCursor();};$("forward").onclick=()=>{cursor=Math.min(region[1],cursor+1);updateCursor();};
$("play").onclick=()=>{if(timer){clearInterval(timer);timer=null;$("play").textContent="▶";return;}if(cursor>=region[1])cursor=region[0];$("play").textContent="Ⅱ";timer=setInterval(()=>{cursor=Math.min(region[1],cursor+.5);updateCursor();if(cursor>=region[1])$("play").click();},100);};
document.querySelectorAll("#mode button").forEach(b=>b.onclick=()=>{mode=b.dataset.mode;document.querySelectorAll("#mode button").forEach(x=>x.classList.toggle("selected",x===b));render();});
$("add").onclick=()=>openPlot();$("plotType").onchange=plotFields;
$("applyPlot").onclick=()=>{const h=Number($("height").value);if(!Number.isFinite(h)||h<180||h>800)return;const c=card($("plotType").value,$("channel").value,Number($("width").value),h,$("xchannel").value,$("scope").value);if(editId===null)list().push(c);else{c.id=editId;layouts[page]=list().map(x=>x.id===editId?c:x);}$("plotDialog").close();render();};
$("restore").onclick=()=>{layouts[page]=presets[page]();render();};
$("save").onclick=()=>saveFile("DPA_workspace.json",JSON.stringify({version:2,layouts,page,markers,sectors,region,mode},null,2),"application/json");
$("load").onclick=()=>$("importFile").click();
$("importFile").onchange=async e=>{try{const obj=JSON.parse(await e.target.files[0].text());if(obj.version!==2||!Object.keys(presets).every(k=>Array.isArray(obj.layouts?.[k])&&obj.layouts[k].length<=30))throw new Error("This is not a version 2 workspace.");
 const incoming={};for(const k of Object.keys(presets))incoming[k]=obj.layouts[k].map(c=>{if(!types[c.type]||!channelNames[c.channel]||!channelNames[c.xchannel]||!Number.isInteger(c.width)||c.width<3||c.width>12||!Number.isFinite(c.height)||c.height<180||c.height>800)throw new Error("Invalid plot configuration.");return card(c.type,c.channel,c.width,c.height,c.xchannel,["A","B","global"].includes(c.scope)?c.scope:"global");});
 layouts=incoming;markers=Array.isArray(obj.markers)?obj.markers.filter(m=>typeof m.name==="string"&&Number.isFinite(m.pos)&&m.pos>=0&&m.pos<=100):[];sectors=obj.sectors!==false;
 if(Array.isArray(obj.region)&&obj.region.length===2&&Number.isFinite(obj.region[0])&&Number.isFinite(obj.region[1])&&obj.region[0]>=0&&obj.region[1]<=100&&obj.region[1]-obj.region[0]>=.2){region=obj.region;$("lo").value=region[0];$("hi").value=region[1];}
 if(["A","B","dual"].includes(obj.mode)){mode=obj.mode;document.querySelectorAll("#mode button").forEach(b=>b.classList.toggle("selected",b.dataset.mode===mode));}
 setPage(presets[obj.page]?obj.page:"custom");applyRegion();setStatus("Workspace imported.");
 }catch(err){setStatus(err.message);}finally{e.target.value="";}};
$("markers").onclick=()=>{$("markerPos").value=fmt(cursor,1);$("sectors").checked=sectors;markerList();$("markerDialog").showModal();};
$("sectors").onchange=e=>{sectors=e.target.checked;render();};$("addMarker").onclick=()=>{const name=$("markerName").value.trim(),pos=Number($("markerPos").value);if(name&&Number.isFinite(pos)&&pos>=0&&pos<=100){markers.push({name:name.slice(0,20),pos});$("markerName").value="";markerList();render();}};
$("export").onclick=exportCSV;
render();reference();
