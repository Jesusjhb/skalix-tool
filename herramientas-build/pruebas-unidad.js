const L = require('./limpiar-publico.js');
let mal = 0; const ok = (nombre, cond, extra) => { if (!cond) { mal++; console.log('FALLA', nombre, extra || ''); } };
const js = (s) => L.limpiarJS(s);
// comentarios que se quitan
ok('línea completa', js('a();\n// nota\nb();\n').out === 'a();\nb();\n', JSON.stringify(js('a();\n// nota\nb();\n').out));
ok('al final de línea', js('a(); // nota\nb();').out === 'a();\nb();', JSON.stringify(js('a(); // nota\nb();').out));
ok('bloque en una línea', js('/* x */\nb();').out === 'b();', JSON.stringify(js('/* x */\nb();').out));
ok('bloque multilínea', js('a();\n/*\n x\n y\n*/\nb();').out === 'a();\nb();', JSON.stringify(js('a();\n/*\n x\n y\n*/\nb();').out));
ok('bloque dentro de código', js('a(/* x */b)').out === 'a( b)' || js('a(/* x */b)').out === 'a(b)', js('a(/* x */b)').out);
ok('bloque pegado entre palabras', js('return/* x */a').out === 'return a', js('return/* x */a').out);
ok('ASI: bloque con salto de línea', js('return /*\n*/ a').out.includes('\n'), JSON.stringify(js('return /*\n*/ a').out));
// lo que NO es comentario
ok('url en texto', js("var u = 'http://x.com/a'; // c").out === "var u = 'http://x.com/a';", js("var u = 'http://x.com/a'; // c").out);
ok('comillas dobles', js('var u = "a//b"; // c').out === 'var u = "a//b";');
ok('regex con //', js('var r = /https?:\\/\\//; // c').out === 'var r = /https?:\\/\\//;', js('var r = /https?:\\/\\//; // c').out);
ok('regex con comillas', js('var r = /["\']/g; var s = "http://a"; // c').out === 'var r = /["\']/g; var s = "http://a";', js('var r = /["\']/g; var s = "http://a"; // c').out);
ok('regex con clase', js('var r = /[/]/; // c').out === 'var r = /[/]/;', js('var r = /[/]/; // c').out);
ok('división', js('var x = a / b / c; // c').out === 'var x = a / b / c;', js('var x = a / b / c; // c').out);
ok('división tras )', js('var x = (a+b) / 2; var y = "//"; // c').out === 'var x = (a+b) / 2; var y = "//";', js('var x = (a+b) / 2; var y = "//"; // c').out);
ok('plantilla con //', js('var t = `http://x ${a} // y`; // c').out === 'var t = `http://x ${a} // y`;', js('var t = `http://x ${a} // y`; // c').out);
ok('plantilla anidada', js('var t = `a ${ `b ${c} // d` } e`; // c').out === 'var t = `a ${ `b ${c} // d` } e`;', js('var t = `a ${ `b ${c} // d` } e`; // c').out);
ok('plantilla con llaves', js('var t = `${ {a:1}.a } // z`; // c').out === 'var t = `${ {a:1}.a } // z`;', js('var t = `${ {a:1}.a } // z`; // c').out);
ok('comentario dentro de ${}', js('var t = `a ${ b /* n */ } c`;').out === 'var t = `a ${ b } c`;' || js('var t = `a ${ b /* n */ } c`;').out === 'var t = `a ${ b  } c`;', js('var t = `a ${ b /* n */ } c`;').out);
// se conservan
ok('licencia', js('/*! MIT x */\na();').out === '/*! MIT x */\na();');
ok('@license', js('/** @license x */\na();').out === '/** @license x */\na();');
ok('sourcemap', js('a();\n//# sourceMappingURL=a.map').out === 'a();\n//# sourceMappingURL=a.map');
ok('pure', js('var a = /*#__PURE__*/ f();').out === 'var a = /*#__PURE__*/ f();');
// css
const css = (s) => L.limpiarCSS(s);
ok('css línea completa', css('a{color:red}\n/* nota */\nb{}').out === 'a{color:red}\nb{}', JSON.stringify(css('a{color:red}\n/* nota */\nb{}').out));
ok('css en la línea', css('a{color:red /* n */;}').out === 'a{color:red ;}' || css('a{color:red /* n */;}').out === 'a{color:red;}', css('a{color:red /* n */;}').out);
ok('css url sin comillas', css('a{background:url(http://x.com/a/*b*/c.png)} /* n */').out === 'a{background:url(http://x.com/a/*b*/c.png)}', JSON.stringify(css('a{background:url(http://x.com/a/*b*/c.png)} /* n */').out));
ok('css texto con /*', css('a:before{content:"/* no */"} /* n */').out === 'a:before{content:"/* no */"}', JSON.stringify(css('a:before{content:"/* no */"} /* n */').out));
ok('css licencia', css('/*! tailwind MIT License */\na{}').out === '/*! tailwind MIT License */\na{}');
// html
const h = (s) => L.limpiarMarcado(s);
ok('html línea completa', h('<p>a</p>\n<!-- nota -->\n<p>b</p>').out === '<p>a</p>\n<p>b</p>', JSON.stringify(h('<p>a</p>\n<!-- nota -->\n<p>b</p>').out));
ok('html en línea', h('<p>a<!-- n -->b</p>').out === '<p>ab</p>');
ok('html multilínea', h('<head>\n<!-- uno\n dos\n-->\n<meta name="x" content="y">\n</head>').out === '<head>\n<meta name="x" content="y">\n</head>', JSON.stringify(h('<head>\n<!-- uno\n dos\n-->\n<meta name="x" content="y">\n</head>').out));
ok('html condicional', h('<!--[if IE]>x<![endif]-->').out === '<!--[if IE]>x<![endif]-->');
ok('html en atributo', h('<a title="<!-- no -->">x</a>').out === '<a title="<!-- no -->">x</a>');
ok('html en script (texto)', h('<script>var s = "<!-- x -->"; // n\n</script>').out === '<script>var s = "<!-- x -->";\n</script>', JSON.stringify(h('<script>var s = "<!-- x -->"; // n\n</script>').out));
ok('html textarea', h('<textarea><!-- queda --></textarea>').out === '<textarea><!-- queda --></textarea>');
ok('html pre', h('<pre>a\n<!-- n -->\nb</pre>').out === '<pre>a\n\nb</pre>', JSON.stringify(h('<pre>a\n<!-- n -->\nb</pre>').out));
ok('html style', h('<style>/* n */\na{b:c}</style>').out === '<style>a{b:c}</style>', JSON.stringify(h('<style>/* n */\na{b:c}</style>').out));
ok('html json-ld', h('<script type="application/ld+json">{"a":"//b"}</script>').out === '<script type="application/ld+json">{"a":"//b"}</script>');
ok('html licencia', h('<!-- Copyright 2026 X -->').out === '<!-- Copyright 2026 X -->');
// robots
ok('robots', L.limpiarRobots('# nota\nUser-agent: *\n# otra\nDisallow:\nSitemap: https://x/s.xml\n').out === 'User-agent: *\nDisallow:\nSitemap: https://x/s.xml\n', JSON.stringify(L.limpiarRobots('# nota\nUser-agent: *\n# otra\nDisallow:\nSitemap: https://x/s.xml\n').out));
// plantillas con CSS / HTML dentro de JS
ok('css en plantilla', js('var s = `a{color:red}\n  /* nota */\n  b{}`;').out === 'var s = `a{color:red}\n  b{}`;', JSON.stringify(js('var s = `a{color:red}\n  /* nota */\n  b{}`;').out));
ok('css en plantilla con ${}', js('var s = `.a{color:${c}} /* n */ .b{x:1}`;').out === 'var s = `.a{color:${c}}  .b{x:1}`;' || js('var s = `.a{color:${c}} /* n */ .b{x:1}`;').out === 'var s = `.a{color:${c}} .b{x:1}`;', js('var s = `.a{color:${c}} /* n */ .b{x:1}`;').out);
ok('glob en plantilla', js('var g = `src/**/*.js`; // n').out === 'var g = `src/**/*.js`;', js('var g = `src/**/*.js`; // n').out);
ok('texto con /* */ que no es css', js('var g = `hola /* x */ mundo`;').out === 'var g = `hola /* x */ mundo`;', js('var g = `hola /* x */ mundo`;').out);
ok('texto entre comillas no se toca', js('var g = "a{b:c} /* x */";').out === 'var g = "a{b:c} /* x */";');
ok('html en plantilla', js('var h = `<div><!-- n --><b>x</b></div>`;').out === 'var h = `<div><b>x</b></div>`;', js('var h = `<div><!-- n --><b>x</b></div>`;').out);
ok('licencia en plantilla css', js('var s = `/*! MIT License */ a{b:c}`;').out === 'var s = `/*! MIT License */ a{b:c}`;');
// idempotencia
ok('idempotente', js(js('a(); // x\n/* y */\nb();').out).quitados === 0);
console.log(mal ? mal + ' pruebas fallaron' : 'Todas las pruebas de unidad pasan');
