const fs = require('node:fs');
const path = require('node:path');

// Copias reproducibles: el navegador nunca accede a node_modules.
const root = path.join(__dirname, '..');
const target = path.join(root, 'assets', 'design');
fs.mkdirSync(target, { recursive: true });
const gsapRoot = path.dirname(require.resolve('gsap/package.json'));
const lucideRoot = path.dirname(require.resolve('lucide-static/package.json'));
const animation = fs.readFileSync(path.join(gsapRoot, 'dist/gsap.min.js'), 'utf8');
fs.writeFileSync(path.join(target, 'gsap.min.js'), animation.replace(/\/\/# sourceMappingURL=.*$/gm, ''));
fs.writeFileSync(path.join(target, 'GSAP-LICENSE.txt'), 'GSAP. Copyright GreenSock. License: https://gsap.com/standard-license/\nThe original notice is preserved in gsap.min.js.\n');
fs.copyFileSync(path.join(lucideRoot, 'LICENSE'), path.join(target, 'LUCIDE-LICENSE.txt'));
for (const icon of ['utensils', 'wifi', 'bed-double', 'trees']) {
    fs.copyFileSync(path.join(lucideRoot, 'icons', `${icon}.svg`), path.join(target, `${icon}.svg`));
}
console.log('Animaciones e iconos locales preparados.');
