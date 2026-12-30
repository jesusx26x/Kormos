# Grupo Arpad: sitio y panel

Sitio de tres marcas (`/arpad`, `/kormos`, `/aracena`) y panel (`/admin`) con contenido y finanzas. Todo el código está en `web/`: antes de tocarlo, lee `web/README.md` (estructura y reglas técnicas) y esto:

@web/AGENTS.md

## Cómo se trabaja

- **Causa, no parche.** Reproduce el fallo, encuentra por qué ocurre y corrige ahí. Si el mismo error puede estar en otro sitio, búscalo y corrígelo también. Nunca se salta, desactiva ni afloja una prueba para que pase.
- **Se verifica mientras se trabaja,** no al final. Cada edición pasa por el estilo y la búsqueda de claves, y nada se sube a GitHub sin `npm run verificar` (ganchos en `.claude/`). Si cambia algo que se ve, además hay que abrirlo en el navegador: computadora y teléfono, y en el panel también en oscuro.
- **Lo aislado se delega** a un subagente (auditorías, búsquedas amplias, investigación) con instrucciones cerradas; sus hallazgos se comprueban antes de actuar. Los de este proyecto están en `.claude/agents/`.
- **Español corriente** en todo lo que lee una persona. En el código, nombres en inglés y comentarios en español que explican el porqué.
- **El repositorio es público.** Nada de claves, datos de clientes, cuentas, nombres de los propietarios ni condiciones de pago: eso va en el panel, nunca en código, documentos ni descripciones de cambios.

## Órdenes

Desde `web/`, con Node 24:

| Orden | Para qué |
|---|---|
| `npm run verificar` | Claves, estilo, tipos, dependencias y pruebas. Obligatoria antes de subir |
| `npm run verificar -- --todo` | Lo anterior, más compilar y recorrer el sitio |
| `npm run entorno` | Base local con contenido de muestra, compilada y abierta en el puerto 3100 |
| `npm run entorno -- --nuevo` | Lo mismo, desde una base vacía. `--cerrar` apaga el servidor |
| `npm run sitio:comprobar` | Recorre el sitio abierto: enlaces, metadatos, imágenes, contraste y desbordes |
| `npm run generate:types`, `generate:importmap` | Tras cambiar campos o componentes del panel |
| `npm run migrate:create -- nombre` | Tras cambiar campos; contra PostgreSQL |

## Memoria viva: errores que no se repiten

**Cada vez que algo falle y se arregle, se anota aquí en el mismo cambio,** en una línea: qué pasa y qué hacer. Si una prueba, una regla o un gancho puede impedirlo, se crea, y aquí queda solo si aún hace falta saberlo. Lo que deje de ser cierto se borra.

### Next.js y React
- Next 16 deja escondidas en el documento las pantallas anteriores: hay `id`, `<details name>` y textos repetidos. Usa `useId`, y en Playwright `:visible` o el rol.
- Un selector de un CSS Module necesita una clase propia; para el modo oscuro, `:global(html[data-theme="dark"]) .clase`. Los `@keyframes` van en el mismo módulo que los usa.
- `next/font` con `preload` precarga la fuente en todas las páginas, aunque se declare en una sola sección. Para precargarla solo ahí: `@font-face` a mano y `preload()` de `react-dom` (`app/fuentes/marcellus.css`).
- Un botón que en el teléfono queda solo como icono no dice nada: o cabe con su texto, o va en el menú.
- `global-not-found.tsx` atiende las direcciones que no existen; `not-found.tsx`, las fichas que no existen. Se cambian juntas.
- Un `<form action={…}>` de React se vacía al terminar, también si el servidor lo rechazó: se pierden las casillas. Envíalo con `onSubmit` y `startTransition` (`SubscribeForm`).
- `<html>` lleva `data-scroll-behavior="smooth"`: sin él, al cambiar de página Next se queda a medio camino y no se ve el título.
- Lo que aparece y desaparece (avisos, filas que se quitan) dice a dónde va el foco.

### Payload y base de datos
- Las pruebas y la consola de Payload necesitan Node 24: con otra versión fallan al leer `payload.config.ts`, con errores que no lo dicen.
- `generate:types` y `generate:importmap` fallan sin `PAYLOAD_SECRET`. Su resultado también cambia al tocar una descripción o un componente, y GitHub lo comprueba.
- PostgreSQL no deja crear una opción de un campo y usarla por defecto en la misma migración: haz dos.
- `libro` y las facturas emitidas son inmutables por disparadores escritos a mano en sus migraciones. Al regenerarlas, vuelve a añadirlos.
- La celda (`Cell`) de un campo de tipo `ui` se dibuja también al abrir la ficha, sin `rowData`: devuelve `null` si falta (`PreviewCell`).
- El CSS sin capa de `custom.css` gana al de Payload, que va en una: no hace falta `!important`.
- El botón que abre el menú está fuera de `.template-default`: se alcanza con `:has(.nav-toggler--is-open)`.
- El menú del panel es propio (`nav/menu.ts`), no el de Payload: una colección o un `global` nuevos no aparecen hasta agregarlos ahí. Y al mover algo, se corrigen las ayudas y las guías que dicen dónde está.
- La ruta de arriba (`StepNav`) no lleva enlace al inicio si está vacía, como en las finanzas: el camino al inicio es `HomeButton`, que va en `components.actions`. Una pantalla propia que use `DefaultTemplate` tiene que pasarle `viewActions`, o sale sin él (`finance/Screen.tsx`).
- Dentro de `beforeLogin` ya hay una transacción abierta: pedir otra conexión ahí puede dejar trabado el panel con muchas entradas a la vez. Lo que se apunta aparte va en `beforeOperation`.
- `beforeOperation` corre antes que los permisos: no rechaces ahí lo que los permisos ya rechazan o quitan (daría 400 en vez de 403).
- No se quitan columnas en la misma publicación que deja de usarlas: la versión anterior sigue atendiendo mientras se migra.
- Al crear fotos o archivos desde un programa, de uno en uno: en paralelo, dos pueden recibir el mismo nombre y fallar.
- Una migración no usa la API de Payload: escribe con los campos de hoy, y una base nueva se detiene al agregar uno. Datos fijos, con SQL; contenido de muestra, en `seed.mts`.

### Seguridad
- Ningún límite puede dejar fuera a otra persona: se cuenta por origen, y lo de los dos pasos solo para quien ya dio bien la contraseña (`payload/security/`).
- Una aprobación desde otro aparato siempre pide copiar un número de la pantalla que espera: con un simple «Sí» se aprueba por cansancio la entrada de otro (`payload/phone/`).
- Todo cambio de acceso pide la contraseña de quien lo hace (`requireOwnPassword`) y avisa por correo. Agregar otra forma de pasar el segundo paso pide, además, el código (`phone/endpoints.ts`).
- Toda conexión a la base pasa por `verifiedUrl` (`payload/databaseUrl.ts`): con `sslmode=require`, que es lo que da Neon, `pg_dump` cifra pero no comprueba con quién habla.
- Un enlace dentro de un correo lleva siempre el dominio (`SITE`).
- Una lista que se descarga va en `.xlsx` (`finance/xlsx.ts`): en un CSV, un texto que empieza por `=` se ejecuta.
- Si una página carga algo de otro dominio, se agrega en `contentPolicy` (`next.config.ts`). El panel, `/confirmar` y `/baja` nunca cargan nada de Google.
- Google ve la dirección de cada enlace que se pulsa y la de la página anterior: nada escrito por la persona va en un `href` (usa `openWhatsApp`), y las páginas con una clave en su dirección llevan `Referrer-Policy: strict-origin`.
- Un texto legal solo promete lo que el código hace: al cambiar qué se guarda o para qué, se revisa la política.
- Cada formulario público lleva sus casillas (`components/forms/Consent`), y al cambiar un texto legal se sube `LEGAL_VERSION`.

### Pruebas y herramientas
- Una prueba suelta: `node --import tsx/esm --test --test-force-exit pruebas/x.test.mts`. Con `npx tsx --test` falla al cargar Payload.
- No compiles (`next build`) mientras otro proceso recorre el sitio abierto desde la misma carpeta: se queda sin archivos. Usa `npm run entorno` y espera.
- El navegador de pruebas no puede suscribirse a los avisos: se entregan al *service worker* con `ServiceWorker.deliverPushMessage` (CDP).
- Las funciones que se pasan a `page.evaluate` desde un archivo que ejecuta `tsx` necesitan `globalThis.__name` en el navegador (ver `comprobar-sitio.mts`).
- Las fotos de la base local están en `uploads/`: con la base de una copia del proyecto y los archivos de otra, todas salen rotas. No es un fallo del sitio.
- En una ficha que no existe, el estado 200 y el título tardío son normales: cuenta el `noindex`.
- `getByLabel("X", { exact: true })` no encuentra un `<select>` ni un campo con «RD$» dentro de su etiqueta: usa el rol y `name: /^X/`.
- axe da contrastes falsos a mitad de una animación: espera a que terminen (`comprobar-sitio.mts`). Y para bajar por una página desde una prueba, `scrollTo({ behavior: "instant" })`: el sitio se desliza con animación y con `scrollTo(0, y)` no baja.
- `npm audit fix` puede bajar de versión un paquete para esquivar el fallo. Sube con `overrides` solo la pieza afectada y no uses `--force`.

### Finanzas
- Un saldo, un total o lo cobrado de una factura nunca se guardan: se suman del libro.
- El precio acordado de un proyecto sigue a sus cotizaciones aprobadas en pesos (`withProjectPrice`), salvo que alguien haya escrito otro.
- Lo que sale en un PDF del cliente no se corta con «…»: se deja fuera entero lo que no quepa (`brief`, `catalogItems.ts`).
- En producción el registro empieza el 1 de enero de 2027; en los demás entornos, un año antes.

### Publicación
- Fusionar en `main` publica el sitio y migra la base real. Una vista previa sin base propia (`BASE_DE_PRUEBAS=1`) se detiene a propósito.
- Una vista previa bloqueada o con error no es el sitio: confirma siempre el despliegue de producción.
