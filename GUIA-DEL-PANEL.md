# Guía del panel del sitio

Para quien administra el sitio de Aracena Studio, Arpad Studio y Kormós. No hace falta saber de computadoras: si sabes llenar un formulario, sabes usar el panel.

## Entrar

1. Abre la dirección del sitio y añade `/admin` al final (por ejemplo, `tusitio.com/admin`).
2. Escribe tu correo y tu contraseña y pulsa **Iniciar sesión**.
3. ¿Olvidaste la contraseña? Pulsa **¿Olvidaste tu contraseña?** y te llega un correo para cambiarla. Esto funciona cuando el sitio ya tiene correo configurado; mientras tanto, pídela a quien te dio el acceso.

### Verificación en dos pasos

Además de la contraseña, pide un código que solo aparece en tu celular. Así, aunque alguien descubra tu contraseña, no puede entrar.

1. Pulsa tu usuario (abajo en el menú, donde dice **Tu cuenta**) y busca **Verificación en dos pasos → Activar**. Te pide tu contraseña.
2. Instala en el celular Google Authenticator o Microsoft Authenticator y escanea el código QR.
3. Escribe el número de 6 dígitos que aparece y pulsa **Activar**.
4. **Guarda los 10 códigos de recuperación** fuera del celular. Cada uno sirve una vez y no se vuelven a mostrar.

Dirección y Administración la necesitan para ver las finanzas. Si pierdes el celular, entra con un código de recuperación. Si tampoco los tienes, otra persona de Dirección puede quitarla en **Ajustes → Usuarios**, y la activas de nuevo.

### Aprobar la entrada desde el celular

Con los dos pasos activos, puedes recibir un aviso en el celular en lugar de escribir el código. Se activa una vez, desde el propio celular:

1. **En Android:** abre `/admin` con Chrome y entra. **En iPhone:** ábrelo con Safari, toca **Compartir → Agregar a inicio**, y entra desde el icono que aparece.
2. Pulsa tu usuario, busca **Aviso en el celular** y toca **Activar en este celular**. Te pide tu contraseña, el código de tu aplicación (si acabas de usar uno, espera al siguiente) y permiso para mostrar avisos.
3. Te llega un aviso de prueba. Ya está.

Desde entonces, al entrar en la computadora aparece un número grande y al celular le llega **¿Estás entrando al panel?**. Tócalo, escribe el número y pulsa **Sí, soy yo**. La computadora entra sola.

- **Si llega un aviso y no eres tú, pulsa «No fui yo»** y cambia tu contraseña: quien lo intentó la sabe.
- El aviso dura 3 minutos. Si no llega, pulsa **Prefiero escribir el código**: la aplicación y los códigos de recuperación siguen sirviendo.
- Si cambias de celular, quita el viejo en esa misma parte.

## Quién puede hacer qué

Solo Dirección, con su verificación en dos pasos activa, crea usuarios y cambia roles, en **Ajustes → Usuarios**.

| Rol | Sitio web | Finanzas |
|---|---|---|
| **Dirección** | Todo, y los usuarios del panel | Todo |
| **Administración** | Nada | Cotiza, factura y registra ingresos y gastos |
| **Personal autorizado** | Nada | Registra gastos y ve solo los suyos |
| **Editor del sitio** | Todo el contenido | Nada |

Un usuario nuevo nace como **Personal autorizado**, que es el que menos puede, si no se escoge otro.

- **Contraseñas:** al menos 12 caracteres. Tres o cuatro palabras sin relación entre sí funcionan mejor que una corta con símbolos.
- **Tu contraseña actual:** se pide al crear un usuario y al cambiar un correo, una contraseña o un rol. Así nadie se queda con una cuenta por encontrar el panel abierto.
- **Aviso por correo:** cada cambio de contraseña, de correo o de la verificación le llega a la persona. Si no lo reconoce, tiene que avisar.
- **Demasiados intentos:** tras varias contraseñas equivocadas, hay que esperar 15 minutos. Solo frena a esa conexión, no a los demás.

En **Ajustes → Historial de cambios**, Dirección ve quién entró y qué usuario o permiso cambió. Nadie la puede editar ni borrar.

## Finanzas

Están en el menú de la izquierda: escoge la empresa y pulsa **Finanzas**. El registro empieza el **1 de enero de 2027**, desde cero; antes de esa fecha solo se preparan las listas.

**Antes de empezar**, en **Finanzas**: agrega las **cuentas** desde donde entra y sale el dinero (también la caja chica, cuando la haya). Los clientes, los proveedores y los proyectos se crean sin salir de lo que estás llenando: escribe el nombre nuevo, o en **Proyecto** escoge **+ Crear un proyecto nuevo**.

### Registrar un gasto

1. Pulsa **Registrar gasto** y toma la foto del recibo. Si no lo tienes, sigue: queda en la lista "Gastos sin recibo" para agregarlo después.
2. Escribe el monto y para qué fue, y escoge la empresa, la categoría y la cuenta. El panel recuerda la última empresa y cuenta que usaste.
3. **Guardar y aprobar**, o **Guardar por aprobar** si prefieres que otra persona lo revise.

- **Un gasto para varias empresas o proyectos:** pulsa **Repartir** y pon los montos, los porcentajes o **Partes iguales**. Se cuenta una sola vez.
- **Una empresa pagó algo de otra:** marca **Lo pagó otra empresa**. El gasto va a la empresa correcta y el **Resumen** muestra cuánto le debe a la otra. Cuando se lo devuelva, usa **Otro movimiento → Pago entre empresas**.
- **El dinero de los propietarios** se registra como aporte o retiro. No cuenta como ingreso ni como gasto.

### Enviar una cotización

1. En **Finanzas → Ventas y cobros → Cotizaciones**, pulsa **Nueva cotización** y escoge la empresa y el cliente. Si el cliente es nuevo, escribe su nombre y, si los tienes, su teléfono, correo y dirección: su ficha se crea al guardar.
2. En **Producto o servicio**, escoge de la lista lo que ofrece esa empresa en su página. Trae el nombre, una descripción breve, el precio y su moneda, y todo se puede cambiar. Lo que no está en la lista se escribe a mano.
3. Si hay **descuento**, escribe el porcentaje: se resta de todo y se ve en el total y en el PDF. También puede ser un monto.
4. Pulsa **Guardar y revisar**. Es un borrador: puedes ver cómo queda, editarlo o borrarlo. Si ya la revisaste, **Guardar y emitir** ahorra ese paso.
5. Pulsa **Emitir**. Recibe su número (COT-KOR-0001) y su PDF, para enviarlo por correo, compartirlo o imprimirlo.
6. Cuando el cliente responda, márcala como **aprobada** o **rechazada**. Al aprobarla, el panel ofrece crear su proyecto con el precio acordado. Si pide cambios, pulsa **Cambiar**: sale otra versión y la anterior queda en el historial.
7. Ya aprobada, pulsa **Facturar completa** o **Facturar una parte**. Los datos pasan solos a la factura, y el panel no deja facturar más de lo aprobado.

- **Lo que no tiene precio en el sitio** se escribe una vez: la próxima vez la lista propone el último que se cotizó.
- **Pesos o dólares:** la primera línea pone la moneda. Si mezclas precios en las dos, el panel pide la tasa del día y los convierte.
- **La vigencia** es de 7 días hábiles, si no escoges otra. **El concepto**, si lo dejas vacío, es lo que se ofrece.
- **La entrega y las condiciones de la última cotización** se pueden repetir con un toque.

El PDF usa la plantilla de cotización de cada empresa. El teléfono, el correo, el Instagram y la dirección salen de **Finanzas → Configurar → Datos de las empresas**. En la nota, la vigencia, el anticipo y la entrega se escriben solos.

Una cotización no cuenta como ingreso ni sale en los reportes de dinero.

### Cobrarle a un cliente

**Antes de la primera factura**, en **Finanzas → Configurar → Datos de las empresas**, completa los datos de cada empresa: teléfono, dirección, **Anticipo (%)** y **Cómo pagar**. Salen en sus documentos. Si un proyecto acordó otro anticipo, escríbelo en ese proyecto.

1. Abre **Por cobrar** y pulsa **Nueva factura interna**. Se llena igual que una cotización: la empresa, el cliente, el proyecto y lo que se cobra.
2. **Guardar y revisar** la deja en borrador. Pulsa **Ver cómo queda** para leer el PDF antes de darlo por bueno.
3. **Emitir** le da su número (por ejemplo, FAC-KOR-0001) y guarda el PDF. Desde ahí puedes abrirlo, imprimirlo, descargarlo, compartirlo desde el celular o enviarlo por correo.
4. Cuando el cliente pague, abre la factura y pulsa **Registrar cobro**. El panel propone el anticipo o lo que falta; cambia el monto si pagó otra cantidad.
5. Guardado el cobro, pulsa **Hacer el recibo del cliente** para darle su comprobante de pago, también en PDF.

- **El PDF dice «Nota de cobro»**, y al pie: "Documento interno. No válido como comprobante fiscal". No sustituye a un comprobante de la DGII.
- **Una factura emitida no cambia.** **Corregir** anula la anterior y emite otra con número nuevo; lo ya cobrado pasa a la nueva. **Anular** solo se puede si no tiene cobros.
- **Un anticipo que ya estaba registrado** se une con **Aplicar un ingreso ya registrado**. Así no se cuenta dos veces.
- **Por cobrar** muestra lo pendiente y lo vencido, por empresa. Los pesos y los dólares van por separado.

### Anotar algo que se pagará después

1. Abre **Por pagar** y pulsa **Nueva cuenta por pagar**. Escribe a quién se le debe, por qué y cuánto; escoge la empresa, el proyecto y la categoría. Si tienes la factura del proveedor, agrégala.
2. Cuando pagues, completo o en partes, abre la cuenta y pulsa **Registrar pago**. El panel propone lo que falta y no deja pagar de más.

- **En la caja y en los reportes** cuenta al pagarse. **En el costo del proyecto** cuenta desde que se anota, y al pagarla no se suma otra vez.
- **Si alguien pagó algo de su bolsillo,** anótalo a su nombre: es dinero que se le debe a esa persona.
- **Cambiar** pide el motivo, y el historial guarda qué decía antes. Con pagos hechos ya no cambian la empresa, el proveedor ni el proyecto. Para **anularla**, anula primero sus pagos.
- **La ficha del proveedor** tiene **Ver compras y pagos**, con todo lo comprado y lo que se le debe.

### Saber si un proyecto deja ganancia

Abre **Proyectos**: muestra lo cobrado, el costo y el resultado de cada uno. Al entrar a uno ves en qué se ha gastado, qué falta por cobrar y qué se debe.

El **precio acordado** se pone solo con las cotizaciones aprobadas en pesos; si escribes otro en su ficha, vale el tuyo. El **presupuesto de gastos** se escribe en su ficha, en pesos. Con eso el panel calcula la ganancia esperada y te avisa.

**Por atender**, en el Resumen, aparece solo cuando hay algo que atender: cuentas o facturas vencidas, pagos que vencen en 7 días o menos y proyectos que ya usaron el 90 % de su presupuesto, se pasaron o cuestan más que su precio.

### Si hay un error

Nada se borra. Abre el movimiento y pulsa **Corregir** (se anula el anterior y se guarda el nuevo en su lugar) o **Anular**. Los dos piden el motivo y guardan quién lo hizo y cuándo.

### Qué muestra el Resumen

- **Balance:** lo que ha entrado menos lo que ha salido según lo registrado aquí. No es el saldo del banco.
- **Resultado del mes:** lo cobrado menos lo gastado, sin aportes ni retiros.
- **Por atender, por cobrar y por pagar**, y los movimientos del mes.
- Al final, plegados: en qué se gastó y lo que una empresa le debe a otra.

Los gastos por aprobar ya cuentan en el balance, porque el dinero ya salió.

### Ver y descargar reportes

En **Finanzas → Reportes**. Escoge la empresa (o todas) y el periodo: día, semana, mes, año u otras fechas. La semana va de lunes a domingo.

- Muestra ingresos, gastos, resultado y margen, el gráfico, las categorías, los proyectos, las cuentas, lo pendiente de cobro y de pago, y lo que se deben las empresas.
- **Abrir en PDF** sirve para leer, imprimir o enviar. **Descargar en Excel** trae además cada movimiento en su fila, para filtrar y sumar.
- Pasa el cursor o toca una columna del gráfico para ver sus montos.
- Un reporte cambia si después se corrige o anula algo de ese periodo. Para que no cambie más, cierra el mes.

### Conciliar con el banco

En **Finanzas → Banco y cierre → Conciliar**. Escoge la cuenta y el mes, abre el estado de cuenta y marca cada movimiento que encuentres en él. No cambia ningún monto.

- Lo que quede sin marcar no apareció en el banco: revisa la fecha, la cuenta y el monto.
- Si algo está en el banco y no en el panel, regístralo. Los movimientos personales no se registran.
- Una transferencia entre dos cuentas se marca en cada una.

### Cerrar un mes

En **Finanzas → Banco y cierre → Cierre de mes**. Cada empresa cierra los suyos, en orden y cuando el mes terminó. Lo hace un propietario.

1. Revisa los avisos: los gastos por aprobar hay que resolverlos; los recibos que faltan y lo que no se ha conciliado no impiden cerrar.
2. Pulsa **Cerrar**. El reporte queda guardado en PDF y en ese mes ya no entra nada.

Si después hay que corregir o anular algo de un mes cerrado, se hace igual, y la diferencia cuenta con la fecha de hoy. Si de verdad hay que cambiar el mes, un propietario puede **reabrirlo** con un motivo; el PDF anterior se conserva.

### Entregar los archivos al contador

En **Cierre de mes** (o en **Reportes**, con una empresa y un mes escogidos), pulsa **Para el contador**. Descarga un ZIP con un Excel de compras y gastos, cobros y aportes o retiros; el reporte; las facturas internas, y cada recibo con el número de su movimiento en el nombre. No calcula impuestos ni llena formularios de la DGII.

### Encontrar un movimiento o una factura

En el **Resumen**, pulsa **Buscar** (debajo de los movimientos) y escribe un cliente, un proveedor, un concepto, un número de recibo o el monto exacto.

## El inicio

Es lo primero que ves al entrar:

- **Arriba, las tres empresas juntas:** el balance, el resultado del mes, los ingresos, los gastos, lo que está por cobrar y lo que está por pagar. Debajo de cada cifra está la del mes anterior. Púlsala para ver el detalle. Solo lo ve quien maneja las finanzas; quien edita el sitio ve lo que hay publicado.
- **Una puerta por empresa,** con dos caminos: **Página web** (lo que se ve en el sitio) y **Finanzas** (su dinero).
- **Necesita tu atención:** aparece solo si hay algo que hacer, como un gasto por aprobar, una cuenta vencida o un respaldo atrasado.

Para volver aquí desde cualquier pantalla, pulsa **Inicio**: está arriba a la izquierda y también es lo primero del menú.

## El menú de la izquierda

En una computadora está siempre a la vista. En el teléfono o la tableta se abre con el botón de las tres rayas, arriba a la izquierda.

1. **Escoge la empresa** en los tres monogramas. El menú toma su color: así siempre sabes en cuál estás.
2. **Escoge la parte:** Página web o Finanzas.
3. **Escoge la función.** Las que se parecen están agrupadas (por ejemplo, **Ventas y cobros**): pulsa el grupo para abrirlo.

La empresa se conserva al pasar de una pantalla a otra, y los formularios nuevos se abren con ella ya escogida. Revísala antes de guardar. **Finanzas de las tres** suma todas las empresas.

En **Página web** hay una pantalla con todas las funciones de la marca y, en Kormós, **Qué falta en las piezas**. Los usuarios, el historial y los respaldos están abajo, en **Ajustes**.

## Agregar una pieza de Kormós

1. En el inicio entra a Kormós, **Página web**, y pulsa **Agregar pieza**.
2. Llena las pestañas de arriba, de izquierda a derecha:
   - **Pieza:** nombre, código (por ejemplo, KR-MN-05), categoría, una frase de resumen y la descripción.
   - **Fotos y acabados:** sube las fotos arrastrándolas al recuadro. La primera es la principal. Si la pieza se ofrece en varias maderas o telas, agrégalas en "Acabados disponibles" y, si tienes, sube las fotos de cada acabado.
   - **Medidas y materiales:** alto, ancho y fondo en centímetros, y los materiales.
   - **Precio y estado:** el precio, la moneda (RD$ o US$) y si se muestra o no. Si no lo muestras, el sitio dice "Precio a consultar". El estado puede ser Disponible, Bajo pedido, Próximamente o Agotado. Nunca se muestran cantidades.
   - **Archivos:** el modelo de SketchUp, el plano de AutoCAD y la ficha en PDF, si los tienes. Pulsa **Subir archivo**, escoge el archivo en tu computadora o celular y espera a que diga "Archivo listo". Si ya lo subiste antes, pulsa **Escoger uno ya subido**. Un archivo grande puede tardar unos minutos. El máximo es 75 MB por archivo.
3. Mira la tarjeta **Antes de publicar**, a la derecha: se va marcando sola. Cuando todo lo obligatorio está listo, se pone verde y dice "Lista para publicar".
4. Pulsa **Guardar**. La pieza aparece en el sitio en la siguiente visita.
5. Pulsa **Ver en el sitio** (en la tarjeta) para revisarla.

## Ocultar o mostrar algo sin borrarlo

- **Desde la lista:** usa el interruptor de la columna "Visible en el sitio". En verde, se ve en el sitio; en gris, está oculta.
- **Desde la ficha:** desmarca "Visible en el sitio" en la columna derecha y guarda.

Ocultar no borra nada: puedes volver a mostrarla cuando quieras.

## Cambiar el orden

En las listas, mantén pulsados los seis puntitos de la izquierda y arrastra la fila. En el celular funciona igual: deja el dedo un momento sobre los puntitos y luego mueve la tarjeta. El sitio muestra las piezas, los proyectos y los servicios en ese orden.

## Encontrar algo rápido

- **Botones sobre la tabla:** Todas, Visibles, Ocultas y, en las piezas, cada estado (Disponibles, Bajo pedido, Próximamente, Agotadas). En los proyectos hay un botón para cada estudio.
- **Buscador:** escribe el nombre o el código.

## Proyectos, servicios, equipo y testimonios

Están en la **Página web** de cada marca:

- **Proyectos:** se abre con la marca en la que estás; ponle título, foto de portada y galería. Si tienes fotos del antes y el después, agrégalas: el visitante desliza para compararlas.
- **Servicios:** el resumen sale en el inicio de Arpad y el detalle en la página de servicios.
- **Equipo:** nombre, cargo y foto. Publica nombres y fotos solo con permiso de la persona.
- **Testimonios:** solo testimonios reales y con permiso del cliente. Si no hay ninguno, la sección no aparece.
- **Proceso de trabajo (Arpad)** y **Preguntas frecuentes (Aracena):** listas que se ordenan arrastrando.

## Paquetes y precios de Aracena

- **Paquetes de render:** nombre, tamaño del proyecto (por ejemplo, "Proyectos de 0 a 50 m²"), qué incluye y el precio **desde** y **hasta**. Marca **Mostrar el precio en el sitio** para que se vea; si lo desmarcas, en su lugar sale el tamaño del proyecto. **Recomendado**, en la columna derecha, pone esa etiqueta en el paquete.
- **Precios por área (Aracena):** las listas de exteriores e interiores (fachada, sala, cocina…) con su precio desde y hasta, y la nota que sale debajo. Si vacías las dos listas, la sección desaparece del sitio.

## Promoción de lanzamiento

En la **Página web** de Kormós → **Promoción** se activa o se apaga la promoción, y se cambian el descuento, los cupos y las condiciones.

- Mientras está activa y quedan cupos, la portada de Kormós muestra el aviso con los cupos que quedan, y el pie de las páginas de Kormós invita a suscribirse.
- Las primeras personas que **confirman** su suscripción reciben por correo un cupón con su número (por ejemplo, "Cupón 3 de 10") y un código de verificación.
- Para usarlo, el cliente envía la captura del cupón por WhatsApp junto con su pedido. Compruébalo en **Página web → Para las tres marcas → Suscriptores**: busca su correo y mira que el número y el código coincidan con la captura.
- Al entregarse el último cupón, el aviso desaparece solo del sitio.

## Datos de cada marca

En **Página web → Para las tres marcas → Datos y portada** están la frase, la presentación, el Instagram y el correo de cada marca.

## Cambiar las fotos de la portada

Las fotos que pasan en la portada del sitio, y arriba en el inicio de cada marca, se cambian en **Página web → Para las tres marcas → Datos y portada**, en la pestaña de cada marca, campo **Fotos de portada**:

1. Pulsa **Elegir de los existentes** para usar fotos que ya están en la biblioteca, o **Agregar** para subir una nueva.
2. Usa de 2 a 6 fotos horizontales y grandes (mínimo 2400 px de ancho). Arrástralas para cambiar el orden.
3. Pulsa **Guardar**. La portada cambia en la siguiente visita.

La animación (zoom lento y paso de una foto a otra) se aplica sola a cualquier foto. Para que no se corte lo importante, sobre todo en el celular, abre la foto en **Página web → Para las tres marcas → Fotos** y pulsa sobre la imagen en el punto que debe verse siempre (el punto de enfoque); guarda la foto. Si dejas el campo vacío, se usan las fotos de partida. El WhatsApp es el mismo para las tres (849-472-2473).

## Legal y medición

En **Página web → Para las tres marcas → Legal y medición** están los datos que usan las páginas legales (privacidad, términos, cookies y créditos de las imágenes) y Google Analytics:

- **Responsable, dirección y correo:** aparecen en las páginas legales y al pie de los correos con novedades. Si los dejas vacíos, dice «Grupo Arpad» y el WhatsApp.
- **ID de medición (GA4):** empieza por `G-`. Sin él, el sitio no mide nada ni pregunta por las cookies. Con él, cada visitante ve un aviso con **Rechazar** y **Aceptar**, y Google solo recibe datos de quien acepta. Se puede cambiar de opinión en **Preferencias de cookies**, al pie.

Los textos legales los redactó quien hizo el sitio a partir de lo que el sitio hace de verdad. **Un abogado debe revisarlos** antes de darlos por definitivos.

## Suscriptores y avisos por correo

- En el pie de cada página del sitio, la gente deja su correo para recibir novedades. Esos correos aparecen en **Página web → Para las tres marcas → Suscriptores**.
- **Doble confirmación:** al suscribirse, la persona recibe un correo con el botón "Confirmar mi suscripción". Mientras no lo pulse aparece **Por confirmar** y no recibe avisos. Así nadie recibe correos porque otra persona escribió su dirección.
- **Descargar la lista (Excel):** botón encima de la tabla.
- **Avisar de una pieza o un proyecto nuevo:** en la ficha, columna derecha, pulsa **Avisar ahora**. Se manda un correo con la foto y el enlace a cada suscriptor activo. Se envía una sola vez por ficha, y la ficha tiene que estar visible y guardada.
- La lista guarda cuándo aceptó cada persona la política de privacidad y qué versión: es la prueba de que dio permiso.
- Los avisos llevan «(publicidad)» en el asunto y los datos del responsable al pie.
- Cada correo trae un enlace para darse de baja, y Gmail muestra además su propio botón. Quien se da de baja queda marcado "De baja" y no recibe más avisos.
- Los avisos funcionan cuando el sitio ya está publicado y tiene correo propio (ver `GUIA-DE-PUBLICACION.md`). Antes de eso, el botón avisa que falta configurarlo.

## Fotos

- Usa fotos grandes y nítidas (mínimo 2400 px de ancho para las de portada). Puedes subirlas tal como salen de la cámara o del render: el panel las reduce solo a 2560 px, sin que se note en el sitio, para que ocupen menos espacio.
- Para piezas recortadas (sin fondo), usa PNG o WebP con fondo transparente: el panel lo detecta solo.
- Cada foto pide una **descripción**: una frase de lo que se ve. La leen Google y las personas que usan lectores de pantalla.
- Si la foto no es de ustedes, escribe su **autor o dueño**: sale en la página **Créditos de las imágenes**. No subas fotos de otros sin su permiso; nombrar al autor no lo sustituye.

## Espacio para fotos y archivos

Las fotos y los archivos de descarga tienen un espacio limitado (1 GB). Hoy sobra, y mientras sobre no verás ningún aviso.

- Al pasar del 70 %, aparece un aviso amarillo en el inicio del panel y en las listas de fotos y archivos. Es el momento de borrar lo que ya no se use: el enlace **Ver las fotos más pesadas** las ordena de mayor a menor.
- Al llegar al 90 %, el aviso se pone rojo y el panel deja de aceptar fotos y archivos nuevos. Así el sitio nunca se queda sin espacio. Borra lo que no se use o pide a quien desarrolló el sitio que amplíe el espacio.

## Si algo sale mal

- **No puedo guardar:** baja por la ficha y busca el campo marcado en rojo; le falta algo obligatorio.
- **No veo el cambio en el sitio:** recarga la página del sitio. Si la ficha está oculta, no aparece.
- **Cambié algo por error en una pieza o un proyecto:** abre la ficha y pulsa **Versiones** (arriba). Ahí están los últimos 20 guardados; abre el que quieras y pulsa **Restaurar esta versión**.
- **No me deja borrar una categoría o un acabado:** alguna pieza lo usa todavía. El mensaje dice cuáles; cámbialas primero.
- **No me deja borrar una foto:** todavía se ve en el sitio (en una pieza, un proyecto, un servicio o la portada). El mensaje dice dónde; quítala de ahí primero.
- **No me deja borrar un usuario o cambiar su rol:** nadie puede borrar su propio usuario, y siempre tiene que quedar una persona de Dirección.
- **No veo una sección:** tu rol no la incluye. Pide a Dirección que lo revise.
- **Dice "Demasiados códigos incorrectos":** espera 15 minutos. Revisa también que la hora del celular esté en automático.
- **El inicio dice que falta el respaldo o que lleva retraso:** avisa a quien administra el sitio.
- **Borré algo sin querer:** avisa a quien desarrolló el sitio lo antes posible. Hay copias de seguridad, pero cuanto antes, mejor.

---

## Prueba con el cliente (para quien desarrolla el sitio)

Una sesión de unos 30 minutos con la persona que va a administrar el sitio, en su propia computadora. **Tú no la ayudas:** solo observas y anotas dónde duda o se equivoca.

Tareas, en este orden:
1. Entrar al panel.
2. Agregar una pieza nueva con foto, medidas y precio a consultar, y verla en el sitio.
3. Marcar una pieza como Agotada.
4. Ocultar una pieza y volver a mostrarla.
5. Cambiar el orden de dos proyectos.
6. Cambiar la frase de Kormós en "Datos de las marcas".

Anota por cada tarea si la terminó sola, cuánto tardó, dónde dudó y qué dijo en voz alta. Corrige lo que se repita y envía esta guía al cliente.
