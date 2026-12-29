import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { dayToDb, dbToDay, isDay, shiftMonth, today } from "../src/payload/finance/days.js";
import { monthDays } from "../src/payload/finance/period.js";
import { assertBalanced, linesFor, reverse, type Operation } from "../src/payload/finance/ledger.js";
import { distribute, formatAmount, formatMoney, parseAmount, toBase, validRate } from "../src/payload/finance/money.js";

describe("montos", () => {
  test("se leen como se escriben en el país", () => {
    for (const [text, cents] of [["1,234.50", 123450], ["RD$ 1,234", 123400], ["0.05", 5], ["1500", 150000], ["12.5", 1250], ["1,000,000", 100000000]] as const) assert.equal(parseAmount(text), cents, text);
    for (const text of ["", "abc", "-5", "1,23", "1.234,50", "12.345", "1e5", "5000000000", "."]) assert.equal(parseAmount(text), null, text);
  });
  test("se muestran sin perder centavos", () => {
    assert.equal(formatAmount(123456789), "1,234,567.89");
    assert.equal(formatMoney(-5), "-RD$ 0.05");
    assert.equal(formatMoney(100000, "USD"), "US$ 1,000.00");
  });
  test("repartir nunca pierde ni inventa un centavo", () => {
    assert.deepEqual(distribute(10000, [1, 1, 1]), [3334, 3333, 3333]);
    assert.deepEqual(distribute(1, [1, 1, 1]), [1, 0, 0]);
    let seed = 7;
    const next = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
    for (let i = 0; i < 2000; i++) {
      const total = next(2_000_000_000);
      const parts = distribute(total, Array.from({ length: 1 + next(8) }, () => 1 + next(1_000_000)));
      assert.equal(parts.reduce((a, b) => a + b, 0), total);
      assert.ok(parts.every((p) => Number.isInteger(p) && p >= 0));
    }
  });
  test("los dólares se convierten al centavo", () => {
    assert.equal(toBase(10000, 58.25), 582500);
    assert.equal(toBase(1, 58.5), 59);
    assert.equal(toBase(100_000_000_000, 62.1234), 6_212_340_000_000);
    assert.ok(validRate(58.1234));
    for (const rate of [0, 0.5, 58.12345, 5000, Number.NaN, "58"]) assert.equal(validRate(rate), false);
  });
});

describe("días", () => {
  test("un gasto de las 11 de la noche es de ese día, no del siguiente", () => {
    assert.equal(today(new Date("2027-01-16T03:00:00Z")), "2027-01-15");
    assert.equal(today(new Date("2027-01-16T04:00:00Z")), "2027-01-16");
  });
  test("el último día del mes cae en su mes", () => {
    for (const day of ["2027-01-01", "2027-01-31", "2028-02-29"]) {
      const { from, to } = monthDays(day.slice(0, 7));
      assert.ok(day >= from && day <= to, day);
      assert.equal(dbToDay(new Date(dayToDb(day))), day);
    }
    assert.equal(shiftMonth("2027-01", -1), "2026-12");
    for (const bad of ["2027-02-30", "2027-1-5", "", null]) assert.equal(isDay(bad), false);
  });
});

describe("el libro cuadra en cada empresa", () => {
  const base: Operation = { kind: "gasto", amount: 10000, currency: "DOP", rate: 1, account: 1, company: 1, category: 1, splits: [{ company: 1, project: null, amount: 10000 }] };
  const total = (op: Operation, book: string, company: number) => linesFor(op).filter((l) => l.book === book && l.company === company).reduce((a, l) => a + l.amount, 0);

  test("todas las operaciones, y su anulación, suman cero", () => {
    const cases: Operation[] = [
      base,
      { ...base, kind: "ingreso" },
      { ...base, splits: [{ company: 1, project: 1, amount: 3333 }, { company: 2, project: null, amount: 3333 }, { company: 3, project: 2, amount: 3334 }] },
      { ...base, currency: "USD", rate: 58.37, splits: [{ company: 2, project: null, amount: 3333 }, { company: 3, project: null, amount: 6667 }] },
      { ...base, kind: "aporte" },
      { ...base, kind: "retiro" },
      { ...base, kind: "transferencia", toAccount: 2, toAmount: 10000, toCurrency: "DOP" },
      { ...base, kind: "transferencia", toAccount: 2, toAmount: 580000, toCurrency: "DOP", currency: "USD" },
      { ...base, kind: "entre-empresas", toAccount: 1, toAmount: 10000, toCurrency: "DOP", toCompany: 2 },
    ];
    for (const op of cases) {
      const lines = linesFor(op);
      assert.doesNotThrow(() => assertBalanced(lines), op.kind);
      const both = [...lines, ...reverse(lines)];
      assert.equal(both.reduce((a, l) => a + (l.native ?? 0), 0), 0);
    }
  });
  test("un gasto compartido no se duplica: cada empresa carga su parte y queda la deuda", () => {
    const op = { ...base, splits: [{ company: 1, project: null, amount: 4000 }, { company: 2, project: null, amount: 6000 }] };
    assert.equal(total(op, "caja", 1), -10000);
    assert.equal(total(op, "caja", 2), 0);
    assert.equal(total(op, "resultado", 1) + total(op, "resultado", 2), 10000);
    assert.equal(total(op, "entre-empresas", 1), 6000);
    assert.equal(total(op, "entre-empresas", 2), -6000);
  });
  test("aportes, retiros y transferencias no tocan la ganancia", () => {
    for (const kind of ["aporte", "retiro", "transferencia"] as const) {
      assert.equal(linesFor({ ...base, kind, toAccount: 2, toAmount: 10000, toCurrency: "DOP" }).filter((l) => l.book === "resultado").length, 0);
    }
  });
  test("al cambiar dólares por pesos vale lo que llegó de verdad", () => {
    const lines = linesFor({ ...base, kind: "transferencia", currency: "USD", toAccount: 2, toCurrency: "DOP", toAmount: 581234 });
    assert.deepEqual(lines.map((l) => [l.amount, l.native, l.currency]), [[-581234, -10000, "USD"], [581234, 581234, "DOP"]]);
  });
});
