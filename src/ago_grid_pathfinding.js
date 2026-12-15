/* Original MPC walkability; local A*, including the native no-corner-cut rule. */
const AgoGrid = (() => {
  const allowed=(m,x,y)=>x>=0&&y>=0&&x<m.cols&&y<m.rows&&m.walkableRows[y][x]==='1';
  const components=new WeakMap();
  // Visit every crossed cell, checking both side cells at exact corner crossings.
  // Sampling only the segment endpoints would let long straight paths cross walls.
  function clearSegment(m,start,end){
    if(![start.x,start.y,end.x,end.y].every(Number.isFinite))return false;
    const size=m.cellSize,dx=end.x-start.x,dy=end.y-start.y;
    let x=Math.floor(start.x/size),y=Math.floor(start.y/size);
    const ex=Math.floor(end.x/size),ey=Math.floor(end.y/size);
    if(!allowed(m,x,y)||!allowed(m,ex,ey))return false;
    const sx=Math.sign(dx),sy=Math.sign(dy),stepX=dx?size/Math.abs(dx):Infinity,stepY=dy?size/Math.abs(dy):Infinity;
    let tx=dx?((sx>0?(x+1)*size:x*size)-start.x)/dx:Infinity;
    let ty=dy?((sy>0?(y+1)*size:y*size)-start.y)/dy:Infinity;
    for(let n=0;n<=m.cols+m.rows+2;n++){
      if(x===ex&&y===ey)return true;
      if(Math.abs(tx-ty)<1e-10){
        if(!allowed(m,x+sx,y)||!allowed(m,x,y+sy))return false;
        x+=sx;y+=sy;tx+=stepX;ty+=stepY;
      }else if(tx<ty){x+=sx;tx+=stepX}else{y+=sy;ty+=stepY}
      if(!allowed(m,x,y))return false;
    }
    return false;
  }
  function smooth(m,start,nodes){
    const result=[];let anchor=start,at=0;
    while(at<nodes.length){
      let far=nodes.length-1;
      while(far>at&&!clearSegment(m,anchor,nodes[far]))far--;
      if(!clearSegment(m,anchor,nodes[far]))return null;
      result.push(nodes[far]);anchor=nodes[far];at=far+1;
    }
    return result;
  }
  function componentMap(m){
    if(components.has(m))return components.get(m);
    const labels=new Int32Array(m.cols*m.rows);labels.fill(-1);
    const groups=[],queue=new Int32Array(labels.length);
    for(let y=0;y<m.rows;y++)for(let x=0;x<m.cols;x++){
      const first=y*m.cols+x;if(!allowed(m,x,y)||labels[first]>=0)continue;
      const id=groups.length,group=[];let head=0,tail=0;queue[tail++]=first;labels[first]=id;
      while(head<tail){const at=queue[head++],cx=at%m.cols,cy=Math.floor(at/m.cols);group.push(at);
        for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=cx+dx,ny=cy+dy,next=ny*m.cols+nx;if(allowed(m,nx,ny)&&labels[next]<0){labels[next]=id;queue[tail++]=next}}
      }
      groups.push(group);
    }
    const result={labels,groups};components.set(m,result);return result;
  }
  function plan(m,start,requested,{maxSnapDistance=m.cellSize*8}={}){
    if(!Number.isFinite(requested.x)||!Number.isFinite(requested.y)||requested.x<0||requested.y<0||requested.x>=m.cols*m.cellSize||requested.y>=m.rows*m.cellSize)return null;
    const sx=Math.floor(start.x/m.cellSize),sy=Math.floor(start.y/m.cellSize);
    if(!allowed(m,sx,sy))return null;
    const info=componentMap(m),component=info.labels[sy*m.cols+sx],ex=Math.floor(requested.x/m.cellSize),ey=Math.floor(requested.y/m.cellSize);
    let target={...requested},snapped=!allowed(m,ex,ey)||info.labels[ey*m.cols+ex]!==component;
    if(snapped){
      let bestDistance=Infinity,bestTravel=Infinity,best=null;
      for(const index of info.groups[component]){
        const x=index%m.cols,y=Math.floor(index/m.cols),size=m.cellSize;
        const point={x:Math.max(x*size+1,Math.min((x+1)*size-1,requested.x)),y:Math.max(y*size+1,Math.min((y+1)*size-1,requested.y))};
        const distance=(point.x-requested.x)**2+(point.y-requested.y)**2,travel=(point.x-start.x)**2+(point.y-start.y)**2;
        if(distance<bestDistance-1e-8||(Math.abs(distance-bestDistance)<1e-8&&travel<bestTravel)){bestDistance=distance;bestTravel=travel;best=point}
      }
      if(!best||bestDistance>maxSnapDistance**2)return null;
      target=best;
    }
    const raw=clearSegment(m,start,target)?[target]:path(m,start,target);
    const route=raw&&smooth(m,start,raw);
    return route?{path:route,target,requested:{...requested},snapped}:null;
  }
  function nearest(m,point,max=10){
    const x=Math.floor(point.x/m.cellSize),y=Math.floor(point.y/m.cellSize);
    let best=null,score=Infinity;
    for(let r=0;r<=max;r++){
      for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
        if(r&&Math.max(Math.abs(dx),Math.abs(dy))!==r)continue;
        if(!allowed(m,x+dx,y+dy))continue;
        const p={x:(x+dx+.5)*m.cellSize,y:(y+dy+.5)*m.cellSize};
        const d=Math.hypot(p.x-point.x,p.y-point.y);
        if(d<score){score=d;best=p}
      }
      if(best&&r>1)break;
    }
    return best;
  }
  function path(m,start,end){
    const sx=Math.floor(start.x/m.cellSize),sy=Math.floor(start.y/m.cellSize),ex=Math.floor(end.x/m.cellSize),ey=Math.floor(end.y/m.cellSize);
    if(!allowed(m,sx,sy)||!allowed(m,ex,ey))return null;
    const n=m.cols*m.rows,s=sy*m.cols+sx,t=ey*m.cols+ex,g=new Float64Array(n),parent=new Int32Array(n),closed=new Uint8Array(n),heap=[];
    g.fill(Infinity);parent.fill(-1);g[s]=0;
    const heuristic=(x,y)=>{const dx=Math.abs(ex-x),dy=Math.abs(ey-y);return Math.max(dx,dy)+(Math.SQRT2-1)*Math.min(dx,dy)};
    function push(i,f){let k=heap.length;heap.push({i,f});while(k){const p=(k-1)>>1;if(heap[p].f<=f)break;heap[k]=heap[p];k=p}heap[k]={i,f}}
    function pop(){const first=heap[0],last=heap.pop();if(heap.length){let k=0;while(true){let c=k*2+1;if(c>=heap.length)break;if(c+1<heap.length&&heap[c+1].f<heap[c].f)c++;if(heap[c].f>=last.f)break;heap[k]=heap[c];k=c}heap[k]=last}return first.i}
    push(s,heuristic(sx,sy));
    while(heap.length){
      const at=pop();if(closed[at])continue;if(at===t){const result=[];for(let p=t;p!==s;p=parent[p])result.push({x:(p%m.cols+.5)*m.cellSize,y:(Math.floor(p/m.cols)+.5)*m.cellSize});result.reverse();if(!result.length||Math.hypot(result[result.length-1].x-end.x,result[result.length-1].y-end.y)>1)result.push({...end});return result}
      closed[at]=1;const x=at%m.cols,y=Math.floor(at/m.cols);
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        if(!dx&&!dy||!allowed(m,x+dx,y+dy))continue;
        if(dx&&dy&&(!allowed(m,x+dx,y)||!allowed(m,x,y+dy)))continue;
        const next=(y+dy)*m.cols+x+dx,score=g[at]+(dx&&dy?Math.SQRT2:1);
        if(!closed[next]&&score<g[next]){g[next]=score;parent[next]=at;push(next,score+heuristic(x+dx,y+dy))}
      }
    }
    return null;
  }
  function sameComponent(m,start,end){
    const sx=Math.floor(start.x/m.cellSize),sy=Math.floor(start.y/m.cellSize),ex=Math.floor(end.x/m.cellSize),ey=Math.floor(end.y/m.cellSize);
    if(!allowed(m,sx,sy)||!allowed(m,ex,ey))return false;
    const info=componentMap(m);return info.labels[sy*m.cols+sx]===info.labels[ey*m.cols+ex];
  }
  return {allowed,nearest,path,plan,clearSegment,smooth,sameComponent};
})();
if(typeof module!=='undefined')module.exports=AgoGrid;
