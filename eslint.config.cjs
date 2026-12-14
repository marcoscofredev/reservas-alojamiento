const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
    { ignores: ['node_modules/**', 'output/**', 'tmp/**', 'imagenes/**', 'assets/design/**'] },
    js.configs.recommended,
    {
        files: ['**/*.js', '**/*.cjs'],
        languageOptions: { ecmaVersion: 'latest', sourceType: 'commonjs', globals: globals.node },
        rules: {
            'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
            'eqeqeq': ['error', 'always']
        }
    },
    {
        files: ['script.js', 'gallery.js', 'booking-client.js', 'admin-client.js', 'site-ui.js', 'design-previews/compare.js'],
        languageOptions: { sourceType: 'script', globals: { ...globals.browser, Availability: 'readonly' } }
    },
    {
        files: ['guest.js', 'admin-routes.js', 'gmail-mailer.js'],
        // Estas expresiones rechazan caracteres de control en datos de entrada.
        rules: { 'no-control-regex': 'off' }
    }
];
