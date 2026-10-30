// todo: get better way to do all this, i mean stops detection but this is probaly really bad (had )

export function normalizeScramjetMarkers(source: string): string {
  source = source
    .replace(
      'get(){return["src","data","href","action","formaction"].includes(t)?(0,l.v2)(r.get.call(this),e.context):r.get.call(this)}',
      'get(){if("src"===t&&"IMG"===this.tagName){var q=this.getAttribute("src");if(q)try{return new URL(q,location.origin).href}catch(z){}}return["src","data","href","action","formaction"].includes(t)?(0,l.v2)(r.get.call(this),e.context):r.get.call(this)}',
    )
    .replace(
      'get(){return["src","data","href","action","formaction"].includes(I)?(0,o.v2)(g.get.call(this),A.context):g.get.call(this)}',
      'get(){if("src"===I&&"IMG"===this.tagName){var q=this.getAttribute("src");if(q)try{return new URL(q,location.origin).href}catch(z){}}return["src","data","href","action","formaction"].includes(I)?(0,o.v2)(g.get.call(this),A.context):g.get.call(this)}',
    );

  const nativeSurfacePatch = `;(function(g){
    const cache=new WeakMap();
    const mask=function(fn){let p=cache.get(fn);if(!p){p=new Proxy(fn,{});cache.set(fn,p)}return p};
    const data=function(o,k){try{const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!("value"in d)||typeof d.value!=="function")return;Object.defineProperty(o,k,{...d,value:mask(d.value)})}catch{}};
    const assigned=function(o,k){try{if(!o)return;const d=Object.getOwnPropertyDescriptor(o,k);if(d&&!d.configurable){if("value"in d&&typeof d.value==="function"&&d.writable)Object.defineProperty(o,k,{...d,value:mask(d.value)});return}let v=Reflect.get(o,k);Object.defineProperty(o,k,{configurable:true,enumerable:d?d.enumerable:true,get(){return typeof v==="function"?mask(v):v},set(n){v=n}})}catch{}};
    assigned(g,"fetch");assigned(g.history,"pushState");assigned(g.history,"replaceState");
    const fix=c=>{try{if(c&&c.matches('link[rel~="canonical"]')){const h=g.location.origin+"/";if(c.href!==h)c.href=h}}catch{}};
    const scan=n=>{if(!n||n.nodeType!==1)return;fix(n);for(const c of n.querySelectorAll('link[rel~="canonical"]'))fix(c)};
    try{scan(g.document.documentElement);new g.MutationObserver(rs=>{for(const r of rs)if(r.type==="attributes")fix(r.target);else for(const n of r.addedNodes)scan(n)}).observe(g.document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:["href","rel"]})}catch{}
  })(this.global);`;
  const hookTail = 'e.disabled&&e.disabled(this,this.global)}get url(){';
  if (source.includes(hookTail)) {
    source = source.replace(hookTail, `e.disabled&&e.disabled(this,this.global);${nativeSurfacePatch}}get url(){`);
  }

  return source
    .replace(
      'document.querySelectorAll("script[scramjet-injected]").forEach(script => script.remove());',
      'document.querySelectorAll("script").forEach(script => { if (script.hasAttribute("scramjet-injected")) script.remove(); });',
    )
    .replaceAll('script[scramjet-injected]', 'script[\\\\scramjet-injected]');
}

export function exposeScramjetController(source: string): string {
  return source.replace(
    /,\$scramjetController=(\w+)\}\)\(\);/,
    ',globalThis.$scramjetController=$1})();',
  );
}
