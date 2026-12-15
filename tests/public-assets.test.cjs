const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createApp } = require('../server');
const { createMemoryStore } = require('../reservation-store');

function publicResources(html) {
    const resources = new Set();
    for (const [tag] of html.matchAll(/<(?:link|script|img|a)\b[^>]*>/gi)) {
        const attributes = Object.fromEntries(Array.from(tag.matchAll(/([\w-]+)="([^"]*)"/g), match => [match[1], match[2]]));
        if (tag.startsWith('<a') && !/\bdata-gallery\b/.test(tag)) continue;
        if (tag.startsWith('<link') && attributes.rel !== 'stylesheet') continue;
        if (attributes.src || attributes.href) resources.add(attributes.src || attributes.href);
        if (attributes.srcset) {
            for (const candidate of attributes.srcset.split(',')) resources.add(candidate.trim().split(/\s+/)[0]);
        }
    }
    return resources;
}

for (const prefix of ['/', '/reservas-alojamiento/']) {
    test(`Los recursos públicos se resuelven dentro de ${prefix}, incluidos srcset y enlaces de galería`, async t => {
        const app = express();
        // Sin rutas de respaldo en la raíz: una URL absoluta incorrecta falla en el prefijo.
        app.use(prefix, createApp({ store: createMemoryStore(), admin: false }));
        const server = app.listen(0, '127.0.0.1');
        await once(server, 'listening');
        t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
        const page = new URL(prefix, `http://127.0.0.1:${server.address().port}`);
        const response = await fetch(page);
        assert.equal(response.status, 200);
        const html = await response.text();
        const resources = publicResources(html);
        assert.ok(resources.size >= 30, 'Incluye estilos, scripts, iconos, fotos y miniaturas.');
        assert.equal(/<base\b/i.test(html), false, 'No se cambia la base de las rutas de API ni de los enlaces.');

        for (const resource of resources) {
            const url = new URL(resource, page);
            assert.equal(url.origin, page.origin);
            assert.ok(url.pathname.startsWith(prefix), `${resource} sale del prefijo ${prefix}`);
            const asset = await fetch(url);
            assert.equal(asset.status, 200, url.href);
            const type = url.pathname.endsWith('.css') ? /^text\/css/ : url.pathname.endsWith('.js')
                ? /^(?:application|text)\/javascript/ : /^image\//;
            assert.match(asset.headers.get('content-type'), type, url.href);
            if (url.pathname.endsWith('.css')) {
                const css = await asset.text();
                const references = Array.from(css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)|@import\s+["']([^"']+)["']/g), match => match[1] || match[2]);
                for (const reference of references) {
                    if (/^(?:data:|https?:|#)/.test(reference)) continue;
                    const dependency = new URL(reference, url);
                    assert.ok(dependency.pathname.startsWith(prefix), dependency.href);
                    assert.equal((await fetch(dependency)).status, 200, dependency.href);
                }
            } else {
                assert.ok((await asset.arrayBuffer()).byteLength > 0, url.href);
            }
        }
    });
}
