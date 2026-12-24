/* =====================================================================
   Cambios de Skalix Tool (12 nov 2026): cómo se muestran en la web las notas
   de cada versión de GitHub. Lo usan el inicio (sección Cambios), /cambios/ y
   armar-cambios.js (Node), que escribe la lista fija de /cambios/ para Google.
   ⛔ Nunca se publica cómo se consigue el Pro (prueba, códigos, canje, «Pedir
      Pro», Suscripción, Invita y gana, invitaciones) ni lo interno (Administrador, cuenta dueña): esos
      puntos se sacan solos con SENSIBLE. Si una versión queda vacía, dice
      «Ajustes internos».
   ⛔ Las notas de octubre (1.1 a 1.4) tenían voseo y sin tildes: van
      reescritas a mano en REESCRITAS. Si GitHub cambia una, acá no cambia.
   ===================================================================== */
(function (raiz, hecho) {
  if (typeof module === 'object' && module.exports) module.exports = hecho();
  else raiz.SkalixCambios = hecho();
})(this, function () {
  'use strict';

  var SENSIBLE = /(prueba de (skalix )?pro|c[oó]digos? (de )?pro|c[oó]digo pro|canje|canjea|pedir (skalix )?pro|administrador|cuenta due[ñn]a|dar o quitar pro|se activa solo si|suscripci[oó]n|firmado desde|72 horas|invita y gana|referid|invit[aoó]|pasen a pro|pasaron a pro|meses de pro)/i;

  // Reescritas a mano: neutro, con tildes, contando qué estaba roto.
  var REESCRITAS = {
    '1.1.0': ['Diagnóstico dentro de la app: mide la PC y la conexión y recomienda qué poner en OBS.'],
    '1.1.1': ['Los avisos de «Guardado» y los errores aparecen flotando abajo, siempre a la vista.'],
    '1.2.0': ['El diagnóstico ahora revisa OBS, no solo recomienda: lee lo que tienen puesto Twitch y el vertical de Aitum, marca lo que no coincide y dice dónde se arregla.'],
    // 1.3.0: «pisaba» y «Ojo con esto» → neutro. 1.5.0: traía la dirección local partida en dos y sin tildes.
    '1.3.0': ['Historial de directos: pestaña nueva con cuántos hiciste, cuántas horas estuviste al aire y un gráfico de los últimos 30 días.',
              'Hasta ahora la app guardaba solo el último directo y lo reemplazaba apenas empezabas otro, así que todo lo anterior se perdía. Desde esta versión queda anotado.',
              'Recorrido de bienvenida la primera vez que se abre: cinco pantallas con lo que no se puede adivinar mirando.'],
    '1.5.0': ['Nuevo: contador de cofres para el overlay «Cazando el token pirata». Muestra cuántos cofres se abrieron y se actualiza solo en vivo.',
              'Cuando sale el token, un botón lo marca y el overlay pasa a dorado con el número de cofre en el que salió.'],
    '1.4.0': ['Revisión completa de la app: 25 arreglos.',
              'Ninguna página web abierta puede cortarte el directo: la app solo acepta órdenes de sí misma.',
              'Un historial dañado ya no se pierde: se aparta y se puede recuperar.'],
    '1.4.1': ['Segunda revisión, sobre el motor y el arranque: 25 arreglos más.',
              'TikTok vuelve a conectarse solo si se corta internet.',
              'El botón «Terminar stream» vuelve a funcionar.'],
    '1.4.2': ['Las estadísticas de TikTok ya no aceptan órdenes de otras páginas abiertas: solo del panel y del tablero.'],
    '1.4.3': ['Si falta instalar OBS, Aitum o el generador de claves, la app ya no te devuelve a la configuración cada vez que la abres: entras al tablero y ahí te avisa.',
              'Si TikTok cerraba el LIVE de su lado, la app ya no queda creyendo que sigues al aire.'],
    '1.4.4': ['El título del LIVE se bloquea mientras estás al aire, porque TikTok no deja cambiarlo con el directo abierto.'],
    '1.4.5': ['La app se actualiza sola: tocas Actualizar y vuelve en unos segundos.',
              'El instalador cierra solo lo que esté abierto y ya está en español.'],
    '1.4.6': ['El botón de encendido pide mantenerlo apretado también para empezar: antes un clic o la barra espaciadora podían abrir un directo sin querer.',
              'Un segundo OBS ya no arranca en blanco ni deja a Aitum sin destino de emisión.'],
    '1.4.7': ['Un toque corto en el botón de encendido ahora te dice que hay que mantenerlo apretado, en vez de no hacer nada.'],
    '1.4.8': ['Si quedó abierto un LIVE de TikTok de antes, la app te lo dice antes de pedir una clave nueva, en vez de mandarte a buscar el problema en Aitum.'],
    '1.4.9': ['Revisión de OBS avisa si tienes prendida la Transmisión Mejorada de Twitch: con ella, OBS se cerraba de golpe al empezar el directo.'],
    '1.6.4': ['Contador de cofres exacto: cada partida que terminas suma sola los cofres que abriste (leído de la repetición).'],
    '1.6.5': ['Contador de cofres: en partidas en equipo usa tu cuenta de Epic para saber cuál jugador eres y no contar los cofres de tus compañeros.'],
    '1.6.6': ['Token pirata automático: cuando consigues el acceso a la Tienda Pirata, el festejo sale solo al volver al lobby (con la cuenta de Epic conectada).'],
    '1.6.7': ['Seguidores: los espíritus flotan siempre sin cortarse y van rotando entre todos los de la temporada (normales, malditos y de fortuna).'],
    '1.6.8': ['Contador de cofres: en escuadrones y tríos ahora suma todos tus tramos de la partida (al reaparecer o al revivirte).'],
    '1.7.0': ['Primera actualización por parche liviano.'],
    // 1.9.45: una sola frase de más de 260 letras (se cortaba a la mitad).
    '1.9.45': ['En el panel de chat de OBS, toca el número de Twitch o de TikTok y se abre la lista de personas: en Twitch, quiénes están en el chat; en TikTok, quiénes más regalaron y quiénes pasaron por el directo.',
               'Para ver la lista de Twitch, vuelve a conectar Twitch una vez en Ajustes.',
               'Si elegiste solo overlays o solo contar cofres, la app te lleva directo a Overlays, sin pasar por el diagnóstico, y solo ves lo que elegiste.'],
    // 1.9.56 y 1.9.58: sin el programa de invitaciones (es cómo se consigue el Pro).
    '1.9.56': ['Skalix estrena su diseño: letras nuevas (Unbounded en títulos y números, Geist en el resto), colores más legibles y bordes más limpios.'],
    '1.9.58': ['Nuevo buscador: Ctrl+K (o el botón Buscar de arriba) desde cualquier pantalla.',
               'Escribe y salta a una pantalla, a un overlay o a una acción rápida: buscar actualización, callar la voz del bot, reconectar TikTok, medir la PC o revisar tus partidas.',
               'Lo último que usaste queda arriba.'],
    '1.7.1': ['Contador de cofres más preciso: lee también los modos sin reloj de partida, descarta repeticiones cortadas y se corrige solo.'],
    // 1.9.80: traía de ejemplo el nombre de un espectador real de TikTok.
    '1.9.80': ['Los nombres de TikTok con letras Tai Viet ya no salen con cuadraditos en el Tablero, En vivo y el chat de OBS.'],
    // 1.9.88: «cómo te anda Skalix» → neutro.
    '1.9.88': ['Detalles que hacen más amable la app.',
               'En Ajustes ves lo nuevo de cada versión, y al escuchar una voz aparece su onda en vivo.',
               'Comentar ahora tiene estrellas para decir qué tal te funciona Skalix, y el Tablero abre con una entrada nueva.'],
    // 1.9.99: el filtro sacaba el punto de la barra nueva por nombrar «Suscripción»; va sin esa palabra, el resto igual.
    '1.9.99': ['Los overlays online gastan mucho menos datos: cada overlay recibe solo lo suyo y el estado completo lo lee una vez al abrirse.',
               'Panel del chat de OBS nuevo (Tu directo con monedas, bits, likes y seguidores por plataforma, pestaña Regalos y gente mirando abajo).',
               'Barra de arriba nueva y pulido de Ajustes, Acciones, Puntos, Historial y Diagnóstico.',
               'Con TikTok elegido, los comandos de Twitch ya no se ejecutan.',
               'Arreglos en alertas, seguidor y galería.'],
    // 1.9.89: el filtro sacaba el punto entero por nombrar «Suscripción» (cómo se consigue el Pro); va sin esa palabra.
    '1.9.89': ['Íconos que se mueven.',
               'Ajustes, Conexiones, el Subathon y otras partes tienen íconos nuevos que hacen un gesto al pasar el mouse.',
               'La pregunta de Comentar ahora dice «¿Qué tal te funciona Skalix?».'],
    // 1.9.91: el segundo punto pasaba de 200 letras y la lista lo cortaba en «sumar tiempo al…»; va en dos, mismas palabras.
    '1.9.91': ['Nueva pantalla Acciones: arma reglas de «cuando pasa esto, Skalix hace aquello» para tu directo.',
               'Una regla se activa cuando llega un regalo, un seguidor, likes, una sub, bits, un raid o un comando del chat.',
               'Skalix puede reproducir un sonido tuyo, mostrar una alerta en pantalla, hablar con la voz del bot, cambiar la escena de OBS, escribir en el chat o sumar tiempo al subathon.',
               'Cada regla se prueba con un botón sin estar al aire, y los regalos que te llegan se suman solos a la lista con su foto.'],
    // 1.9.93: «rebalsa» es regional; va «se desborda» (pedido de Desarrollo, igual que en la galería de overlays).
    '1.9.93': ['Dos overlays nuevos: el Cofre de regalos, que se llena con cada regalo de TikTok y se desborda al llegar a la meta, y el Marco de cámara, con tu nombre y tres estilos.',
               'En Diagnóstico, cada consejo para cuando se traba o pierdes fotogramas trae un dibujo de OBS con lo que hay que tocar resaltado.']
  };

  function limpiar(t) {
    // 16 dic 2026 · #73 (pedido de la Principal): las notas pueden traer comentarios HTML ocultos que son interruptores
    // de la app (<!-- … -->). Nunca se muestran: se borran antes que nada, igual que en la app.
    // El segundo reemplazo saca un comentario que quedó sin cerrar, hasta el final.
    return String(t || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<!--[\s\S]*$/, '').replace(/\r/g, '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/^#+\s*/gm, '').replace(/[*_`>]/g, '').trim();
  }
  function oraciones(p) {
    var r = [], re = /[^.!?]+(?:[.!?]+(?=\s|$)|$)/g, m;
    while ((m = re.exec(p))) { var s = m[0].trim(); if (s) r.push(s); }
    return r;
  }
  function recortar(s) { return s.length > 260 ? s.slice(0, 257).replace(/\s+\S*$/, '') + '…' : s; }

  // Los puntos de una versión, listos para mostrar (máximo 4).
  function puntos(tag, cuerpo) {
    var v = String(tag || '').replace(/^v/i, '');
    if (REESCRITAS[v]) return REESCRITAS[v].slice();
    var p = limpiar(cuerpo).split(/\n\s*\n/)[0].replace(/\s+/g, ' ').trim();
    if (!p) return [];
    var crudos = p.indexOf(' · ') >= 0 ? p.split(' · ') : oraciones(p);
    // Una frase larga con varias cosas separadas por «;» se parte ahí, en vez de cortarla con «…».
    var piezas = [];
    crudos.forEach(function (s) { if (s.length > 200 && s.indexOf('; ') >= 0) piezas.push.apply(piezas, s.split('; ')); else piezas.push(s); });
    var r = [];
    piezas.forEach(function (s) {
      s = s.trim().replace(/^[-–•]\s*/, '');
      if (!s || !/[a-z0-9áéíóúñ]/i.test(s) || SENSIBLE.test(s)) return;   // sin restos sueltos como «».
      if (!/[.!?…)]$/.test(s)) s += '.';
      r.push(recortar(s.charAt(0).toUpperCase() + s.slice(1)));
    });
    return r.slice(0, 4);
  }

  // Etiquetas para filtrar (por palabras de cada punto).
  var ETIQUETAS = [
    ['overlays', 'Overlays', /overlay|alerta|seguidor|ranking|subathon|\bmeta\b|torneo|festejo|mejor regalo|mejor racha|ahora suena|regalos por tamaño/i],
    ['cofres', 'Cofres', /cofre/i],
    ['twitch', 'Twitch', /twitch|\bbot(?![a-z0-9áéíóúñ])|chat del panel|panel de chat de obs/i],
    ['tiktok', 'TikTok', /tiktok|en la sala|chat del panel|panel de chat de obs/i],
    ['arreglos', 'Arreglos', /arregl|ya no |se traba|vuelve a |no se perd|se perd[ií]a|antes pod[ií]a|se cerraba|se caía|se cae|fallaba|más estable|ya no te /i]
  ];
  function etiquetas(textos) {
    var t = [].concat(textos).join(' ');
    return ETIQUETAS.filter(function (e) { return e[2].test(t); }).map(function (e) { return e[0]; });
  }
  // Inicio: hasta 2 puntos por versión. Si la versión arregló algo, ese punto va primero
  // (la sección dice «Cada versión dice qué estaba roto»).
  function destacados(tag, cuerpo) {
    var p = puntos(tag, cuerpo);
    var arr = ETIQUETAS.filter(function (e) { return e[0] === 'arreglos'; })[0][2];
    var a = p.filter(function (s) { return arr.test(s); })[0];
    if (!a) return p.slice(0, 2);
    return [a].concat(p.filter(function (s) { return s !== a; }).slice(0, 1));
  }
  function nombreEtiqueta(k) { var e = ETIQUETAS.filter(function (x) { return x[0] === k; })[0]; return e ? e[1] : k; }

  // 1.9.10 > 1.9.9
  function compara(a, b) {
    var x = String(a).replace(/^v/i, '').split('.').map(Number), y = String(b).replace(/^v/i, '').split('.').map(Number);
    for (var i = 0; i < Math.max(x.length, y.length); i++) { var d = (x[i] || 0) - (y[i] || 0); if (d) return d; }
    return 0;
  }

  return { puntos: puntos, destacados: destacados, etiquetas: etiquetas, nombreEtiqueta: nombreEtiqueta, compara: compara, SENSIBLE: SENSIBLE };
});
