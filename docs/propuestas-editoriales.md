# Diseño editorial de El Durazno

La opción A, más expresiva, fue elegida y aplicada a la web principal el 28 de noviembre de 2026. El comparador /propuestas/ conserva ambas referencias.

## Diseño y organización
Portada, disponibilidad, alojamiento y servicios, galería, entorno y ubicación, preguntas frecuentes y contacto. Fotos reales retocadas y aprobadas; datos y condiciones conservados del sitio existente. No se agregaron reseñas ni servicios inventados. WhatsApp confirmado: https://wa.me/542942547843.

editorial.css contiene la base compartida con las propuestas; style.css presenta calendario, formulario y secciones completas. site-ui.js gestiona menú accesible y apariciones únicas. La galería recorre 14 fotografías únicas, aunque algunas se repitan visualmente en portada y alojamiento.

## Tecnologías y mantenimiento
HTML, CSS y JavaScript. Grid y Flexbox. GSAP (núcleo, sin ScrollTrigger) coordina apariciones y las revierte al activar movimiento reducido. Cuatro iconos SVG de Lucide. No se cargan fuentes ni bibliotecas remotas. Versiones fijadas en package-lock.json; npm.cmd run design:assets regenera las copias de assets/design y conserva avisos de licencia. Solo las rutas públicas enumeradas sirven estos recursos; node_modules permanece privado.

Textos principales de 20 px en computadora y 18 px en celular, tamaños relativos para etiquetas y navegación, foco visible y controles táctiles. Sin JavaScript, los textos y preguntas siguen disponibles. Sin GSAP o con movimiento reducido, el contenido permanece visible. Sin desplazamiento forzado, bucles ni parallax.

## Verificación
104 pruebas pasaron: reservas, concurrencia, correo, panel, recuperación, galería y seguridad. Se conservaron todos los identificadores originales del formulario y calendario. Revisión en navegador a 1440 y 390 píxeles, sin desbordamiento horizontal: menú y Escape, selección de fechas, importe simbólico, formulario, galería de 14 fotos y preguntas desplegables. No se crearon reservas ni enviaron mensajes desde la página durante la revisión visual; las pruebas funcionales utilizan datos aislados.

## Alcance siguiente
Volver al backend con el propietario. Mercado Pago real, publicación, dominio y HTTPS permanecen fuera de esta entrega local. No se modificaron contraseñas ni datos personales guardados.

## Prioridad de conversión
El calendario está inmediatamente después de la portada. Se reemplazó la barra inferior por una burbuja superior derecha que solo muestra Ver disponibilidad. Aparece al dejar atrás la cabecera y se oculta mientras el panel del calendario esté en pantalla. Sin rebotes, pulsos ni WhatsApp flotante; WhatsApp permanece en Contacto y en la ayuda para estadías largas. El acceso tiene 44 px de alto y texto de 15 px.

## Nitidez
No se detectaron filtros ni transformaciones persistentes en el texto en reposo. Se retiró el desplazamiento del texto durante las apariciones y se desactivó la transformación 3D de GSAP; el desplazamiento breve queda en las fotografías. Se conserva el tamaño de lectura principal. Las vistas reducidas o el zoom del navegador pueden suavizar las letras, por lo que la revisión de nitidez conviene realizarla también al 100 %.
