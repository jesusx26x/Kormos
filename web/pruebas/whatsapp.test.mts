import assert from "node:assert/strict";
import { test } from "node:test";
import { quoteMessage, type QuoteLine } from "../src/lib/quote";
import { fit, waBlock, WHATSAPP_MAX_LENGTH, whatsappText } from "../src/lib/whatsapp";

const pieces = (n: number): QuoteLine[] =>
  Array.from({ length: n }, (_, i) => ({ slug: `mesa-auxiliar-${i}`, code: `KF-AUX-${100 + i}`, name: `Mesa auxiliar número ${i}`, dims: "45 × 40 × 40 cm", variantLabel: "Madera", variant: "Roble brasileño", qty: 2 }));
const contact = { name: "Ana Pérez", note: "n".repeat(300) };
const textOf = (n: number) => {
  const { paragraphs, missing } = quoteMessage(pieces(n), contact, "https://ejemplo.com");
  return { text: whatsappText("kormos", ...paragraphs), missing };
};

test("Un mensaje largo pierde texto libre, nunca el nombre", () => {
  const text = whatsappText("aracena", waBlock("Solicitud de render", [["Paquete", "Básico"], ["Detalle", "d".repeat(4000)]]), waBlock("Mis datos", [["Nombre", "Ana Pérez"], ["Empresa o estudio", "Estudio Ejemplo"]]));
  const short = fit(text);
  assert.ok(short.length <= WHATSAPP_MAX_LENGTH);
  assert.match(short, /Paquete: Básico/);
  assert.match(short, /Nombre: Ana Pérez\nEmpresa o estudio: Estudio Ejemplo$/);
});

test("Un mensaje que cabe no se toca", () => {
  assert.equal(fit("Hola\n\nNombre: Ana"), "Hola\n\nNombre: Ana");
});

test("Muchas líneas cortas también se ajustan", () => {
  assert.ok(fit(Array.from({ length: 200 }, () => "línea corta").join("\n")).length <= WHATSAPP_MAX_LENGTH);
});

test("Mi selección: todas las piezas y los datos llegan, con menos detalle si son muchas", () => {
  for (const n of [1, 4, 8, 16, 26, 30]) {
    const { text, missing } = textOf(n);
    assert.ok(text.length <= WHATSAPP_MAX_LENGTH, `${n} piezas: ${text.length}`);
    assert.equal(missing, 0, `${n} piezas`);
    for (const p of pieces(n)) assert.ok(text.includes(p.code), `${n} piezas: falta ${p.code}`);
    assert.match(text, /Nombre: Ana Pérez/);
  }
  assert.match(textOf(1).text, /https:\/\/ejemplo\.com\/kormos\/catalogo\/mesa-auxiliar-0/);
});

test("Mi selección: si ni así caben, dice cuántas faltan", () => {
  const { text, missing } = textOf(90);
  assert.ok(text.length <= WHATSAPP_MAX_LENGTH);
  assert.ok(missing > 0);
  assert.ok(text.includes(`Y ${missing} más`));
  assert.match(text, /Nombre: Ana Pérez/);
});
