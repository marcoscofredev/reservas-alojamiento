const fs=require('node:fs/promises');
const path=require('node:path');
function mountDesignPreviews(app) {
    const root=__dirname;
    // Solo el comparador puede enmarcar estas vistas; el sitio y el panel siguen con DENY.
    app.use('/propuestas',(req,res,next)=>{
        res.set('X-Frame-Options','SAMEORIGIN');
        res.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-src 'self'; frame-ancestors 'self'; form-action 'self'; object-src 'none'; base-uri 'self'");
        next();
    });
    app.get(['/propuestas','/propuestas/'],(req,res)=>res.sendFile('compare.html',{root}));
    app.get(['/propuestas/a','/propuestas/b'],async(req,res)=>{
        const layout=req.path.endsWith('/b')?'b':'a';
        const source=await fs.readFile(path.join(root,'proposal.html'),'utf8');
        res.set('Cache-Control','no-store').type('html').send(source.replaceAll('__LAYOUT__',layout));
    });
    app.get(['/propuestas/proposals.css','/propuestas/proposals.js','/propuestas/compare.css','/propuestas/compare.js'],(req,res)=>{
        const shared={'proposals.css':'editorial.css','proposals.js':'site-ui.js'};
        const file=path.basename(req.path);
        res.sendFile(shared[file]||file,{root:shared[file]?path.join(root,'..'):root});
    });
    const assets=['gsap.min.js','utensils.svg','wifi.svg','bed-double.svg','trees.svg'];
    app.get(assets.map(file=>`/propuestas/assets/${file}`),(req,res)=>{
        res.sendFile(path.basename(req.path),{root:path.join(root,'..','assets','design')});
    });
}
module.exports={mountDesignPreviews};
