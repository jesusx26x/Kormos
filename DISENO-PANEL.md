# Diseño del panel de administración (Fase 8)

Fecha: 19 de octubre de 2026. Decisiones de Jesús: se personaliza Payload (no se hace un panel propio) y una sola persona o equipo maneja las tres marcas.

**Para quién es:** una persona del negocio, sin conocimientos técnicos, que entra pocas veces por semana para subir una pieza, cambiar un estado o publicar un proyecto. Necesita saber dónde está, qué le falta a cada ficha y qué pasa en el sitio cuando guarda.

## Principios

1. **Lo visual primero.** Las piezas y los proyectos se reconocen por la foto, no por el nombre: cada lista lleva miniatura.
2. **El estado se ve de un vistazo.** Disponible, bajo pedido, próximamente y agotado llevan un color fijo. "Visible en el sitio" es un interruptor, no la palabra "verdadero".
3. **Decir qué falta, no qué está mal.** Cada ficha muestra una lista de "lista para publicar" que se marca sola mientras se llena.
4. **Nada técnico a la vista.** Sin pestaña "API", sin "— Español" detrás de cada campo, sin selector de idioma con una sola opción y sin foto de usuario rota.
5. **La identidad del grupo, sin favorecer una marca.** Fondo cálido del sitio, tipografía Jost y titulares en Cormorant, y los tres monogramas juntos en la entrada.

## Pantallas

### Entrada
- Los tres monogramas al mismo tamaño, el saludo "Panel del sitio" y una frase de ayuda.
- Fondo cálido del sitio.

### Inicio (cambió en diciembre de 2026, ver abajo)
- **Saludo** con el nombre de quien entra y la fecha.
- **Accesos grandes:** Agregar pieza, Agregar proyecto, Agregar paquete y Subir fotos.
- **Una tarjeta por marca** con su color, su monograma y sus cifras:
  - Kormós: piezas visibles, ocultas, agotadas y bajo pedido.
  - Arpad: proyectos y servicios.
  - Aracena: proyectos y paquetes.
  - Cada cifra lleva a la lista ya filtrada.
- **Qué falta:** piezas sin precio visible ni nota, sin archivos de descarga, sin acabados, y fotos sin descripción. Cada línea lleva a la ficha.
- **Últimos cambios:** las ocho fichas modificadas más recientemente, con su foto y la fecha.
- **Ver el sitio:** enlace a la portada pública.

### Listas
- Miniatura de la foto principal en la primera columna (productos, proyectos y servicios).
- El estado de la pieza como etiqueta de color.
- Interruptor "Visible en el sitio" que se cambia desde la misma lista, sin abrir la ficha.
- Filtros de un clic sobre la tabla: todas, visibles, ocultas y, en piezas, cada estado.
- Acabados con su muestra de color o textura.

### Ficha (formulario)
- En la columna lateral, la tarjeta "Lista para publicar" con lo que falta, que se marca sola mientras se llena.
- "Ver en el sitio" en la misma columna. Los cambios se ven en el sitio al guardar.
- Pestañas con nombres simples, como ya están (Pieza, Fotos y acabados, Medidas y materiales, Precio y estado, Archivos).

### Menú (cambió en diciembre de 2026, ver abajo)
- Grupos por marca: **Kormós**, **Arpad y Aracena** (comparten proyectos), **Biblioteca** y **Ajustes**.
- El inicio del panel funciona como mapa: cada marca con sus accesos.

### Mensajes
- Confirmaciones en español claro: "Guardado. Si es del sitio, el cambio ya se ve."

## Fuera de esta fase
- **Vista previa en vivo dentro del panel.** Exige guardar borradores. Hoy "Ver en el sitio" muestra el cambio al guardar. Se puede añadir después si el cliente lo pide.
- **Prueba con el cliente.** Es una sesión con una persona real (la Fase 8 la deja lista). Ver la sección "Prueba con el cliente" en `GUIA-DEL-PANEL.md`.

---

# Rediseño del panel (diciembre de 2026)

El panel creció de un sitio a un sitio más las finanzas de tres empresas, sobre el menú y el inicio de la primera etapa. Lo pidió el equipo: que lo primero no salga todo desplegado, que se entre por empresa, que el menú separe **Página web** y **Finanzas**, y que la primera pantalla resuma las tres juntas.

## Auditoría: qué se encontró

| Dónde | Problema | Qué se hizo |
| --- | --- | --- |
| Menú | En pantallas de hasta 1440 px, casi todas las portátiles, estaba escondido tras un botón pequeño | A la vista desde 1200 px; por debajo, se abre encima |
| Menú | Unas 30 opciones del sitio y de finanzas mezcladas y desplegadas | Empresa, luego parte, luego función; los grupos se abren de uno en uno |
| Inicio | Accesos, cifras, faltantes y cambios al mismo nivel, y finanzas en un enlace pequeño | Resumen del grupo, tres puertas y lo que pide atención |
| Todo el panel | No se sabía en qué empresa se estaba, y se perdía al cambiar de pantalla | El menú toma el color de la empresa, y listas, filtros y formularios la conservan |
| Resumen de finanzas | Nueve recuadros, la mayoría vacíos, y avisos repartidos | Balance, mes, **Por atender** en una sola lista y los detalles plegados |
| Listas y fichas | «Buscar por Nombre O Código», «<Sin Categoría>», «[Sin nombre]», textos de apoyo en gris claro | Textos en español corriente y más contraste |

## Decisiones

1. **Una sola lista de funciones** (`web/src/payload/admin/nav/menu.ts`): de ahí salen el menú y la página de cada marca. Una función nueva se agrega ahí.
2. **La dirección manda.** La empresa se lee de la dirección de cada pantalla; si no la dice (una ficha, las fotos), vale la última escogida.
3. **El color es la señal de lugar.** Cada empresa usa su color de marca en el menú y en su puerta; sin empresa, la tinta del grupo.
4. **Las fotos del inicio son obra propia** de cada marca, y la luz de la cabecera sale de los tres colores.
5. **El movimiento es corto y solo al entrar.** Se apaga si el equipo pide menos movimiento.
6. **Cada rol ve lo suyo.** El menú y el inicio no muestran funciones ni cifras a quien no puede usarlas; el permiso lo sigue comprobando el servidor.
