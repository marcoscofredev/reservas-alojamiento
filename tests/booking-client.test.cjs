const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const vm=require('node:vm');
async function load({deferredCode=false}={}) {
    const ids=['resultado-reserva','reserva-medio','pago-simulado','pago-descripcion','pago-controles','reserva-correo','verificacion-correo','estado-codigo','reserva-total','codigo-correo','pedir-codigo','validar-codigo'];
    const elements=Object.fromEntries(ids.map(id=>[id,{id,value:'',textContent:'',dataset:{},handlers:{},disabled:false,addEventListener(event,handler){this.handlers[event]=handler;},reportValidity(){return true;}}]));
    elements['reserva-medio'].value='online';elements['reserva-medio'].querySelector=()=>({disabled:false});
    elements['reserva-correo'].value='ficticio@example.com';
    elements['pago-controles'].querySelectorAll=()=>[];
    elements['verificacion-correo'].querySelectorAll=()=>[elements['pedir-codigo'],elements['validar-codigo']];
    const requests=[],saved=new Map();let finishCode;
    const proof={id:'12345678-1234-1234-1234-123456789abc',proofToken:'a'.repeat(64)};
    const window={dispatchEvent(){}};
    vm.runInNewContext(fs.readFileSync('booking-client.js','utf8'),{
        Intl,AbortSignal,Event,window,sessionStorage:{getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value),removeItem:key=>saved.delete(key)},
        document:{getElementById:id=>elements[id]},
        fetch:async(url,options={})=>{
            requests.push({url,body:options.body?JSON.parse(options.body):null});
            if(url==='/api/correo/codigo'&&deferredCode)await new Promise(resolve=>{finishCode=resolve;});
            const data=url==='/api/configuracion'?{onlineEnabled:true,transferEnabled:true,verificationRequired:true,maxNights:7}:
                url==='/api/correo/codigo'?{id:proof.id}:url==='/api/correo/verificar'?proof:
                {id:proof.id,accessToken:'b'.repeat(64),status:'pending_payment',amountCents:5500000};
            return {ok:true,json:async()=>data};
        }
    });
    await new Promise(resolve=>setImmediate(resolve));
    const quote={nights:3,amountCents:5500000},dates={checkIn:'2026-12-04',checkOut:'2026-12-07'};
    window.BookingFlow.showQuote(quote,dates);
    const click=id=>elements['verificacion-correo'].handlers.click({target:{id,closest(){return this;}}});
    const reserve=()=>window.BookingFlow.reserve({...dates,quote,guest:{name:'Ficticio',email:elements['reserva-correo'].value,phone:''}});
    return {elements,requests,window,click,reserve,proof,dates,quote,finishCode:()=>finishCode()};
}
test('El formulario impide reservar sin verificar y envía el comprobante después del código',async()=>{
    const ui=await load();
    await assert.rejects(ui.reserve(),error=>/Verificá tu correo/.test(error.publicMessage));
    assert.equal(ui.requests.some(item=>item.url==='/api/solicitudes'),false);
    await ui.click('pedir-codigo');ui.elements['codigo-correo'].value='123456';await ui.click('validar-codigo');
    await ui.reserve();
    const request=ui.requests.find(item=>item.url==='/api/solicitudes');assert.deepEqual(request.body.verification,ui.proof);
    await assert.rejects(ui.reserve(),error=>/Verificá tu correo/.test(error.publicMessage));
});
test('Cambiar el correo o las fechas invalida la verificación anterior',async()=>{
    const ui=await load();await ui.click('pedir-codigo');ui.elements['codigo-correo'].value='123456';await ui.click('validar-codigo');
    ui.elements['reserva-correo'].value='otro@example.com';ui.elements['reserva-correo'].handlers.input();
    await assert.rejects(ui.reserve(),error=>/Verificá tu correo/.test(error.publicMessage));
    await ui.click('pedir-codigo');await ui.click('validar-codigo');
    ui.window.BookingFlow.showQuote(ui.quote,{...ui.dates,checkOut:'2026-12-08'});
    await assert.rejects(ui.reserve(),error=>/Verificá tu correo/.test(error.publicMessage));
});
test('Una respuesta de código atrasada no verifica el correo nuevo y el doble clic no duplica el pedido',async()=>{
    const ui=await load({deferredCode:true});const pending=ui.click('pedir-codigo');await ui.click('pedir-codigo');
    assert.equal(ui.requests.filter(item=>item.url==='/api/correo/codigo').length,1);
    ui.elements['reserva-correo'].value='otro@example.com';ui.elements['reserva-correo'].handlers.input();
    ui.finishCode();await pending;await ui.click('validar-codigo');
    assert.equal(ui.requests.some(item=>item.url==='/api/correo/verificar'),false);
    assert.equal(ui.elements['pedir-codigo'].disabled,false);
});
