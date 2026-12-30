const BROWSERS: [RegExp, string][] = [
  [/Edg(e|A|iOS)?\//, "Edge"],
  [/OPR\//, "Opera"],
  [/SamsungBrowser\//, "Samsung Internet"],
  [/(Firefox|FxiOS)\//, "Firefox"],
  [/(Chrome|CriOS)\//, "Chrome"],
  [/Safari\//, "Safari"],
];
const SYSTEMS: [RegExp, string][] = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Mac OS X/, "Mac"],
  [/Linux|CrOS/, "Linux"],
];

/** «Chrome en Windows»: lo que ayuda a reconocer un aparato. */
export function deviceName(headers: Headers | undefined) {
  const agent = headers?.get("user-agent") ?? "";
  const pick = (list: [RegExp, string][]) => list.find(([test]) => test.test(agent))?.[1];
  return [pick(BROWSERS) ?? "Un navegador", pick(SYSTEMS)].filter(Boolean).join(" en ");
}

/** La ciudad aproximada que calcula Vercel, si la da. */
export function cityOf(headers: Headers | undefined) {
  try {
    return decodeURIComponent(headers?.get("x-vercel-ip-city") ?? "").slice(0, 60) || null;
  } catch {
    return null;
  }
}
