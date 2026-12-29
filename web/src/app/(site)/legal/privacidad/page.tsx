import type { Metadata } from "next";
import Link from "next/link";
import { getLegal } from "@/data/legal";
import { LEGAL } from "@/lib/legal";
import { pageMeta } from "@/lib/seo";
import { Contact, LegalPage } from "../LegalPage";

export const metadata: Metadata = pageMeta({
  title: "Política de privacidad · Grupo Arpad",
  description: "Qué datos personales recoge el sitio de Arpad Studio, Kormós y Aracena Studio, para qué se usan, cuánto se guardan y cómo pedir que se borren.",
  path: LEGAL.privacidad.path,
});

export default async function Privacidad() {
  const info = await getLegal();
  return (
    <LegalPage title="Política de privacidad">
      <h2>Quién responde por tus datos</h2>
      <p>
        {info.responsible}, que reúne a Arpad Studio, Kormós y Aracena Studio, en {info.address ?? "República Dominicana"}. Para cualquier tema de esta página, escríbenos <Contact info={info} />.
      </p>

      <h2>Qué datos recogemos y para qué</h2>
      <h3>Si te suscribes a las novedades</h3>
      <p>
        Guardamos tu correo, la marca desde la que te suscribiste, las fechas de alta, confirmación y baja, qué versión de esta política aceptaste y cuándo, y tu cupón si pediste uno. Lo usamos solo para enviarte
        avisos de piezas y proyectos nuevos y, si te corresponde, el cupón. Hasta que confirmas, lo único que te llega es el correo para confirmar.
      </p>
      <h3>Si llenas un formulario o envías tu selección</h3>
      <p>
        El sitio no guarda lo que escribes: prepara un mensaje de WhatsApp que tú revisas y envías. Cuando nos llega, lo usamos para responderte y preparar tu cotización. Lo que envías por WhatsApp también se rige por
        las condiciones de esa aplicación. «Mi selección» se guarda únicamente en tu navegador.
      </p>
      <h3>Si contratas un proyecto o una pieza</h3>
      <p>Guardamos los datos necesarios para atenderte y llevar nuestras cuentas: nombre, forma de contacto, dirección si hace falta entregar o visitar, y las cotizaciones, facturas y pagos.</p>
      <h3>Al visitar el sitio</h3>
      <p>
        Nuestro proveedor de alojamiento registra datos técnicos, como la dirección de internet, para que el sitio funcione y sea seguro. Para frenar el abuso de los formularios contamos los intentos con una huella
        cifrada, que no guarda tu dirección y se borra sola en un máximo de 30 días. Las estadísticas de visitas se recogen solo si las aceptas: mira la <Link href={LEGAL.cookies.path}>política de cookies</Link>.
      </p>

      <h2>Con quién los compartimos</h2>
      <p>No vendemos ni cedemos tus datos. Trabajamos con empresas que los guardan o los envían por nosotros y solo con ese fin:</p>
      <ul>
        <li>Vercel y Neon: alojamiento del sitio, los archivos y la base de datos.</li>
        <li>Resend: envío de los correos.</li>
        <li>GitHub y un servicio de almacenamiento: copias de seguridad.</li>
        <li>Google: estadísticas de visitas, solo si las aceptas.</li>
      </ul>
      <p>Estas empresas pueden tener sus servidores fuera de República Dominicana, principalmente en Estados Unidos. Al aceptar esta política aceptas que tus datos se guarden allí.</p>

      <h2>Cuánto tiempo los guardamos</h2>
      <ul>
        <li>Suscripción: mientras no te des de baja. Después conservamos esos mismos datos, marcados como baja, para no volver a escribirte y para reconocer tu cupón; si prefieres, los borramos.</li>
        <li>Conversaciones y cotizaciones: mientras dure la relación contigo.</li>
        <li>Facturas y pagos: el tiempo que exigen las obligaciones contables y fiscales.</li>
        <li>Copias de seguridad: lo borrado puede seguir en ellas hasta que se renuevan.</li>
      </ul>

      <h2>Tus derechos</h2>
      <p>
        Puedes pedir en cualquier momento ver tus datos, corregirlos, borrarlos o que dejemos de usarlos, según la Ley 172-13 sobre protección de datos personales. Escríbenos <Contact info={info} />; podemos pedirte que
        confirmes que eres tú. Es gratis. Para dejar de recibir novedades basta con el enlace «Darme de baja» que lleva cada correo.
      </p>

      <h2>Menores de edad</h2>
      <p>El sitio está dirigido a personas adultas. Si crees que un menor nos dio sus datos, avísanos y los borramos.</p>

      <h2>Cambios</h2>
      <p>Si cambiamos esta política, la nueva versión aparecerá aquí con su fecha. No usaremos los datos que ya nos diste para algo distinto sin pedirte permiso otra vez.</p>
    </LegalPage>
  );
}
