# Landing SPA — MapLense

Landing autocontenida en HTML, CSS y JavaScript, sin build ni dependencias. Usa
las capturas reales de la app en diapositivas animadas con preguntas y respuestas.

## Abrir

Con el servidor de desarrollo:

```bash
npm run dev
# http://localhost:5173/landing/index.html
```

En producción se publica con el resto de `public/`:

```text
https://agarnung.github.io/map-lense/landing/
```

También se puede abrir con cualquier servidor estático:

```bash
python3 -m http.server 8000 --directory public
# http://localhost:8000/landing/index.html
```

## Contenido

- `index.html` — estructura y enlaces.
- `styles.css` — animaciones, Ken Burns, glass, responsive y reduced motion.
- `app.js` — navegación, teclado, swipe, rueda, autoplay, pausa, progreso e i18n con switch ES/EN.
- `slides.js` — marca, enlaces, UI y contenido en español e inglés (`site.ui` y `slides[].es/en`).
- `img/` — capturas reales de la app.
- `fonts/` — Atkinson Hyperlegible.

Las diapositivas preguntan, por ejemplo, qué comen en Senegal, cómo son los
habitantes de Cusco, qué monumentos hay en Santorini, cómo son los paisajes de
Ciudad del Cabo o cómo preparar platos asiáticos. Cada respuesta enlaza a la app.

## Reutilizar en otro proyecto

La landing es genérica: cambia solo `slides.js` (marca, enlaces y contenido en
español e inglés) y sustituye `img/`. `app.js` y `styles.css` no contienen textos
ni datos del proyecto. Si cambias la paleta, edita las variables de `:root` en
`styles.css`.

## Idiomas

La landing comparte `world-faces:lang` con la app, usa `lang` en `<html>`, traduce
`site.ui` y `slides[].es/en`, y muestra un switch `ES/EN` en la barra superior.
Añade un idioma creando otra clave en `site.ui` y en cada diapositiva.

## Navegación

- Teclado: flechas izquierda/derecha, Inicio/Fin y espacio para pausar.
- Táctil: desliza izquierda/derecha; también funciona el panel táctil con gesto
  horizontal.
- Botones y bolitas del carrusel; autoplay de 9 s con pausa al pasar el ratón.

## Regenerar capturas

Las capturas se regeneran con la app en marcha y Chrome DevTools Protocol:

```bash
python3 scripts/capture-landing.py
```

Las imágenes de `docs/screenshots/` se copian a `img/` para que la landing sea
autocontenida.
