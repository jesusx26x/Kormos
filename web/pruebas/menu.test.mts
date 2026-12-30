import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, test } from "node:test";
import { companyInUse, financeMenu, isCurrent, isGroup, placeOf, rememberedBrand, scopeQuery, switchTo, webMenu, type Item, type Place } from "../src/payload/admin/nav/menu.js";

const companies = [
  { id: 1, brand: "kormos" as const },
  { id: 2, brand: "arpad" as const },
  { id: 3, brand: "aracena" as const },
];
const at = (url: string, last: Place["brand"] = null) => {
  const { pathname, searchParams } = new URL(url, "http://panel");
  return placeOf(pathname, searchParams, companies, last);
};
const items = (menu: ReturnType<typeof financeMenu>): Item[] => menu.flatMap((e) => (isGroup(e) ? e.items : [e]));

describe("menú del panel: en qué empresa y en qué parte se está", () => {
  test("cada opción del menú lleva a su empresa y se marca solo a sí misma", () => {
    for (const c of companies) {
      for (const [area, menu] of [["finanzas", financeMenu(c.id)], ["web", webMenu(c.brand)]] as const) {
        for (const item of items(menu)) {
          assert.deepEqual(at(item.href, c.brand), { area, brand: c.brand }, `${c.brand}: ${item.label}`);
          const pathname = item.href.split("?")[0];
          assert.deepEqual(items(menu).filter((i) => isCurrent(i, pathname)).map((i) => i.label), [item.label]);
        }
      }
    }
  });

  test("todo lo que se edita una sola vez (globals) está en algún menú", () => {
    const folder = new URL("../src/payload/globals/", import.meta.url);
    const slugs = fs.readdirSync(folder).map((file) => /^ {2}slug: "([\w-]+)"/m.exec(fs.readFileSync(new URL(file, folder), "utf8"))?.[1]);
    const reachable = companies.flatMap((c) => items(webMenu(c.brand)).map((i) => i.href));
    assert.ok(slugs.length > 0);
    for (const slug of slugs) assert.ok(reachable.includes(`/admin/globals/${slug}`), `No hay cómo llegar a ${slug}`);
  });

  test("las pantallas que suman las tres no se quedan con la última empresa", () => {
    for (const url of ["/admin/finanzas", "/admin/finanzas/reportes?ver=mes", "/admin/finanzas/por-pagar", "/admin/collections/movimientos"]) assert.deepEqual(at(url, "arpad"), { area: "finanzas", brand: null }, url);
  });

  test("una ficha o un formulario siguen en la última empresa", () => {
    assert.deepEqual(at("/admin/finanzas/registrar?tipo=gasto", "arpad"), { area: "finanzas", brand: "arpad" });
    assert.deepEqual(at("/admin/collections/movimientos/12", "arpad"), { area: "finanzas", brand: "arpad" });
    assert.deepEqual(at("/admin/collections/proyectos/4", "aracena"), { area: "web", brand: "aracena" });
    // Kormós no tiene proyectos en su página
    assert.deepEqual(at("/admin/collections/proyectos/4", "kormos"), { area: "web", brand: "arpad" });
  });

  test("los proyectos de los clientes no se confunden con los del sitio", () => {
    assert.equal(at("/admin/collections/proyectos-clientes/3").area, "finanzas");
    assert.equal(at("/admin/collections/proyectos/3").area, "web");
  });

  test("el inicio, los ajustes y la cuenta no son de ninguna empresa", () => {
    for (const url of ["/admin", "/admin/collections/usuarios", "/admin/account", "/admin/empresa?marca=otra"]) assert.deepEqual(at(url, "kormos"), { area: null, brand: null }, url);
  });

  test("al cambiar de empresa se queda en la misma pantalla", () => {
    const place: Place = { area: "finanzas", brand: "kormos" };
    assert.equal(switchTo(place, "/admin/finanzas/por-cobrar", companies[1]), "/admin/finanzas/por-cobrar?empresa=2");
    assert.equal(switchTo(place, "/admin/collections/facturas", companies[1]), `/admin/collections/facturas?${scopeQuery("facturas", 2)}`);
    assert.equal(switchTo(place, "/admin/finanzas/proyecto", companies[1]), "/admin/finanzas?empresa=2");
  });

  test("la empresa recordada solo sirve si existe", () => {
    const headers = (cookie: string) => new Headers({ cookie });
    assert.equal(rememberedBrand(headers("a=1; panel-empresa=arpad; b=2")), "arpad");
    assert.equal(rememberedBrand(headers("panel-empresa=")), null);
    assert.equal(rememberedBrand(headers("otro-panel-empresa=arpad")), null);
    assert.equal(rememberedBrand(headers("panel-empresa=inventada")), null);
    assert.equal(companyInUse(companies, headers("panel-empresa=aracena")), 3);
    assert.equal(companyInUse([], headers("panel-empresa=aracena")), null);
  });
});
