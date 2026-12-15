// Native player-visible map cells; retain continuous raw/top-origin positions.
(function(root){
  'use strict';
  function describe(m){
    if(!m||!Number.isInteger(m.cols)||!Number.isInteger(m.rows)||m.cols<1||m.rows<1||!Number.isFinite(m.cellSize)||m.cellSize<=0)return null;
    return {origin:'bottom-left',rawOrigin:'top-left',xDirection:'right',yDirection:'up',
      cellSize:m.cellSize,cols:m.cols,rows:m.rows,minX:0,minY:0,maxX:m.cols-1,maxY:m.rows-1};
  }
  const point=p=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
  function validCell(m,c){const d=describe(m);return !!d&&point(c)&&Number.isInteger(c.x)&&Number.isInteger(c.y)&&c.x>=0&&c.y>=0&&c.x<=d.maxX&&c.y<=d.maxY}
  function fromWorld(m,p){
    const d=describe(m);if(!d||!point(p)||p.x<0||p.y<0||p.x>=d.cols*d.cellSize||p.y>=d.rows*d.cellSize)return null;
    return {x:Math.floor(p.x/d.cellSize),y:d.rows-1-Math.floor(p.y/d.cellSize)};
  }
  function cellBounds(m,c){
    if(!validCell(m,c))return null;
    return {left:c.x*m.cellSize,top:(m.rows-1-c.y)*m.cellSize,width:m.cellSize,height:m.cellSize};
  }
  function toWorld(m,c){const r=cellBounds(m,c);return r?{x:r.left+r.width/2,y:r.top+r.height/2}:null}
  function transformValid(m,p,camera,zoom){return !!describe(m)&&point(p)&&point(camera)&&Number.isFinite(zoom)&&zoom>0}
  function screenToWorld(m,p,camera,zoom){return transformValid(m,p,camera,zoom)?{x:camera.x+p.x/zoom,y:camera.y+p.y/zoom}:null}
  function worldToScreen(m,p,camera,zoom){return transformValid(m,p,camera,zoom)?{x:(p.x-camera.x)*zoom,y:(p.y-camera.y)*zoom}:null}
  function format(c){return point(c)&&Number.isInteger(c.x)&&Number.isInteger(c.y)?'('+c.x+', '+c.y+')':'—'}
  const api={describe,validCell,fromWorld,cellBounds,toWorld,screenToWorld,worldToScreen,format};
  root.AgoCoordinates=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
