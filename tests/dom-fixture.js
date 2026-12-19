class Element{
  constructor(tag='div'){this.tag=tag;this.tagName=tag.toUpperCase();this.children=[];this.style={};this.dataset={};this.handlers={};this.attrs={};this.value='';this.checked=false;this.open=false;this.parentElement=null}
  append(...nodes){for(const value of nodes){const node=typeof value==='string'?{textContent:value}:value;this.children.push(node);node.parentElement=this}}replaceChildren(...nodes){this.children=[];this.append(...nodes)}
  prepend(...nodes){for(const node of nodes)node.parentElement=this;this.children.unshift(...nodes)}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(node=>node!==this);this.parentElement=null}
  setAttribute(name,value){this.attrs[name]=value}removeAttribute(name){delete this.attrs[name]}addEventListener(name,handler){this.handlers[name]=handler}
  querySelectorAll(tag){return this.children.filter(node=>node.tag===tag)}
  getBoundingClientRect(){return {left:0,top:0,width:1000,height:650}}getContext(){return new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{get:(obj,key)=>obj[key]||(()=>{})})}
  focus(){}showModal(){this.open=true}close(){this.open=false}
}
const elements=new Map([...template.matchAll(/<([a-z][a-z0-9]*)\b[^>]*\bid="([^"]+)"/g)].map(match=>[match[2],new Element(match[1])])),body=new Element('body');
const nodes=()=>{const result=[...elements.values()];function visit(node){result.push(node);for(const child of node.children)visit(child)}visit(body);return result};
const document={body,getElementById:id=>elements.get(id)||null,createElement:tag=>new Element(tag),querySelector:selector=>selector==='dialog[open]'?nodes().find(node=>node.tag==='dialog'&&node.open)||null:null};
class LocalImage{set src(src){images.add(src);assert(fs.existsSync(src),'Missing lazy asset '+src);queueMicrotask(()=>this.onload?.())}}
