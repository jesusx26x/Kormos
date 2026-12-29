import type { Metadata } from "next";
import Link from "next/link";
import { getLegal } from "@/data/legal";
import { getPromotion } from "@/data/promotion";
import { LEGAL } from "@/lib/legal";
import { pageMeta } from "@/lib/seo";
import { Contact, LegalPage } from "../LegalPage";

export const metadata: Metadata = pageMeta({
  title: "Términos y condiciones · Grupo Arpad",
  description: "Condiciones de uso del sitio de Arpad Studio, Kormós y Aracena Studio: cotizaciones, precios de referencia, cupones, archivos y derechos de autor.",
  path: LEGAL.terminos.path,
});

export default async function Terminos() {
  const [info, promo] = await Promise.all([getLegal(), getPromotion()]);
  return (
    <LegalPage title="Términos y condiciones">
      <h2>Quiénes somos</h2>
      <p>
        Este sitio es de {info.responsible}, que reúne a Arpad Studio, Kormós y Aracena Studio, en {info.address ?? "República Dominicana"}. Al usarlo aceptas estas condiciones. Si tienes una duda, escríbenos{" "}
        <Contact info={info} />.
      </p>

      <h2 id="cotizaciones">Solicitudes, cotizaciones y pedidos</h2>
      <ul>
        <li>En el sitio no se compra ni se paga. Enviar una solicitud o «Mi selección» no te compromete a nada, y a nosotros nos compromete a responderte.</li>
        <li>El acuerdo empieza cuando aceptas por escrito la cotización que te enviamos. Ahí constan el precio final, el anticipo, los plazos, la entrega y la instalación, la garantía, y qué pasa si hay cambios o cancelaciones.</li>
        <li>Si algo de la cotización difiere de lo que dice esta página, vale la cotización.</li>
      </ul>

      <h2>Precios, piezas e imágenes</h2>
      <ul>
        <li>Los precios que ves son de referencia y pueden cambiar. El definitivo es el de tu cotización, válido durante el plazo que ella indique.</li>
        <li>Las piezas se fabrican bajo pedido, salvo que la ficha diga otra cosa. En una pieza a medida, el precio y el plazo dependen de las medidas, la madera y el acabado.</li>
        <li>La madera es un material natural: la veta y el tono de tu pieza pueden variar respecto a la foto. Los colores también cambian según la pantalla.</li>
        <li>Los renders muestran un proyecto antes de construirse. La obra terminada puede tener diferencias.</li>
      </ul>

      <h2 id="cupones">Cupones y promociones</h2>
      {promo ? (
        <p>
          La promoción de lanzamiento da un cupón de {promo.percent} % de descuento en Kormós a las primeras {promo.slots} personas que se suscriban en este sitio y confirmen su correo.
          {promo.terms ? ` ${promo.terms}` : ""}
        </p>
      ) : (
        <p>Ahora mismo no hay ninguna promoción activa. Los cupones ya entregados siguen valiendo con las condiciones que llevan escritas.</p>
      )}
      <ul>
        <li>Se entrega un cupón por persona. Varias direcciones que llegan al mismo buzón cuentan como una.</li>
        <li>Para usarlo, envía su captura por WhatsApp junto con tu pedido. Comprobamos el número y el código antes de aplicarlo.</li>
        <li>Terminar la promoción no afecta a los cupones ya entregados.</li>
      </ul>

      <h2>Archivos para descargar</h2>
      <p>
        Los modelos y las fichas técnicas son para que incluyas nuestras piezas en tus propios diseños. No dan permiso para fabricar la pieza, revender los archivos ni presentarlos como propios.
      </p>

      <h2>Derechos de autor</h2>
      <p>
        Los textos, logotipos, diseños, fotos y renders del sitio pertenecen a nuestras marcas o a sus autores, y no se pueden usar con fines comerciales sin permiso escrito. Los autores que colaboran con nosotros
        aparecen en cada proyecto y en los <Link href={LEGAL.creditos.path}>créditos de las imágenes</Link>.
      </p>

      <h2>Uso del sitio</h2>
      <p>
        Procuramos que la información esté al día y que el sitio funcione siempre, aunque puede haber errores o interrupciones. No está permitido intentar entrar en partes privadas, usar los formularios con datos de
        otra persona ni enviar mensajes automáticos. Los enlaces a WhatsApp e Instagram llevan a servicios ajenos, con sus propias condiciones.
      </p>

      <h2>Tus datos</h2>
      <p>
        Los tratamos como explica la <Link href={LEGAL.privacidad.path}>política de privacidad</Link>.
      </p>

      <h2>Ley aplicable</h2>
      <p>Estas condiciones se rigen por las leyes de República Dominicana. Nada de lo que dicen quita los derechos que esas leyes te dan como consumidor.</p>
    </LegalPage>
  );
}
