(() => {
    const root=document.documentElement;
    root.classList.add('js');
    const toggle=document.querySelector('.menu-toggle'),nav=document.getElementById('site-nav');
    function close(){nav.classList.remove('is-open');toggle.setAttribute('aria-expanded','false');}
    toggle.addEventListener('click',()=>{const open=toggle.getAttribute('aria-expanded')!=='true';nav.classList.toggle('is-open',open);toggle.setAttribute('aria-expanded',String(open));});
    nav.addEventListener('click',event=>{if(event.target.closest('a'))close();});
    document.addEventListener('keydown',event=>{if(event.key==='Escape'&&toggle.getAttribute('aria-expanded')==='true'){close();toggle.focus();}});
    const bubble=document.getElementById('availability-bubble');
    const header=document.querySelector('.site-header');
    const booking=document.querySelector('.booking-panel');
    if(bubble&&header&&booking&&typeof IntersectionObserver==='function'){
        let headerVisible=true,bookingVisible=false;
        const updateBubble=()=>{bubble.hidden=headerVisible||bookingVisible;};
        const navigationObserver=new IntersectionObserver(entries=>{
            for(const entry of entries){
                if(entry.target===header)headerVisible=entry.isIntersecting;
                if(entry.target===booking)bookingVisible=entry.isIntersecting;
            }
            updateBubble();
        });
        navigationObserver.observe(header);
        navigationObserver.observe(booking);
        // Al volver desde otra página, se reevalúa la posición sin temporizadores.
        window.addEventListener('pageshow',()=>{
            headerVisible=header.getBoundingClientRect().bottom>0;
            const rect=booking.getBoundingClientRect();
            bookingVisible=rect.top<window.innerHeight&&rect.bottom>0;
            updateBubble();
        });
    }
    const preference=window.matchMedia('(prefers-reduced-motion: reduce)');
    let observer, animationContext;
    const seen=new WeakSet();
    function motion(){
        observer?.disconnect();
        animationContext?.revert();
        const staticPreview=window.self!==window.top||new URLSearchParams(window.location.search).get('motion')==='off';
        const gsap=window.gsap;
        if(staticPreview||preference.matches||!gsap||typeof IntersectionObserver!=='function')return;
        const expressive=root.dataset.layout==='a';
        // No se oculta contenido antes de entrar en pantalla. Si falla la biblioteca,
        // o se activa reducir movimiento, toda la página sigue disponible.
        animationContext=gsap.context(()=>{});
        animationContext.add('reveal',element=>{
            if(seen.has(element))return;
            seen.add(element);
            const hero=element.classList.contains('hero-copy');
            const photograph=element.tagName==='FIGURE';
            gsap.from(hero?element.children:element,{
                opacity:0,
                // Solo se desplazan fotografías: el texto conserva su posición
                // para evitar suavizado durante transformaciones subpíxel.
                y:expressive&&photograph?16:0,
                force3D:false,
                duration:expressive ? .65 : .28,
                stagger:hero&&expressive ? .07 : 0,
                ease:'power2.out',
                clearProps:'opacity,transform'
            });
        });
        observer=new IntersectionObserver(entries=>{
            for(const entry of entries)if(entry.isIntersecting){
                animationContext.reveal(entry.target);
                observer.unobserve(entry.target);
            }
        },{threshold:.08});
        for(const element of document.querySelectorAll('[data-reveal]'))observer.observe(element);
    }
    preference.addEventListener('change',motion);motion();
})();
