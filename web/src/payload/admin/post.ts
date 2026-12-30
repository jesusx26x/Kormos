/** Envía al panel y devuelve su respuesta, o lanza el mensaje que hay que mostrar. */
export async function postUsers<T>(path: string, body: object = {}): Promise<T> {
  const res = await fetch(`/api/usuarios/${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.errors?.[0]?.message ?? "No se pudo completar. Inténtalo de nuevo.");
  return data as T;
}
