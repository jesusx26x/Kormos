// Recibe en el celular los avisos del panel (ver src/payload/phone). No guarda
// páginas ni interviene en ninguna petición: solo muestra el aviso y lo abre.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  const { title, body, approval } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/brand/icono-192.png",
      tag: approval ? `entrada-${approval.slice(0, 8)}` : "prueba",
      requireInteraction: Boolean(approval),
      data: { approval },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  const { approval } = event.notification.data ?? {};
  event.notification.close();
  event.waitUntil(open(approval));
});

async function open(approval) {
  if (!approval) return self.clients.openWindow("/admin/account");
  // Si se está entrando en este mismo celular, abrir otra pantalla perdería la
  // que espera (en iPhone hay una sola): se responde ahí mismo
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const login = windows.find((w) => new URL(w.url).pathname === "/admin/login");
  if (login) {
    login.postMessage({ approval });
    return login.focus();
  }
  // Detrás de # para que la clave no viaje al servidor ni quede en sus registros
  return self.clients.openWindow(`/admin/aprobar#${approval}`);
}
