/** Al importar una fuente se recibe su dirección pública. */
declare module "*.woff2" {
  const url: string;
  export default url;
}
