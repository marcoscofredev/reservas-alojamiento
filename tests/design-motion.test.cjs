const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../site-ui.js'),'utf8');

function load({reduced=false,library=true,framed=false}={}) {
    const preference={matches:reduced,addEventListener(type,listener){this.change=listener;}};
    let observers=0,reverts=0,callbacks;
    const element={classList:{add(){},remove(){},toggle(){},contains(){return false;}},addEventListener(){},setAttribute(){},getAttribute(){return 'false';},dataset:{layout:'a'}};
    const gsap={context(){return {add(name,callback){this[name]=callback;},revert(){reverts++;}};},from(){}};
    const window={matchMedia:()=>preference,location:{search:''},gsap:library?gsap:undefined};
    window.self=window;window.top=framed?{}:window;
    vm.runInNewContext(source,{
        window,URLSearchParams,WeakSet,
        document:{documentElement:element,querySelector:()=>element,getElementById:id=>id==='availability-bubble'?null:element,querySelectorAll:()=>[],addEventListener(){}},
        IntersectionObserver:class {constructor(callback){observers++;callbacks=callback;}disconnect(){}observe(){}unobserve(){}}
    });
    return {preference,get observers(){return observers;},get reverts(){return reverts;},get callback(){return callbacks;}};
}
test('La vista queda disponible sin biblioteca, con movimiento reducido y dentro del comparador',()=>{
    for(const options of [{library:false},{reduced:true},{framed:true}])assert.equal(load(options).observers,0);
});
test('Activar movimiento reducido cancela las animaciones activas y no crea otras',()=>{
    const page=load();assert.equal(page.observers,1);
    page.preference.matches=true;page.preference.change();
    assert.equal(page.reverts,1);assert.equal(page.observers,1);
});
