# Guía de publicación del sitio

Para publicar el sitio de Aracena Studio, Arpad Studio y Kormós en internet, con su dominio propio, **sin haberlo hecho nunca**. Cada paso dice qué es, para qué sirve, qué hacer exactamente y cómo comprobar que quedó bien. Usted crea las cuentas y paga; si algo técnico no sale como dice la guía, pídale ayuda a Claude con la captura de pantalla.

Tiempo total: unas 2 a 3 horas, más la espera de la verificación del dominio (de minutos a un día).

> **Estado (22-oct-2026):** los pasos 1 a 8 ya están hechos.
> - Proyecto **kormos** en la cuenta de Vercel de Jesús, plan Hobby, conectado a GitHub.
> - Base de datos **Kormos-DB** en Neon, almacenamiento **kormos-archivos** en Vercel Blob, contenido de muestra cargado y usuarios del panel creados.
> - Dominio **grupoarpad.com** comprado en Vercel y conectado: `www.grupoarpad.com` redirige a `grupoarpad.com`, y `NEXT_PUBLIC_SITE_URL` ya apunta al dominio. La dirección **https://kormos-alpha.vercel.app** sigue funcionando.
> - Las vistas previas de otras ramas están desactivadas, porque usarían la misma base de datos que el sitio.
>
> - Correo (paso 9): cuenta de Resend con el Gmail de Arpad, dominio agregado con la configuración automática de Vercel, `RESEND_API_KEY`, `EMAIL_FROM` (`novedades@grupoarpad.com`) y `EMAIL_FROM_NAME` (`Grupo Arpad`) en Vercel, y un registro DMARC. Cada correo de una marca sale con el nombre de esa marca, y las respuestas llegan al correo que la marca tiene en **Página web → Para las tres marcas → Datos y portada**.
>
> Falta: el 10 (revisión final), Google Search Console y los perfiles de Google Maps de cada marca.

---

## 0. Antes de empezar

### Qué vamos a montar

El sitio ya funciona en su computadora. Para que funcione en internet necesita cinco piezas:

| Pieza | Para qué | Servicio que usaremos |
|---|---|---|
| **Dominio** | La dirección que la gente escribe (por ejemplo, `arpadstudio.com`) | Vercel (o NIC.do si quieren un `.do`) |
| **Hosting** | La computadora en internet que muestra el sitio y el panel | Vercel |
| **Base de datos** | Donde se guardan las piezas, proyectos, textos y suscriptores | Neon (se crea desde Vercel) |
| **Almacenamiento** | Donde se guardan las fotos y los archivos .skp, .dwg y .pdf | Vercel Blob |
| **Correo** | Para los avisos a suscriptores y para recuperar contraseñas | Resend |

Se escogieron porque se manejan casi todo desde **un solo lugar (Vercel)**, se conectan con GitHub, donde ya está el código, y cada cambio que se guarde en GitHub se publica solo.

### Cuánto cuesta

Precios consultados el 19 de octubre de 2026. Confírmelos en la página de cada servicio antes de pagar.

| Servicio | Costo | Nota |
|---|---|---|
| Dominio `.com` | Unos US$12 al año | Un `.do` cuesta unos US$110 al año; un `.com.do`, menos (confirme en nic.do) |
| Vercel **Hobby** (decidido por ahora) | Gratis | Trae 1 GB para fotos y archivos. Sus reglas dicen que es para uso no comercial: ver la nota de abajo |
| Vercel **Pro** (si hace falta después) | US$20 al mes | Permite sitios de negocios. Trae 5 GB para fotos y archivos |
| Neon (base de datos) | Gratis | Hasta 0.5 GB, de sobra para este sitio |
| Resend (correo) | Gratis | Hasta 3,000 correos al mes y **100 por día**. Con más de unos 90 suscriptores, el plan de US$20 al mes |

**Total para empezar:** solo el dominio.

> **Decisión del 19-oct-2026:** se empieza en el plan gratis de Vercel. Las [reglas de uso justo de Vercel](https://vercel.com/docs/limits/fair-use-guidelines) dicen que ese plan es para proyectos personales y no comerciales, y un sitio que promociona un negocio cuenta como comercial. **Riesgo aceptado:** Vercel podría pausar el proyecto. Si pasa, se activa Pro en **Settings → Billing** y el sitio sigue igual, sin cambiar nada del código.

### Decisión: a nombre de quién

Le recomiendo que **el dominio y las cuentas queden a nombre del dueño del negocio**, con un correo de la empresa, y que usted entre como colaborador. Si un día cambian de proveedor, el negocio no pierde su dominio.

### Qué necesita tener a mano

- [ ] Una tarjeta para pagar en dólares.
- [ ] Un correo de la empresa (no personal) para crear las cuentas.
- [ ] El celular, para la verificación en dos pasos.
- [ ] Un gestor de contraseñas (por ejemplo, el de Google o Bitwarden) para guardar todo lo que cree.
- [ ] Su computadora con el proyecto funcionando (`npm run dev`).

---

## 1. Pasar los últimos cambios a la rama principal de GitHub

**Qué es:** GitHub guarda el código. Vercel publica lo que está en la rama principal (`main`).

1. Pídale a Claude que abra el PR (la solicitud de cambios) de la rama `claude/brave-lovelace-trs7la` hacia `main`.
2. En GitHub, abra el PR y pulse **Merge pull request** y luego **Confirm merge**.

**Cómo comprobarlo:** en la página del repositorio, la rama `main` muestra los archivos `GUIA-DE-PUBLICACION.md` y `GUIA-DEL-PANEL.md`.

---

## 2. Escoger y comprar el dominio

**Qué es:** la dirección del sitio. Hay que escogerla con el cliente.

1. Con el cliente, escojan el nombre. Que sea corto, fácil de dictar por teléfono y sin guiones. Tengan dos o tres opciones por si la primera está ocupada.
2. **Si es `.com`** (recomendado): se compra en Vercel en el paso 8. Así no hay que configurar nada más. Por ahora, solo compruebe que está libre en [vercel.com/domains](https://vercel.com/domains).
3. **Si es `.do` o `.com.do`:** se compra en [nic.do](https://nic.do) con los datos del negocio. Guarde el usuario y la contraseña del panel de NIC.do: los necesitará en el paso 8.

**Cómo comprobarlo:** tiene el nombre escogido y confirmado como libre (o comprado, si es `.do`).

---

## 3. Crear la cuenta de Vercel

**Qué es:** Vercel es el hosting: muestra el sitio y el panel.

1. Entre a [vercel.com/signup](https://vercel.com/signup) y pulse **Continue with GitHub**. Use la cuenta de GitHub que tiene acceso al repositorio.
2. Escoja el plan **Hobby** (gratis). Ver la decisión del paso 0.
3. En **Settings → Security**, active la verificación en dos pasos.

**Cómo comprobarlo:** entra al panel de Vercel con su usuario.

---

## 4. Crear el proyecto en Vercel

1. Pulse **Add New… → Project**.
2. En la lista de repositorios, busque **Kormos** y pulse **Import**. Si no aparece, pulse **Adjust GitHub App Permissions** y dele acceso a ese repositorio.
3. En la pantalla de configuración:
   - **Root Directory:** pulse **Edit** y escoja la carpeta **`web`**. Es lo más importante de este paso.
   - **Framework Preset:** debe decir **Next.js** (lo detecta solo).
   - Abra **Environment Variables** y agregue estas dos:

     | Name | Value |
     |---|---|
     | `PAYLOAD_SECRET` | Una clave larga al azar. Pídasela a Claude o genérela en su computadora con `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. **Guárdela en el gestor de contraseñas.** |
     | `NEXT_PUBLIC_SITE_URL` | La dirección final con `https://` y sin `/` al final, por ejemplo `https://arpadstudio.com` |

4. Pulse **Deploy**. **Este primer intento va a fallar**, porque todavía no hay base de datos. Es normal: siga al paso 5.

---

## 5. Crear la base de datos y el almacenamiento

### Base de datos (Neon)

1. Dentro del proyecto, vaya a la pestaña **Storage**.
2. Pulse **Create Database**, escoja **Neon** (Serverless Postgres) y el plan **Free**.
3. Región: la más cercana a República Dominicana que ofrezca (por ejemplo, **US East**).
4. Al terminar, pulse **Connect Project** y escoja este proyecto, en todos los entornos (Production, Preview y Development).

### Almacenamiento de fotos y archivos (Vercel Blob)

1. En la misma pestaña **Storage**, pulse **Create** y escoja **Blob**.
2. Nombre: `kormos-archivos`. Acceso: **Public** (las fotos y los archivos de descarga son públicos).
3. Conéctelo al proyecto, igual que la base de datos.

**Cómo comprobarlo:** en **Settings → Environment Variables** aparecen, además de las dos suyas, `DATABASE_URL` (y otras de Neon) y `BLOB_READ_WRITE_TOKEN`.

---

## 6. Primer despliegue

1. Vaya a la pestaña **Deployments**, abra el último (el que falló) y pulse **⋯ → Redeploy**.
2. Espere unos 3 a 5 minutos. Durante la compilación, el sistema crea solo las tablas de la base de datos.

**Cómo comprobarlo:** el despliegue dice **Ready**, en verde. Pulse **Visit**: se abre el sitio en una dirección del tipo `kormos-xxxx.vercel.app`. Se ve el diseño, pero **sin piezas ni proyectos**: el contenido llega en el paso 7.

### Crear su usuario del panel (hágalo ya)

> Mientras no exista ningún usuario, cualquiera que entre a `/admin` podría crear el primero. Hágalo en cuanto termine el despliegue.

1. Abra la dirección `.vercel.app` y añada `/admin` al final.
2. Aparece **Crear el primer usuario**. Use el correo de la empresa y una contraseña larga (guárdela en el gestor).

**Cómo comprobarlo:** entra al inicio del panel, con las tres marcas.

---

## 7. Pasar el contenido de su computadora al sitio publicado

**Qué es:** copiar las piezas, proyectos, fotos, archivos, textos y suscriptores que tiene en el panel de su computadora. Las relaciones (qué fotos tiene cada pieza, qué acabados, etc.) se conservan.

1. En Vercel: **Settings → Environment Variables**. Copie el valor de estas variables (pulse el ojo para verlo): `DATABASE_URL`, `BLOB_READ_WRITE_TOKEN` y `PAYLOAD_SECRET`.
2. En su computadora, dentro de la carpeta `web`, cree un archivo llamado **`.env.nube`** con este contenido (cambie cada valor por el que copió):

   ```
   DATABASE_URL=postgres://…
   BLOB_READ_WRITE_TOKEN=vercel_blob_rw_…
   PAYLOAD_SECRET=…
   NEXT_PUBLIC_SITE_URL=https://arpadstudio.com
   ```

   Este archivo tiene las llaves del sitio publicado: **no lo comparta ni lo suba a GitHub**. El proyecto ya está configurado para no subirlo.
3. Abra una terminal en la carpeta `web` y ejecute, uno después del otro:

   ```
   npm run contenido:exportar
   npm run contenido:importar
   ```

   El primero junta todo en la carpeta `web/exportacion`. El segundo lo sube al sitio publicado (tarda unos minutos por las fotos). Al final dice **Listo**.
4. En Vercel, **Deployments → ⋯ → Redeploy**, para que el sitio se vuelva a armar con el contenido.

**Cómo comprobarlo:** en la dirección `.vercel.app`, el catálogo de Kormós muestra las piezas con sus fotos, y los proyectos de Arpad y Aracena aparecen.

> **Si el contenido todavía es de muestra:** se puede pasar igual y cambiarlo después desde el panel publicado (Fase 10). Lo que se cargue en el panel publicado ya no hay que pasarlo.

---

## 8. Conectar el dominio

### Si compró (o va a comprar) el dominio en Vercel

1. En el proyecto: **Settings → Domains → Add**.
2. Escriba el dominio. Si no lo ha comprado, Vercel ofrece comprarlo ahí mismo.
3. Agregue también la versión con `www` y escoja que **redirija** a la versión sin `www`.

### Si lo compró en NIC.do

1. En el proyecto: **Settings → Domains → Add** y escriba el dominio.
2. Vercel le muestra uno o dos **registros DNS** (un tipo **A** con una dirección numérica y un **CNAME** para `www`). **Use exactamente los que muestre Vercel**: no los copie de otro lugar.
3. Entre al panel de NIC.do, busque la configuración de **DNS** (o "zona") del dominio y agregue esos registros tal cual.
4. Espere: puede tardar de unos minutos a un día.

**Cómo comprobarlo:** en **Settings → Domains**, el dominio aparece con una marca verde (**Valid Configuration**). Al abrir `https://sudominio.com` se ve el sitio con el candado del navegador.

Si el dominio final es distinto del que puso en `NEXT_PUBLIC_SITE_URL`, cámbielo en **Settings → Environment Variables** y haga **Redeploy**.

---

## 9. Correo: avisos a suscriptores y recuperar contraseñas

**Qué es:** Resend envía los correos con el nombre del dominio (por ejemplo, `novedades@arpadstudio.com`).

1. Cree la cuenta en [resend.com](https://resend.com) con el correo de la empresa y active la verificación en dos pasos.
2. **Domains → Add Domain**, escriba el dominio y escoja la región **US East**.
3. Resend le muestra varios **registros DNS** (para que los correos no lleguen a spam). Agréguelos:
   - Si el dominio está en Vercel: **Vercel → su equipo → Domains → el dominio → DNS Records → Add**, uno por uno, copiando el tipo, el nombre y el valor exactos.
   - Si está en NIC.do: en el panel de DNS de NIC.do, igual.
4. Vuelva a Resend y pulse **Verify**. Puede tardar unos minutos.
5. **API Keys → Create API Key**, con permiso **Sending access**. Copie la clave (empieza por `re_`): **solo se muestra una vez**.
6. En Vercel, **Settings → Environment Variables**, agregue:

   | Name | Value |
   |---|---|
   | `RESEND_API_KEY` | La clave `re_…` |
   | `EMAIL_FROM` | `novedades@sudominio.com` |
   | `EMAIL_FROM_NAME` | `Aracena Studio · Arpad Studio · Kormós` |

7. **Deployments → ⋯ → Redeploy**.

**Cómo comprobarlo:**
1. Suscríbase usted mismo desde el pie del sitio publicado. Le debe llegar el correo **Confirma tu suscripción**: pulse el botón.
2. En el panel, abra una pieza y pulse **Avisar ahora**. Le debe llegar el correo con la foto y el enlace.
3. Pruebe el enlace **Darme de baja** del correo.

> **Ojo con el límite gratis:** 100 correos por día, incluidos los de confirmación. Si hay más de unos 90 suscriptores, suba Resend al plan de pago antes de avisar.

---

## 10. Revisión final antes de anunciarlo

Abra el sitio en el celular **y** en la computadora y revise:

- [ ] La portada con las tres marcas, y cada marca.
- [ ] Un botón de WhatsApp de cada marca: abre el chat con el mensaje escrito.
- [ ] Una pieza de Kormós: fotos, cambio de acabado, "Mi selección" y "Solicitar cotización".
- [ ] Una descarga (.skp, .dwg o .pdf), si ya hay archivos.
- [ ] Pegue el enlace de una pieza en un chat de WhatsApp: aparece la vista previa con la foto.
- [ ] En el panel, suba una foto de prueba, úsela en una pieza oculta y bórrela después.
- [ ] En el panel, oculte una pieza y compruebe que desaparece del sitio. Vuelva a mostrarla.
- [ ] Suscripción y baja (paso 9).
- [ ] Las fotos y textos de muestra se cambiaron por los originales, o el cliente aceptó salir con ellos. Confirme que tienen permiso para usar cada foto (ver `ADN-DE-MARCA.md`, sección 6).

---

## 11. Después de publicar

### Cómo se actualiza el sitio
- **Contenido** (piezas, proyectos, textos, fotos): desde el panel, `sudominio.com/admin`. Se ve en el sitio al guardar.
- **Diseño o funciones**: cada cambio que llegue a la rama `main` de GitHub se publica solo en unos minutos. Si el cambio toca los campos del panel, quien programa debe incluir la migración (`npm run migrate:create`); Vercel la aplica sola al publicar.

### Copias de seguridad
- El respaldo automático es el del paso 12. Hasta tenerlo activo, una vez al mes ejecute `npm run contenido:respaldo` en su computadora (con el archivo `.env.nube` del paso 7). Guarda el contenido del sitio en `web/exportacion`, pero **no** los usuarios ni las finanzas.
- Neon guarda además un historial corto de la base de datos.

### Qué vigilar
- **Vercel → Usage:** que el almacenamiento de fotos y archivos no pase del límite del plan (1 GB en Hobby, 5 GB en Pro). Los modelos .skp pesan mucho.
- **Resend → Usage:** los correos del mes.
- **Renovación del dominio:** active la renovación automática.

### Si algo sale mal

| Qué pasa | Qué hacer |
|---|---|
| El despliegue falla (rojo en Deployments) | Abra el despliegue, copie las últimas líneas del registro (**Build Logs**) y páselas a Claude |
| El sitio no muestra un cambio del panel | Recargue la página. Si sigue igual, haga **Redeploy** |
| No llegan los correos | Revise en Resend que el dominio esté **Verified** y que las tres variables del paso 9 estén en Vercel |
| El dominio no carga | **Settings → Domains**: si no está en verde, revise los registros DNS del paso 8 |
| Olvidó la contraseña del panel | Use **¿Olvidaste tu contraseña?** en la entrada (funciona desde el paso 9) |

---

## 12. Preparar el panel para las finanzas

Estos pasos hacen falta **antes de registrar el primer movimiento de dinero**. El sitio sigue funcionando igual mientras tanto.

### 12.1 Repositorio privado

En GitHub: **Settings → General → Danger Zone → Change visibility → Private**. El repositorio describe cómo está protegido el sistema, y sus registros de tareas los puede leer cualquiera mientras sea público.

### 12.2 Almacén privado para recibos y facturas

1. En Vercel, dentro del proyecto: **Storage → Create → Blob**.
2. Nombre: `kormos-documentos`. Acceso: **Private**. No se puede cambiar después.
3. Al conectarlo al proyecto, escoja solo **Production**, ponga `DOCUMENTOS` como prefijo de las variables y marque la opción que crea la clave de lectura y escritura (la usa el respaldo). **No deje el prefijo vacío:** las fotos del sitio empezarían a guardarse en el almacén privado y no se verían.
4. **Deployments → ⋯ → Redeploy**.

**Cómo comprobarlo:** en **Settings → Environment Variables** aparece `DOCUMENTOS_READ_WRITE_TOKEN`, y el registro de la publicación dice **Almacén privado: guarda, lee y no se abre sin permiso**. Sin la clave, el panel no acepta recibos y lo dice.

### 12.3 Respaldo diario

GitHub copia cada madrugada (4:17 a. m.) la base de datos y los archivos a una cuenta **fuera de Vercel y Neon**. Antes de darla por buena, recupera la copia en una base vacía y compara tabla por tabla.

1. Cree una cuenta de almacenamiento a nombre de la empresa. Sirve cualquiera compatible con S3, como **Cloudflare R2** o **Backblaze B2**. Cree un espacio (*bucket*) **privado** y una clave con permiso de lectura y escritura solo para ese espacio.
2. Genere la clave que cifra las copias: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. **Guárdela en dos sitios distintos.** Si se pierde, las copias no se pueden abrir.
3. En GitHub, **Settings → Environments → New environment**, cree uno llamado `respaldo`. En **Deployment branches and tags**, escoja **Selected branches** y agregue solo `main`: así ninguna otra rama puede leer estas claves. Dentro de ese entorno, en **Environment secrets**, agregue:

   | Nombre | Valor |
   |---|---|
   | `RESPALDO_BASE_URL` | El valor de `DATABASE_URL_UNPOOLED` en Vercel (la conexión directa de Neon) |
   | `RESPALDO_CLAVE` | La clave del punto 2 |
   | `RESPALDO_S3_ENDPOINT` | La dirección S3 que da el proveedor |
   | `RESPALDO_S3_REGION` | La región que indique el proveedor (en R2, `auto`) |
   | `RESPALDO_S3_BUCKET` | El nombre del espacio |
   | `RESPALDO_S3_KEY_ID` y `RESPALDO_S3_SECRET` | La clave del punto 1 |
   | `BLOB_READ_WRITE_TOKEN` y `DOCUMENTOS_READ_WRITE_TOKEN` | Los mismos de Vercel |

4. En **Settings → Secrets and variables → Actions → Variables**, agregue `RESPALDO_ACTIVO` con el valor `1`.
5. En **Actions → Respaldo diario**, pulse **Run workflow**.

**Cómo comprobarlo:** la tarea termina en verde y el inicio del panel dice **Último respaldo comprobado**. Si falla, GitHub avisa por correo; si pasan 36 horas sin copia, avisa el panel.

Se guardan las copias de los últimos 35 días y la primera de cada mes. Lo que se borre del sitio se queda en la copia.

**Recuperar una copia:** cree una base **vacía** en Neon, con PostgreSQL 17 o más nuevo (sobre versiones anteriores el comando falla), y un archivo `web/.env.respaldo` con las variables `RESPALDO_…` de la tabla y `RECUPERAR_EN_URL` con la dirección de la base nueva. Hacen falta las herramientas de PostgreSQL 18 en la computadora.

```
npm run respaldo:recuperar -- lista
npm run respaldo:recuperar -- base ultima
npm run respaldo:recuperar -- archivos ./recuperado
```

El comando se niega a escribir sobre una base que ya tenga datos. Después se cambia `DATABASE_URL` en Vercel por la base recuperada. Los archivos quedan descifrados en la carpeta, listos para subirlos al almacén nuevo con los mismos nombres. Borre `.env.respaldo` al terminar.

### 12.4 Entorno de pruebas

Permite probar un cambio en internet sin tocar el sitio ni las cuentas reales.

1. En Neon, cree una **rama** (*branch*) de la base llamada `pruebas`.
2. En Vercel, **Settings → Environment Variables**, solo para **Preview**:
   - `DATABASE_URL` con la dirección de esa rama. La real debe quedar solo en **Production**.
   - `PAYLOAD_SECRET` con **otra** clave larga al azar, nunca la de Production. Con ella, los códigos del celular no sirven en las pruebas: entre con uno de sus códigos de recuperación. En el sitio real ese código sigue sin gastar.
   - `BASE_DE_PRUEBAS` con el valor `1`.
   - `BLOB_READ_WRITE_TOKEN` y `DOCUMENTOS_READ_WRITE_TOKEN` de dos almacenes de prueba, nunca los reales.
3. Active las vistas previas de otras ramas.

Sin `BASE_DE_PRUEBAS=1`, una vista previa no se publica. En pruebas, el panel muestra una franja amarilla y **no se envía ningún correo**: la copia tiene direcciones de personas reales.

### 12.5 Sacar las llaves de OneDrive

El archivo `.env.nube` tiene la llave de la base real. Si la carpeta del proyecto se sincroniza con OneDrive, muévala fuera, borre el archivo (también de la papelera de OneDrive) y cambie las llaves en Neon y en Vercel.

### 12.6 Usuarios

Todos los usuarios que ya existían quedaron como **Dirección**, porque antes todos podían hacerlo todo. Active primero su verificación en dos pasos desde **Tu cuenta**: sin ella no se pueden cambiar usuarios. Después entre a **Ajustes → Usuarios**, borre los que sobren y baje el rol de quien no deba ver las finanzas. Cada persona activa la suya.

Si nadie de Dirección puede entrar, quien tenga las llaves puede darle el rol a un usuario desde su computadora: `npm run usuarios:rol -- correo direccion --quitar-dos-pasos`.

### 12.7 Google Analytics

1. En [analytics.google.com](https://analytics.google.com), cree una propiedad **GA4** con la zona horaria de Santo Domingo y un flujo de datos web con la dirección del sitio.
2. Copie el **ID de medición** (empieza por `G-`) y péguelo en el panel, en **Página web → Para las tres marcas → Legal y medición**. No hace falta publicar nada.
3. En la propiedad, **Administrar → Eventos clave**, marque `generate_lead` (alguien abrió WhatsApp para escribirles) y `sign_up` (se suscribió).

En el panel, en las páginas de confirmar y de baja y para quien no acepta las cookies, Google no carga.

### Antes de cada cambio en la base

Antes de cambiar las tablas, la publicación guarda una copia de los datos en la misma base, en un espacio llamado `copia_` más la fecha, y conserva las dos últimas. Sirve para deshacer un cambio que salga mal, pero **no sustituye al respaldo diario**: se perdería junto con la base.

Si el respaldo está activo, una publicación que cambia las tablas se detiene cuando la última copia tiene más de 26 horas. Ejecute el respaldo a mano y vuelva a publicar. Solo en una emergencia, agregue `MIGRAR_SIN_RESPALDO=1` en Vercel y quítelo después.

---

Fuentes de precios (consultadas el 19-oct-2026): [Vercel, precios 2026 (makerkit)](https://makerkit.dev/blog/saas/vercel-cost), [Vercel Blob: uso y precios](https://examples.vercel.com/docs/vercel-blob/usage-and-pricing), [Neon: precios](https://neon.com/pricing), [Resend: plan gratis](https://automationatlas.io/answers/resend-free-tier-explained-2026/), [Dominio .do (EuroDNS)](https://www.eurodns.com/es/dominios/dominio-do).
