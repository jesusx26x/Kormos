/**
 * La dirección de la base, pidiendo siempre que se compruebe con quién se habla.
 *
 * Neon la entrega con `sslmode=require`, que cada programa entiende distinto:
 * hoy `pg` comprueba el certificado y su próxima versión mayor dejará de hacerlo;
 * `pg_dump` solo cifra. Sin comprobarlo, quien se ponga en medio recibe la
 * contraseña y los datos. `verify-full` significa lo mismo para todos.
 *
 * Una dirección sin `sslmode` (la base local) queda igual.
 */
export const verifiedUrl = (url: string) => url.replace(/([?&]sslmode=)(?:allow|prefer|require|verify-ca)(?=[&#]|$)/g, "$1verify-full");
