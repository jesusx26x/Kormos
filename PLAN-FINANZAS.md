# Módulo de finanzas · Análisis y plan de trabajo

Kormos Furniture Design · Arpad Studio · Aracena Studio
Fecha: 29 de diciembre de 2026 · Estado: **fases 0 a 6 construidas y probadas; falta conectar el almacén privado y el respaldo externo** (paso 12 de `GUIA-DE-PUBLICACION.md`)
Fuente: especificación funcional enviada por el equipo de Kormos.

**Decidido:** se construye dentro de este proyecto y se usa desde `grupoarpad.com/admin`, con lo que ya existe: Next.js, Payload, Neon (base de datos), Vercel Blob (archivos) y Resend (correo).

---

## 1. Conclusión

Es viable hacerlo dentro del panel actual. Pero ese panel se hizo para editar un sitio público, y las finanzas piden lo contrario: datos privados, permisos por persona, nada que se borre y respaldo diario. **Hay que preparar esa base antes de registrar el primer peso.**

Tres cosas deciden el arranque:

1. **La situación fiscal de cada empresa.** Sin saber si hay uno o tres RNC y qué comprobantes usan, no se puede diseñar la facturación.
2. **Pasar de los planes gratuitos a los de pago.** El riesgo que se aceptó para el sitio no conviene aceptarlo para la contabilidad.
3. **Las reglas del dinero** (anticipos, retenciones, ITBIS, aportes de socios). La especificación no las define y cambian todos los totales.

> **Urgente, no depende del sistema:** las secuencias de NCF y e-NCF autorizadas en 2025 que no se hayan usado **pierden validez el 1 de enero de 2027** (Aviso DGII 20-26 [1]). Si alguna empresa factura con ellas, su contador debe pedir nuevas ya.

---

## 2. Hallazgos críticos

### 2.1 Hay que resolverlos antes de cargar datos reales

| # | Hallazgo | Qué pasaría | Solución propuesta |
|---|---|---|---|
| C1 | **Cualquier usuario del panel puede hacerlo todo.** No hay roles: `signedIn` da permiso total, incluso para crear usuarios (`web/src/payload/access.ts`, `Users.ts`). | Quien solo debe registrar gastos vería todas las finanzas, podría editar el sitio y crear cuentas. | Roles en **todo** el panel, no solo en finanzas. Solo Dirección maneja usuarios y roles. Los usuarios actuales reciben su rol en la misma publicación, para que nadie se quede fuera. |
| C2 | **Los archivos del panel son públicos.** El almacén se creó como público, y el conector de Payload instalado solo admite acceso público. | Cualquiera con el enlace abriría una factura o un recibo. | Un segundo almacén **privado** (Vercel los ofrece desde junio de 2026 [2]) y una conexión propia: el archivo solo se entrega si la persona tiene permiso. Un almacén no se puede cambiar de público a privado. |
| C3 | **No hay respaldo automático.** Hoy es un comando manual que se corre una vez al mes y no incluiría las finanzas. Neon gratis solo permite volver atrás **6 horas** [3]. | Un error descubierto al día siguiente no tendría vuelta atrás. | Respaldo diario de datos y archivos, cifrado y **fuera de Vercel y Neon**, con aviso si falla y una prueba de recuperación antes de empezar. |
| C4 | **El plan gratuito de Vercel es para uso no comercial** [4]. Se aceptó para el sitio porque una pausa era tolerable. | Una pausa dejaría a las tres empresas sin facturar ni consultar sus cuentas. | Vercel Pro y un plan de pago de Neon **antes de usarlo con datos reales**. |
| C5 | **Espacio:** el plan gratuito trae 1 GB para todo, y al 90 % el panel deja de aceptar archivos. | 10 recibos diarios de unos 300 KB suman cerca de **1.1 GB al año**. Los recibos bloquearían las fotos del sitio, y al revés. | Reducir la foto en el celular antes de subirla, medir cada almacén por separado y pasar a Pro (5 GB). |
| C6 | **No hay dónde probar.** Las vistas previas están apagadas porque usarían la base real, no hay pruebas automáticas, y cada publicación modifica la base sola. | Un cambio con error tocaría directamente las cuentas reales. | Un entorno de pruebas con su propia base, pruebas automáticas de los cálculos y un respaldo antes de cada cambio de estructura. |
| C7 | **La base local no se comporta como la publicada.** En local se usa SQLite, que en esta configuración no agrupa operaciones ("todo o nada"). | Fallos invisibles en local: un cobro guardado sin su movimiento de caja, o dos facturas con el mismo número. | Desarrollar y probar las finanzas con PostgreSQL, igual que en producción. |

### 2.2 Se resuelven con el diseño

| # | Hallazgo | Solución propuesta |
|---|---|---|
| D1 | Ya existe "Proyectos", pero es el **portafolio público** del sitio. "Datos de las marcas" también se puede leer desde fuera. | Proyectos financieros y empresas aparte. RNC y cuentas bancarias **nunca** en "Datos de las marcas". |
| D2 | **Fechas:** el servidor trabaja en hora UTC. Un gasto de las 8:30 p. m. contaría para el día siguiente. | Todos los cortes de día, semana y mes en hora dominicana. |
| D3 | **Centavos:** los decimales comunes acumulan errores de redondeo. | Guardar los montos en centavos enteros, con una sola regla de redondeo. |
| D4 | **Borrar y editar:** Payload lo permite, y su historial no dice **quién** hizo el cambio ni es permanente (guarda los últimos 20). | Bloquear el borrado, corregir con anulación o ajuste, y una bitácora propia de solo lectura: quién, cuándo, antes y después. |
| D5 | Las reglas puestas solo en pantalla se pueden saltar por la API de Payload. | Validar permisos y cálculos en el servidor. |
| D6 | **Acceso:** Payload bloquea tras 5 intentos fallidos, pero no trae verificación en dos pasos. | Dos pasos para Dirección y Administración. |
| D7 | **Fotos de iPhone (HEIC):** el panel no las acepta hoy. | Convertirlas a JPG en el celular, con prueba en iPhone y Android reales. |
| D8 | El panel dice "Guardado. El sitio ya muestra el cambio" en todas partes. Alarmaría al guardar un gasto. | Mensajes propios para finanzas. |
| D9 | El archivo `.env.nube`, con la llave de la base real, vive en una carpeta que sincroniza OneDrive. | Sacarlo de ahí y cambiar las llaves antes de guardar finanzas. |
| D10 | El sitio y las finanzas comparten base: una caída afecta a ambos. | Es la consecuencia de usar una sola plataforma. Se reduce con C3, C4 y C6. |

---

## 3. Lo que la especificación no define o contradice

Cada punto cambia los números. La propuesta es la que se usará si el equipo está de acuerdo.

| # | Situación | Propuesta |
|---|---|---|
| R1 | **Un cobro de factura también es un ingreso.** Registrarlo en ambos módulos lo duplica. | Se registra una vez, desde la factura. El sistema crea el ingreso solo. |
| R2 | **Anticipos:** el cliente paga el 50 % antes de que haya factura. | El anticipo entra a caja, queda a favor del cliente y se aplica a la factura. El contador define qué comprobante lleva. |
| R3 | **Retenciones:** el cliente retiene impuestos y paga menos. La factura quedaría "parcial" para siempre. | El cobro registra lo recibido **y** lo retenido; la suma salda la factura. |
| R4 | **El ITBIS cobrado no es ganancia.** De RD$118,000 cobrados, RD$18,000 son impuesto. | Mostrarlo separado para que no infle el resultado. |
| R5 | **"Resultado" puede ser dos cosas:** lo que entró menos lo que salió, o lo facturado menos lo gastado. | El panel muestra **caja** (dinero real). Lo pendiente de cobrar y pagar va al lado, sin mezclarse. |
| R6 | **Una cuenta por pagar se puede contar dos veces:** al registrarla y al pagarla. | Afecta la caja solo al pagarse. En el proyecto cuenta como costo desde que se registra. |
| R7 | **Aportes y retiros de los socios** (lo pide el mensaje, sin decir cómo). | Categoría propia: mueve la caja, pero no es ingreso, gasto ni ganancia. |
| R8 | **Dinero entre empresas:** Kormos paga algo de Arpad. | Préstamo entre empresas: una debe y la otra tiene por cobrar. En el consolidado se cancela. |
| R9 | **Un recibo para varios proyectos o empresas.** | Un gasto se puede repartir entre varios proyectos. Entre empresas, se usa R8. |
| R10 | **Aprobación de gastos:** ¿un gasto sin aprobar resta de la caja? | Sí, porque el dinero ya salió. Queda "por revisar"; si se rechaza, se corrige con un ajuste. |
| R11 | **Un empleado paga de su bolsillo.** | Queda como cuenta por pagar a esa persona. |
| R12 | **Estados de factura:** "Emitida" y "Pendiente de pago" son lo mismo, y "Vencida" depende de la fecha. | Se guardan solo Borrador, Emitida y Anulada. Pendiente, Parcial, Pagada y Vencida se calculan. |
| R13 | **Dos numeraciones:** la interna (FAC-0001) y el NCF, que no debe repetirse. | Ambos números se asignan **al emitir**, nunca al borrador. Se avisa cuando la secuencia esté por agotarse o vencer. |
| R14 | **Corregir una factura emitida.** La especificación no menciona notas de crédito. | Incluirlas: corrigen sin tocar el documento original. |
| R15 | **Una cotización, ¿una sola factura?** Muchas obras se cobran en partes. | Permitir varias facturas por cotización, sin pasar del total aprobado. |
| R16 | **Dólares:** se factura en USD y se cobra en RD$ con otra tasa. | Cada operación guarda su tasa. El saldo se lleva en la moneda de la factura y la diferencia se registra aparte. |
| R17 | **Tarjeta:** el banco deposita días después y descuenta comisión. | Registrar el cobro completo y la comisión como gasto financiero. |
| R18 | **Meses cerrados:** editar enero en marzo descuadra lo que ya se declaró. | Cierre mensual. Las correcciones posteriores van al mes abierto. |
| R19 | **Datos para el contador:** el formulario de gastos no pide NCF ni ITBIS del proveedor, y hacen falta para el reporte 606. | Agregarlos desde el primer día, opcionales y fáciles de saltar. |
| R20 | **Orden de entrega:** el texto pide cotizaciones al inicio, y la nota final las deja para después. | Seguir la nota final: gastos, ingresos, facturas y reportes primero. |

**Fuera del alcance, salvo que lo pidan:** nómina con TSS, inventario de materiales, contabilidad completa (libro diario, balance general) y cobro en línea.

---

## 4. Facturación fiscal

- **Factura electrónica (e-CF):** el plazo para micro, pequeños y no clasificados venció el 15 de noviembre de 2026. La DGII anunció que fijará nuevas fechas en el **primer trimestre de 2027** y que por ahora no aplicará sanciones [5][6]. Los grandes y medianos **ya están obligados** [7]. Hay que confirmar en qué grupo está cada empresa.
- **Arpad:** una norma especial (07-2007) regula el ITBIS y las retenciones en construcción, arquitectura e ingeniería. En algunos casos el ITBIS se calcula sobre el 10 % del total facturado [8]. Por eso el impuesto debe poder configurarse por línea y no quedar fijo en 18 %.
- **Conservación:** los documentos fiscales deben guardarse **10 años** [9].

| Opción para emitir e-CF | A favor | En contra |
|---|---|---|
| **A. Facturador gratuito de la DGII** y registrar aquí el resultado | Sin costo; se puede empezar ya | Doble digitación |
| **B. Conectar un proveedor certificado** | Una sola pantalla; el proveedor sigue los cambios de la DGII | Costo mensual |
| **C. Certificar este sistema** | Independencia | Certificado digital, pruebas y certificación con la DGII, y mantenimiento permanente |

**Recomendación:** empezar con **A** o con los NCF vigentes, según diga el contador; dejar listos los datos y pasar a **B** cuando haya fecha oficial. No recomiendo C para tres empresas.

Mientras una factura no tenga comprobante válido, su PDF dirá **"Documento sin valor fiscal"**.

---

## 5. Preguntas por responder

### Para la dirección de las empresas
1. ¿Cada empresa tiene su **propio RNC**? ¿Son compañías o alguna factura como persona física? **(bloquea la facturación)**
2. ¿Cómo facturan hoy: NCF, e-CF, talonario o sin comprobante? ¿Desde qué número debe seguir cada una?
3. ¿Desde qué **fecha** arranca el sistema? *Propuesta: un día 1, con el saldo real de cada cuenta, las facturas por cobrar y las deudas pendientes. Sin cargar meses anteriores.*
4. ¿Qué cuentas y cajas tiene cada empresa, y en qué moneda? ¿Alguna es **personal** o compartida?
5. ¿Quiénes lo usarán, con qué función y en qué empresas? ¿Quién puede ver los saldos?
6. ¿Todos los gastos requieren aprobación, o solo desde cierto monto?
7. ¿Se prestan dinero o comparten gastos entre las empresas? ¿Con qué frecuencia?
8. ¿Cuántos gastos registran al día, aproximadamente? *(define el espacio y el plan)*
9. ¿Qué condiciones de pago usan? *(por ejemplo, 50 % al iniciar y 50 % al entregar)*
10. ¿Están de acuerdo con las propuestas R1 a R20? Las más importantes son **R2, R5, R7, R8 y R10**.

### Para el contador de cada empresa
11. ¿En qué grupo de contribuyente está cada empresa y qué fecha de e-CF le corresponde?
12. ¿Tienen secuencias de NCF de 2025 sin usar? **(vencen el 31 de diciembre)**
13. ¿Qué ITBIS y qué retenciones aplican a muebles, diseño, construcción y renders?
14. ¿Qué comprobante lleva un anticipo?
15. ¿Qué archivos necesita cada mes (606, 607, 608, otros) y en qué formato?

### Para quien administra el proyecto
16. ¿Se aprueba pasar a **Vercel Pro** (US$20 al mes, según la guía de octubre) y a un plan de pago de **Neon** antes de usar datos reales?
17. ¿Dónde se guarda la copia externa? *Propuesta: una cuenta de almacenamiento a nombre de la empresa.*
18. ¿Qué usuarios hay hoy en el panel y qué rol debe tener cada uno?
19. ¿A nombre de quién están las cuentas de Vercel, Neon y Resend? *Con datos financieros, deberían ser de la empresa.*

---

## 6. Cómo quedaría

**Dentro de `/admin`**, al entrar, cada persona ve solo lo suyo:

| Rol | Sitio web | Finanzas |
|---|---|---|
| Dirección | Todo | Todo, las tres empresas y el consolidado |
| Administración | Según se decida | Cotiza, factura y registra ingresos y gastos, en sus empresas |
| Personal autorizado | Nada | Registra gastos con foto y ve los suyos |
| Editor del sitio | Todo el contenido | Nada |

**Regla central: un solo libro de movimientos.** Cobros, gastos, transferencias, aportes y ajustes escriben en el mismo libro. Los saldos y reportes **se calculan** desde ahí y nunca se escriben a mano, así que el panel, los reportes y las cuentas siempre coinciden.

- Una transferencia es una salida y una entrada enlazadas: no es ingreso ni gasto.
- Anular crea el movimiento contrario; el original permanece.
- Factura, cobro y movimiento se guardan juntos o no se guarda nada.
- Al emitir, el PDF se genera en el servidor, se guarda en el almacén privado y no se vuelve a escribir.
- Las pantallas de uso diario (gasto rápido, panel y reportes) se hacen a medida. Clientes, proveedores y categorías usan las listas de Payload.

---

## 7. Fases

Cada fase termina en algo que se puede usar y no empieza hasta que la anterior se aprueba.

| Fase | Qué incluye | Se da por terminada cuando | Necesita |
|---|---|---|---|
| **0. Base segura** | Roles en todo el panel, dos pasos, almacén privado, entorno de pruebas, pruebas automáticas, bitácora y respaldo diario | Un usuario de gastos no puede abrir nada más, ni por enlace directo. Se recuperó un respaldo completo en una base vacía. | Preguntas 5, 16 a 19 |
| **1. Caja, ingresos y gastos** | Empresas y selector, cuentas con saldo inicial, categorías, gasto rápido con foto, ingresos, transferencias, aportes y retiros, clientes, proveedores y proyectos (ficha básica) | Los saldos coinciden con el dinero real durante una semana de uso. Un gasto se registra desde el celular en menos de un minuto. | Preguntas 3, 4, 6, 7 y 10 |
| **2. Facturación y cobros** | Facturas con PDF guardado, NCF, impuestos y retenciones, anticipos, abonos, notas de crédito, cuentas por cobrar, archivo histórico y envío por correo | Una factura con anticipo, retención y dos abonos llega a saldo cero sin duplicar ingresos. | Preguntas 1, 2, 9, 11 a 14 |
| **3. Panel y reportes** | Panel por empresa y consolidado, gráficos, reportes diario, semanal y mensual en PDF y Excel, buscador | Los totales del panel, los reportes y las cuentas son idénticos. | Fases 1 y 2 |
| ▶ **Desde aquí se cumple la primera versión que pidió el equipo: facturación, ingresos, gastos y reportes** | | | |
| **4. Cotizaciones** | Crear, duplicar, PDF, compartir, estados y conversión a una o varias facturas | Una cotización aprobada se factura sin volver a escribir nada y queda guardada. | Pregunta 9 |
| **5. Por pagar y proyectos** | Cuentas por pagar, alertas, historial de proveedores, presupuesto, costo y margen por proyecto | Un proyecto real muestra su costo y resultado, verificados a mano. | Fase 4 |
| **6. Control contable** | Conciliación bancaria, cierre de mes y archivos para el contador | El contador acepta los archivos de un mes real. | Pregunta 15 |
| **8. Verificación final y seguridad** | Auditoría de seguridad, del sitio público y legal; corrección de cada hallazgo; páginas legales, cookies y consentimiento; metadatos, imágenes, velocidad y accesibilidad; analítica; verificación automática en cada cambio | La verificación completa pasa sin hallazgos y queda como requisito para publicar. | Nada: los datos legales, las fotos y GA4 se aplazaron |
| **7. Factura electrónica** | Conexión con el proveedor elegido (opción B) | Comprobantes aceptados en el ambiente de pruebas de la DGII. | Fecha oficial y proveedor |

**Fase 0, qué quedó hecho:** roles en todo el panel, verificación en dos pasos, colección privada `documentos`, bitácora, pruebas automáticas, protección del entorno de pruebas y respaldo diario con recuperación comprobada. **Falta** crear en los servicios el almacén privado, la cuenta de respaldo y la base de pruebas, y probar allí los recibos: la conexión con el almacén privado de Vercel solo se puede comprobar con uno real.

**Fase 8, qué quedó hecho:** límites de intentos por origen, contraseñas más fuertes y confirmación con contraseña en los cambios de acceso; páginas de privacidad, términos, cookies y créditos; casillas separadas en cada formulario, con la fecha y la versión que aceptó cada suscriptor; Google Analytics solo con permiso; un botón principal por marca; títulos, descripciones, iconos y contraste corregidos; y verificación automática en cada edición, antes de subir y en GitHub, que además abre el sitio y lo recorre. **Aplazado por decisión de la empresa (29-dic-2026):** datos legales y revisión de un abogado, derechos de cada foto y el ID de GA4. El sitio funciona sin ellos: no mide visitas, no muestra el aviso de cookies y las páginas legales dicen «Grupo Arpad» y el WhatsApp.

**Fase 1, qué quedó hecho:** movimientos (gasto, ingreso, transferencia, pago entre empresas, aporte y retiro), aprobación, corrección y anulación con historial, reparto entre empresas y proyectos, recibos con aviso si se repiten, cuentas en pesos y dólares, categorías, clientes, proveedores y ficha básica de proyectos, y la pantalla de Caja. Los saldos no se escriben en ningún sitio: se suman siempre del libro, que la base de datos no deja editar ni borrar. **Cambió respecto al plan:** no hay saldo inicial. El registro empieza en cero el 1 de enero de 2027 y Caja muestra el balance de lo registrado, no el saldo del banco. **Falta** la semana de uso real.

**Fase 2, qué quedó hecho:** facturas internas con borrador, emisión, corrección, anulación y copia; numeración propia de cada empresa, sin repetidos ni huecos; PDF guardado para abrir, imprimir, descargar, compartir o enviar por correo; anticipo configurable por empresa y por proyecto; abonos, recibos de pago en PDF y la pantalla Por cobrar con lo vencido. Lo cobrado se suma siempre de los ingresos: no hay otra cifra que mantener. **Cambió respecto al plan:** esta fase no incluye NCF, impuestos, retenciones ni notas de crédito: pasan a la fase 7. El PDF se titula «Nota de cobro» y avisa que no es un comprobante fiscal. **Falta** conectar el almacén privado en Vercel: sin él, producción no puede guardar los PDF ni las fotos de los recibos.

**Fase 3, qué quedó hecho:** reportes por día, semana, mes, año o fechas libres, de una empresa o de todas, con gráfico, margen, categorías, proyectos, cuentas, por cobrar y deudas entre empresas; el mismo reporte en PDF y en Excel con cada movimiento; buscador de movimientos y facturas. La pantalla, el PDF y el Excel salen de un solo cálculo sobre el libro, y las pruebas comprueban que coinciden con los saldos. **Queda para más adelante:** congelar los meses cerrados (fase 6); hasta entonces, corregir algo de un mes pasado cambia su reporte.

**Fase 4, qué quedó hecho:** cotizaciones con borrador, vista previa, emisión con numeración propia de cada empresa, PDF con la plantilla que ya usaba cada empresa; copia, versiones nuevas y anulación; aprobada, rechazada o vencida; y conversión a una o varias facturas, sin pasar de lo aprobado ni emitiendo dos a la vez. La cotización y la factura comparten formulario, cálculos y PDF. **Queda para más adelante:** los impuestos (fase 7).

**Fase 5, qué quedó hecho:** cuentas por pagar con sus pagos parciales, la factura del proveedor, vencimientos y aviso de facturas repetidas; historial de cada proveedor; precio, presupuesto, costo, resultado y ganancia esperada de cada proyecto; avisos en Caja, y lo pendiente de pago en el reporte, el PDF y el Excel. Una cuenta por pagar cuenta en el costo del proyecto desde que se anota y en la caja al pagarla: las pruebas comprueban que nunca se suma dos veces. **Cambió respecto al plan:** el reembolso a quien pagó de su bolsillo es una cuenta por pagar a su nombre. **Falta** verificar a mano un proyecto real.

**Fase 6, qué quedó hecho:** conciliación de cada cuenta con el banco, cierre de mes por empresa y en orden, y un ZIP para el contador con los datos y los recibos. En un mes cerrado la base de datos no acepta ni una línea más: lo que se corrige o se anula después cuenta en el mes abierto. Se puede reabrir el último, con motivo. **Falta** que el contador revise los archivos de un mes real; el formato 606 y los demás de la DGII dependen de que las empresas tengan RNC (fase 7).

**Rediseño del panel, qué quedó hecho:** el inicio reúne las cifras de las tres empresas y abre cada una por **Página web** o **Finanzas**; un menú propio a la izquierda separa las dos partes y pliega las funciones; la empresa escogida se conserva en listas y formularios. La auditoría y las decisiones están en `DISENO-PANEL.md`.

**Una decisión de este orden:**
- El proyecto, el NCF y el ITBIS se registran **desde la fase 1**, aunque sus reportes lleguen después. Así no hay que volver a digitar meses de gastos.

No doy fechas de calendario: dependen más de las respuestas de las empresas y del contador, y de las semanas de prueba con datos reales, que de la programación.

---

## 8. Pruebas de aceptación

Las 12 comprobaciones de la especificación (sección 16) se harán con datos de prueba de las tres empresas. Se agregan estas:

- [x] Dos personas emiten a la vez y no se repite ningún número.
- [x] Un doble toque en "Guardar" no crea dos gastos.
- [x] Un gasto de las 11:00 p. m. aparece en el día correcto.
- [x] El enlace de una factura no abre sin permiso.
- [x] Se corta la conexión a mitad de un cobro y no queda nada a medias.
- [ ] Un usuario de una empresa no ve datos de otra, tampoco en el buscador ni en los Excel.
- [ ] El sitio público sigue igual después de cada publicación.

---

## 9. Próximos pasos

1. **Hoy:** avisar al contador del vencimiento de los NCF de 2025.
2. Enviar las preguntas 1 a 15 al equipo y al contador.
3. Decidir las preguntas 16 a 19.
4. Con eso, empezar la **fase 0**, que no depende de las respuestas fiscales.

---

## Fuentes

Consultadas el 29 de diciembre de 2026 a través de un buscador; los puntos fiscales debe validarlos el contador. Los precios y espacios de Vercel (US$20, 1 GB y 5 GB) vienen de `GUIA-DE-PUBLICACION.md` (octubre de 2026): confirmar antes de pagar.

1. [DGII, Aviso 20-26: vencimiento de secuencias](https://dgii.gov.do/publicacionesOficiales/avisosInformativos/Documents/2026/20-26.pdf)
2. [Vercel: almacén privado disponible en todos los planes](https://vercel.com/changelog/vercel-private-blob-is-now-generally-available)
3. [Neon: límites del plan gratuito](https://neon.com/faqs/free-plan-limits-and-quotas)
4. [Vercel: términos de servicio](https://vercel.com/legal/terms)
5. [El Día: la DGII consultará para fijar nuevos plazos](https://eldia.com.do/dgii-consultara-a-sectores-para-establecer-nuevos-plazos-de-facturacion-electronica/)
6. [Mekavo: sin sanciones por ahora](https://mekavo.com/do/store/blog/prorroga-facturacion-electronica-dgii-2027-colmados-facturador-gratuito) (blog comercial, no oficial)
7. [Siempre al Día: calendario de facturación electrónica](https://siemprealdia.co/republica-dominicana/impuestos/calendario-de-implementacion-de-facturacion-electronica/) (no oficial)
8. [DGII, Norma 07-2007](https://dgii.gov.do/legislacion/normasGenerales/Documents/NG%20sobre%20(ITBIS),%20NG%20sobre%20(ISR),%20NG%20sobre%20Comprobantes%20Fiscales/norma07-07.pdf)
9. [DGII, consulta sobre conservación de documentos](https://dgii.gov.do/legislacion/consultas/Consultas%20Tecnicas%202025/Septiembre/Consulta%205-Per%C3%ADodo%20conservaci%C3%B3n%20de%20documentos%20contables.pdf)
