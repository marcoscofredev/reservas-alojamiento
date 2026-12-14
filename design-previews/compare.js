(() => {
    let mode='desktop';
    const frames=Array.from(document.querySelectorAll('iframe'));
    function fit(frame){
        const width=mode==='mobile'?390:1440;
        const wrap=frame.parentElement;
        frame.width=String(width);
        const scale=Math.min(1,wrap.clientWidth/width);
        const height=frame.contentDocument?.body.scrollHeight || 1900;
        frame.height=String(height);
        frame.style.transform=`scale(${scale})`;
        wrap.style.height=`${Math.ceil(height*scale)}px`;
    }
    for(const frame of frames){
        frame.addEventListener('load',()=>{
            fit(frame);
            const content=frame.contentDocument;
            if(content)new ResizeObserver(()=>fit(frame)).observe(content.body);
        });
        new ResizeObserver(()=>fit(frame)).observe(frame.parentElement);
    }
    for(const button of document.querySelectorAll('[data-device]'))button.addEventListener('click',()=>{
        mode=button.dataset.device;document.body.dataset.device=mode;
        for(const item of document.querySelectorAll('[data-device]'))if(item.tagName==='BUTTON')item.setAttribute('aria-pressed',String(item===button));
        document.getElementById('view-help').textContent=mode==='mobile'?'Vista de celular. Las dos propuestas se muestran a 390 píxeles de ancho.':'Vista de computadora. Abrí cada propuesta en tamaño real para recorrerla y probar los controles.';
        for(const frame of frames)fit(frame);
    });
})();
